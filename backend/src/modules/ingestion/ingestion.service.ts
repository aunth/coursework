import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';

import { InjectAppConfig } from '@/modules/core/config/app-config.constants';
import type { AppConfig } from '@/modules/core/config/app-config.interface';
import { CandleRepository } from '@/modules/persistence/postgres/candle.repository';
import { RedisService } from '@/modules/persistence/redis/redis.service';
import { KlineCandle, MarketEvent } from '@/shared/dto/market-event.dto';

import { BinanceClientService } from './binance-client.service';
import { BinanceRestService, BinanceRawKline } from './binance-rest.service';
import { ValidationService, IngestionValidationError } from './validation.service';
import { NormalizationService } from './normalization.service';
import { RoutingService } from './routing.service';
import { BinanceKlineEnvelopeDto } from './dto/binance-kline.dto';
import { BinanceTickerDto } from './dto/binance-ticker.dto';
import { BinanceTradeDto } from './dto/binance-trade.dto';

/**
 * IngestionService — public face of IngestionModule and the system's only writer.
 *
 * Reading this file should make the data flow obvious to a reviewer:
 *
 *   handleRawMessage(raw)
 *     -> detect message type
 *     -> ValidationService.validate(...)         (1)
 *     -> NormalizationService.normalize...(...)  (2)
 *     -> RoutingService.route(event)             (3)
 *          which fans out into the three architecture-mandated lanes:
 *            • CandleRepository.bufferForBatchInsert  (Postgres)
 *            • RedisService.set...                    (Redis cache)
 *            • PubSubService.publish('market-updates') (Redis Pub/Sub)
 *
 * Bootstrap (onModuleInit):
 *   - validate configured TRADING_PAIRS exist on Binance
 *   - load active trading_pairs from Postgres into the repository cache
 *   - REST-fetch the recent N closed candles per (pair, timeframe) and seed
 *     Redis recentCandles so AnalyticsService has warm context on first event
 *   - start the live WebSocket stream
 */
@Injectable()
export class IngestionService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(IngestionService.name);
  private readonly bootstrapCandleCount = 100;

  constructor(
    @InjectAppConfig() private readonly config: AppConfig,
    private readonly binanceClient: BinanceClientService,
    private readonly binanceRest: BinanceRestService,
    private readonly validation: ValidationService,
    private readonly normalization: NormalizationService,
    private readonly routing: RoutingService,
    private readonly candleRepo: CandleRepository,
    private readonly redis: RedisService,
  ) {}

  async onModuleInit(): Promise<void> {
    this.binanceClient.setMessageHandler((raw) => this.handleRawMessage(raw));

    try {
      await this.validatePairsExistOnBinance();
    } catch (err) {
      this.logger.warn(
        `Could not validate pairs against Binance exchangeInfo: ${(err as Error).message}`,
      );
    }

    try {
      await this.bootstrapRecentCandles();
    } catch (err) {
      this.logger.warn(`Bootstrap recent candles failed: ${(err as Error).message}`);
    }

    this.binanceClient.start();
  }

  async onModuleDestroy(): Promise<void> {
    // BinanceClientService owns its own teardown via OnModuleDestroy.
    return;
  }

  /**
   * Single ingress point for every Binance WS frame.
   *
   * Combined-stream frames look like:
   *   { "stream": "btcusdt@kline_1m", "data": { "e": "kline", ..., "k": {...} } }
   *   { "stream": "btcusdt@ticker",   "data": { "e": "24hrTicker", ... } }
   *   { "stream": "btcusdt@trade",    "data": { "e": "trade", ... } }
   *
   * Plain-stream (non-combined) frames omit the envelope. We accept both shapes.
   *
   * Catches every error: this method must not crash the WS read loop.
   */
  async handleRawMessage(raw: unknown): Promise<void> {
    try {
      const inner = unwrapCombinedStream(raw);
      if (!inner) return;
      const type = detectEventType(inner);
      if (!type) return;

      const event = await this.validateAndNormalize(type, inner);
      if (!event) return;

      await this.routing.route(event);
    } catch (err) {
      if (err instanceof IngestionValidationError) {
        this.logger.warn(
          `Validation rejected ${err.dto}: ${err.message} payload=${err.payloadSnippet}`,
        );
        return;
      }
      this.logger.error(`Ingestion failure: ${(err as Error).message}`);
    }
  }

  private async validateAndNormalize(
    type: 'kline' | 'ticker' | 'trade',
    payload: object,
  ): Promise<MarketEvent | null> {
    switch (type) {
      case 'kline': {
        const dto = await this.validation.validate(BinanceKlineEnvelopeDto, payload);
        return this.normalization.normalizeKline(dto);
      }
      case 'ticker': {
        const dto = await this.validation.validate(BinanceTickerDto, payload);
        return this.normalization.normalizeTicker(dto);
      }
      case 'trade': {
        const dto = await this.validation.validate(BinanceTradeDto, payload);
        return this.normalization.normalizeTrade(dto);
      }
    }
  }

  private async validatePairsExistOnBinance(): Promise<void> {
    const info = await this.binanceRest.fetchExchangeInfo();
    const known = new Set(info.map((s) => s.symbol));
    const missing = this.config.tradingPairs.filter((p) => !known.has(p));
    if (missing.length > 0) {
      this.logger.warn(
        `Configured pairs missing from Binance exchangeInfo: ${missing.join(', ')}`,
      );
    }
  }

  /**
   * For each (pair, timeframe), pull the last N closed candles via REST and
   * push them into Redis recentCandles. This gives AnalyticsService warm
   * context immediately, instead of waiting ~100 minutes (1m timeframe) of
   * live ticks for the rolling window to fill.
   */
  private async bootstrapRecentCandles(): Promise<void> {
    for (const symbol of this.config.tradingPairs) {
      for (const tf of this.config.timeframes) {
        try {
          const raws: BinanceRawKline[] = await this.binanceRest.fetchKlines(
            symbol,
            tf,
            this.bootstrapCandleCount,
          );
          for (const k of raws) {
            const candle: KlineCandle = {
              openTime: k[0],
              closeTime: k[6],
              open: k[1],
              high: k[2],
              low: k[3],
              close: k[4],
              volume: k[5],
              tradesCount: k[8],
              isClosed: true,
            };
            await this.redis.pushRecentCandle(symbol, tf, candle);
          }
          this.logger.log(`Bootstrapped ${raws.length} ${tf} candles for ${symbol}`);
        } catch (err) {
          this.logger.warn(
            `Bootstrap fetchKlines ${symbol} ${tf} failed: ${(err as Error).message}`,
          );
        }
      }
    }
  }
}

// ----- helpers -----

function unwrapCombinedStream(raw: unknown): object | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const obj = raw as Record<string, unknown>;
  if ('data' in obj && typeof obj.data === 'object' && obj.data !== null) {
    return obj.data as object;
  }
  // Already unwrapped (plain stream or REST-synthesized payloads pass through).
  return obj;
}

function detectEventType(payload: object): 'kline' | 'ticker' | 'trade' | null {
  const e = (payload as { e?: unknown }).e;
  if (e === 'kline') return 'kline';
  if (e === '24hrTicker' || e === '24hrMiniTicker') return 'ticker';
  if (e === 'trade' || e === 'aggTrade') return 'trade';
  // Heuristic fallbacks if `e` is missing.
  if ('k' in payload) return 'kline';
  return null;
}
