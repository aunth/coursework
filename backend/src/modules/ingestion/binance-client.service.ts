import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import WebSocket from 'ws';

import { InjectAppConfig } from '@/modules/core/config/app-config.constants';
import type { AppConfig } from '@/modules/core/config/app-config.interface';
import { HealthProbe } from '@/modules/core/health/health.tokens';

import { BinanceRestService, BinanceRawKline } from './binance-rest.service';

type RawMessageHandler = (msg: unknown) => void | Promise<void>;

const BACKOFF_STEPS_MS = [1000, 2000, 4000, 8000, 16000, 30000];
const STABLE_CONNECTION_MS = 60_000;
const SILENCE_THRESHOLD_MS = 60_000;

/**
 * Binance combined-streams WebSocket client.
 *
 * Connection: wss://stream.binance.com:9443/stream?streams=<lower>@kline_<tf>/<lower>@ticker/...
 *
 * Reliability features:
 *   - Exponential backoff reconnect: 1s -> 2s -> 4s -> 8s -> 16s -> 30s (cap)
 *     Reset to 1s after a connection has been stable for 60s.
 *   - Heartbeat: respond to ping with pong; force-reconnect after 60s of silence.
 *   - On reconnect: REST gap-fill (last N candles per pair/timeframe) before the
 *     live stream "catches up", so AnalyticsService never sees a gap.
 *
 * It is a *private* implementation detail of IngestionModule. The orchestrator
 * (IngestionService) injects itself via setMessageHandler() to break the
 * circular dependency without forwardRef indirection.
 */
@Injectable()
export class BinanceClientService implements OnModuleDestroy, HealthProbe {
  private readonly logger = new Logger(BinanceClientService.name);

  private ws: WebSocket | null = null;
  private handler: RawMessageHandler | null = null;
  private backoffIndex = 0;
  private silenceTimer: NodeJS.Timeout | null = null;
  private connectedSince: number | null = null;
  private connectedAndOpen = false;
  private destroyed = false;
  private isFirstConnection = true;

  constructor(
    @InjectAppConfig() private readonly config: AppConfig,
    private readonly rest: BinanceRestService,
  ) {}

  /** Called by IngestionService at construction time. */
  setMessageHandler(handler: RawMessageHandler): void {
    this.handler = handler;
  }

  /** Public: start the live connection. */
  start(): void {
    if (this.destroyed) return;
    this.connect();
  }

  async onModuleDestroy(): Promise<void> {
    this.destroyed = true;
    this.clearSilenceTimer();
    if (this.ws) {
      try {
        this.ws.terminate();
      } catch {
        // best-effort
      }
      this.ws = null;
    }
  }

  isHealthy(): boolean {
    return this.connectedAndOpen;
  }

  // ----- internals -----

  private buildStreamsParam(): string {
    const streams: string[] = [];
    for (const symbol of this.config.tradingPairs) {
      const lower = symbol.toLowerCase();
      streams.push(`${lower}@ticker`);
      for (const tf of this.config.timeframes) {
        streams.push(`${lower}@kline_${tf}`);
      }
    }
    return streams.join('/');
  }

