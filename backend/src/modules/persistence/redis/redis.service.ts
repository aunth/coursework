import { Inject, Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import Redis, { RedisOptions } from 'ioredis';

import { HealthProbe } from '@/modules/core/health/health.tokens';
import { KlineCandle, TickerData } from '@/shared/dto/market-event.dto';
import { RECENT_CANDLES_WINDOW, RedisKeys } from '@/shared/constants/redis-keys.const';

export const REDIS_OPTIONS = Symbol('REDIS_OPTIONS');

/**
 * Cache layer wrapper around the *main* ioredis client.
 *
 * Fail-soft contract: any operation may silently degrade to null / no-op when
 * Redis is unavailable. IngestionService must never crash on cache failure —
 * the durable record of truth is PostgreSQL.
 *
 * Pub/Sub uses a SEPARATE pair of connections (see PubSubService). This is a
 * requirement of the Redis protocol: subscribed connections cannot issue
 * other commands.
 */
@Injectable()
export class RedisService implements OnModuleInit, OnModuleDestroy, HealthProbe {
  private readonly logger = new Logger(RedisService.name);
  private readonly client: Redis;
  private connected = false;

  constructor(@Inject(REDIS_OPTIONS) options: RedisOptions) {
    this.client = new Redis({
      ...options,
      lazyConnect: true,
      maxRetriesPerRequest: 2,
      enableReadyCheck: true,
    });

    this.client.on('connect', () => {
      this.connected = true;
      this.logger.log(`Redis connected ${options.host}:${options.port}`);
    });
    this.client.on('error', (err) => {
      this.connected = false;
      this.logger.warn(`Redis error: ${err.message}`);
    });
    this.client.on('end', () => {
      this.connected = false;
      this.logger.warn('Redis connection closed');
    });
  }

  async onModuleInit(): Promise<void> {
    try {
      await this.client.connect();
    } catch (err) {
      this.logger.error(`Initial Redis connect failed: ${(err as Error).message}`);
    }
  }

  async onModuleDestroy(): Promise<void> {
    try {
      await this.client.quit();
    } catch {
      this.client.disconnect();
    }
  }

  isHealthy(): boolean {
    return this.connected && this.client.status === 'ready';
  }

  /** Underlying client for advanced callers (PubSubService factory only). */
  getClient(): Redis {
    return this.client;
  }

  // ----- Tick price -----

  async setPrice(symbol: string, price: string, ttlSec = 60): Promise<void> {
    await this.safe(() => this.client.set(RedisKeys.price(symbol), price, 'EX', ttlSec));
  }

  async getPrice(symbol: string): Promise<string | null> {
    return (await this.safe(() => this.client.get(RedisKeys.price(symbol)))) ?? null;
  }

  // ----- 24h ticker -----

  async setTicker24h(symbol: string, data: TickerData, ttlSec = 60): Promise<void> {
    await this.safe(() =>
      this.client.set(RedisKeys.ticker24h(symbol), JSON.stringify(data), 'EX', ttlSec),
    );
  }

  async getTicker24h(symbol: string): Promise<TickerData | null> {
    const raw = await this.safe(() => this.client.get(RedisKeys.ticker24h(symbol)));
    if (!raw) return null;
    try {
      return JSON.parse(raw) as TickerData;
    } catch {
      return null;
    }
  }

  // ----- Candles -----

  async setLatestCandle(symbol: string, timeframe: string, candle: KlineCandle): Promise<void> {
    await this.safe(() =>
      this.client.set(RedisKeys.latestCandle(symbol, timeframe), JSON.stringify(candle)),
    );
  }

  async getLatestCandle(symbol: string, timeframe: string): Promise<KlineCandle | null> {
    const raw = await this.safe(() => this.client.get(RedisKeys.latestCandle(symbol, timeframe)));
    if (!raw) return null;
    try {
      return JSON.parse(raw) as KlineCandle;
    } catch {
      return null;
    }
  }

  /**
   * Append a closed candle to the per-(symbol, timeframe) sorted set, scored by
   * openTime, then trim to keep only the last RECENT_CANDLES_WINDOW entries.
   */
  async pushRecentCandle(
    symbol: string,
    timeframe: string,
    candle: KlineCandle,
  ): Promise<void> {
    const key = RedisKeys.recentCandles(symbol, timeframe);
    await this.safe(async () => {
      const pipeline = this.client.multi();
      pipeline.zadd(key, candle.openTime, JSON.stringify(candle));
      // Keep only the last window: drop everything before -RECENT_CANDLES_WINDOW.
      pipeline.zremrangebyrank(key, 0, -RECENT_CANDLES_WINDOW - 1);
      return pipeline.exec();
    });
  }

  async getRecentCandles(
    symbol: string,
    timeframe: string,
    count: number,
  ): Promise<KlineCandle[]> {
    const key = RedisKeys.recentCandles(symbol, timeframe);
    const raw = await this.safe(() => this.client.zrange(key, -count, -1));
    if (!raw) return [];
    return raw.flatMap((json) => {
      try {
        return [JSON.parse(json) as KlineCandle];
      } catch {
        return [];
      }
    });
  }

  // ----- Indicators (generic JSON store) -----

  async setIndicator(key: string, value: unknown, ttlSec = 300): Promise<void> {
    await this.safe(() => this.client.set(key, JSON.stringify(value), 'EX', ttlSec));
  }

  async getIndicator<T>(key: string): Promise<T | null> {
    const raw = await this.safe(() => this.client.get(key));
    if (!raw) return null;
    try {
      return JSON.parse(raw) as T;
    } catch {
      return null;
    }
  }

  /**
   * Safe wrapper: catches and logs ioredis errors; returns null on failure so
   * cache misses look identical to cache faults from the caller's perspective.
   */
  private async safe<T>(op: () => Promise<T>): Promise<T | null> {
    if (!this.connected) return null;
    try {
      return await op();
    } catch (err) {
      this.logger.warn(`Redis op failed: ${(err as Error).message}`);
      return null;
    }
  }
}
