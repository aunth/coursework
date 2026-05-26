import { Injectable, Logger } from '@nestjs/common';

import { InjectAppConfig } from '@/modules/core/config/app-config.constants';
import type { AppConfig } from '@/modules/core/config/app-config.interface';

/**
 * Binance kline tuple from /api/v3/klines:
 * [openTime, open, high, low, close, volume, closeTime, qav, trades, tbbav, tbqav, ignore]
 */
export type BinanceRawKline = [
  number, // 0  open time
  string, // 1  open
  string, // 2  high
  string, // 3  low
  string, // 4  close
  string, // 5  volume
  number, // 6  close time
  string, // 7  quote asset volume
  number, // 8  trades count
  string, // 9  taker buy base
  string, // 10 taker buy quote
  string, // 11 ignore
];

export interface ExchangeInfoSymbol {
  symbol: string;
  status: string;
  baseAsset: string;
  quoteAsset: string;
  isSpotTradingAllowed: boolean;
}

interface ExchangeInfoResponse {
  symbols: ExchangeInfoSymbol[];
}

const RATE_LIMIT_THRESHOLD = 1000; // back off when X-MBX-USED-WEIGHT-1M ≥ this

/**
 * Thin REST client for Binance Spot.
 *
 * Covered:
 *   - fetchKlines(symbol, interval, limit, startTime?, endTime?)
 *   - fetchExchangeInfo()
 *   - error handling: -1003 (rate limit) -> exponential backoff, -1121 (invalid
 *     symbol) -> log + skip
 *   - respects X-MBX-USED-WEIGHT-1M response header (sleeps when near 1200)
 *
 * Uses native fetch (Node 20).
 */
@Injectable()
export class BinanceRestService {
  private readonly logger = new Logger(BinanceRestService.name);
  private rateLimitBackoffUntilMs = 0;

  constructor(@InjectAppConfig() private readonly config: AppConfig) {}

  async fetchKlines(
    symbol: string,
    interval: string,
    limit = 500,
    startTime?: number,
    endTime?: number,
  ): Promise<BinanceRawKline[]> {
    const params = new URLSearchParams({
      symbol,
      interval,
      limit: String(Math.min(limit, 1000)),
    });
    if (typeof startTime === 'number') params.set('startTime', String(startTime));
    if (typeof endTime === 'number') params.set('endTime', String(endTime));

    const url = `${this.config.restBaseUrl}/api/v3/klines?${params.toString()}`;
    return this.requestJson<BinanceRawKline[]>(url, { method: 'GET' });
  }

  async fetchExchangeInfo(): Promise<ExchangeInfoSymbol[]> {
    const url = `${this.config.restBaseUrl}/api/v3/exchangeInfo`;
    const data = await this.requestJson<ExchangeInfoResponse>(url, { method: 'GET' });
    return data.symbols ?? [];
  }

  /**
   * Generic request with rate-limit awareness. Retries once on transient
   * network failures; on -1003 sleeps and retries; on -1121 logs and rethrows
   * so callers can decide to skip.
   */
  private async requestJson<T>(url: string, init: RequestInit, attempt = 0): Promise<T> {
    await this.respectRateLimitWindow();

    let res: Response;
    try {
      res = await fetch(url, init);
    } catch (err) {
      if (attempt < 2) {
        const delay = 500 * 2 ** attempt;
        this.logger.warn(
          `Binance REST network error (${(err as Error).message}); retrying in ${delay}ms`,
        );
        await sleep(delay);
        return this.requestJson<T>(url, init, attempt + 1);
      }
      throw err;
    }

    this.observeWeightHeader(res.headers.get('x-mbx-used-weight-1m'));

    if (res.ok) {
      return (await res.json()) as T;
    }

    // Try to extract Binance error code.
    let body: { code?: number; msg?: string } = {};
    try {
      body = (await res.json()) as { code?: number; msg?: string };
    } catch {
      // Non-JSON error body — fall through.
    }

    if (body.code === -1003) {
      // Rate limit. Cool off for 60s and retry.
      this.rateLimitBackoffUntilMs = Date.now() + 60_000;
      this.logger.warn(`Binance REST -1003 rate limit on ${url}; cooling off 60s`);
      await sleep(60_000);
      return this.requestJson<T>(url, init, attempt + 1);
    }
    if (body.code === -1121) {
      this.logger.warn(`Binance REST -1121 invalid symbol on ${url}: ${body.msg ?? ''}`);
      throw new Error(`Invalid symbol: ${url}`);
    }

    throw new Error(
      `Binance REST ${res.status} ${res.statusText} on ${url}: ${body.msg ?? '<no body>'}`,
    );
  }

  private observeWeightHeader(value: string | null): void {
    if (!value) return;
    const used = Number(value);
    if (!Number.isFinite(used)) return;
    if (used >= RATE_LIMIT_THRESHOLD) {
      // Slow down: pause new requests for 5s.
      this.rateLimitBackoffUntilMs = Math.max(this.rateLimitBackoffUntilMs, Date.now() + 5_000);
      this.logger.warn(`Binance weight ${used} ≥ ${RATE_LIMIT_THRESHOLD}; backing off 5s`);
    }
  }

  private async respectRateLimitWindow(): Promise<void> {
    const remaining = this.rateLimitBackoffUntilMs - Date.now();
    if (remaining > 0) await sleep(remaining);
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