  private connect(): void {
    if (this.destroyed) return;

    const url = `${this.config.wsBaseUrl}?streams=${this.buildStreamsParam()}`;
    this.logger.log(
      `Connecting to Binance WS (${this.config.tradingPairs.length} pairs × ${this.config.timeframes.length} tfs)`,
    );

    const ws = new WebSocket(url);
    this.ws = ws;
    this.connectedAndOpen = false;

    ws.on('open', () => {
      this.connectedAndOpen = true;
      this.connectedSince = Date.now();
      this.logger.log('Binance WS connected');
      this.armSilenceTimer();

      // Gap recovery via REST after every reconnect except the very first one
      // (initial bootstrap is performed by IngestionService.onModuleInit).
      if (!this.isFirstConnection) {
        void this.gapRecover();
      }
      this.isFirstConnection = false;
    });

    ws.on('message', (raw) => {
      this.armSilenceTimer();

      let data: unknown;
      try {
        data = JSON.parse(raw.toString());
      } catch (err) {
        this.logger.warn(`Bad JSON from Binance: ${(err as Error).message}`);
        return;
      }

      if (!this.handler) return;
      void Promise.resolve(this.handler(data)).catch((err) => {
        this.logger.warn(`Ingestion handler error: ${(err as Error).message}`);
      });
    });

    ws.on('ping', () => {
      try {
        ws.pong();
      } catch {
        // best-effort
      }
    });

    ws.on('error', (err) => {
      this.logger.warn(`Binance WS error: ${err.message}`);
    });

    ws.on('close', (code, reason) => {
      this.connectedAndOpen = false;
      this.clearSilenceTimer();
      this.logger.warn(`Binance WS closed (${code} ${reason.toString()})`);
      this.scheduleReconnect();
    });
  }

  private scheduleReconnect(): void {
    if (this.destroyed) return;

    // Reset backoff if the prior connection was stable long enough.
    if (
      this.connectedSince !== null &&
      Date.now() - this.connectedSince > STABLE_CONNECTION_MS
    ) {
      this.backoffIndex = 0;
    }
    this.connectedSince = null;

    const delay =
      BACKOFF_STEPS_MS[Math.min(this.backoffIndex, BACKOFF_STEPS_MS.length - 1)];
    this.backoffIndex = Math.min(this.backoffIndex + 1, BACKOFF_STEPS_MS.length - 1);

    this.logger.log(`Reconnecting in ${delay}ms (step ${this.backoffIndex})`);
    setTimeout(() => this.connect(), delay);
  }

  private armSilenceTimer(): void {
    this.clearSilenceTimer();
    this.silenceTimer = setTimeout(() => {
      this.logger.warn(`No message from Binance for ${SILENCE_THRESHOLD_MS}ms; forcing reconnect`);
      try {
        this.ws?.terminate();
      } catch {
        // close handler will schedule reconnect
      }
    }, SILENCE_THRESHOLD_MS);
  }

  private clearSilenceTimer(): void {
    if (this.silenceTimer) {
      clearTimeout(this.silenceTimer);
      this.silenceTimer = null;
    }
  }

  /**
   * After a reconnect, replay the most recent N candles per (pair, timeframe)
   * via REST so AnalyticsService gets contiguous history without waiting for
   * the live stream to repopulate.
   */
  private async gapRecover(): Promise<void> {
    if (!this.handler) return;
    const handler = this.handler;
    const limit = 5;

    for (const symbol of this.config.tradingPairs) {
      for (const tf of this.config.timeframes) {
        try {
          const raws: BinanceRawKline[] = await this.rest.fetchKlines(symbol, tf, limit);
          for (const k of raws) {
            // Synthesize a combined-stream kline envelope so the same handler path applies.
            const synthetic = this.synthesizeKlineEnvelope(symbol, tf, k);
            await handler(synthetic);
          }
        } catch (err) {
          this.logger.warn(
            `Gap recovery failed for ${symbol} ${tf}: ${(err as Error).message}`,
          );
        }
      }
    }
  }

  private synthesizeKlineEnvelope(
    symbol: string,
    interval: string,
    k: BinanceRawKline,
  ): { stream: string; data: { e: string; E: number; s: string; k: Record<string, unknown> } } {
    return {
      stream: `${symbol.toLowerCase()}@kline_${interval}`,
      data: {
        e: 'kline',
        E: Date.now(),
        s: symbol,
        k: {
          t: k[0],
          T: k[6],
          s: symbol,
          i: interval,
          o: k[1],
          c: k[4],
          h: k[2],
          l: k[3],
          v: k[5],
          n: k[8],
          x: true, // historical klines via REST are always closed
        },
      },
    };
  }
}
