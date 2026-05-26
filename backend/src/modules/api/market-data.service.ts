import { Injectable, NotFoundException } from '@nestjs/common';

import { CandleRepository, CandleRow } from '@/modules/persistence/postgres/candle.repository';
import { RedisService } from '@/modules/persistence/redis/redis.service';
import { TickerData } from '@/shared/dto/market-event.dto';
import { RedisKeys } from '@/shared/constants/redis-keys.const';
import { IndicatorValue } from '@/modules/analytics/indicators/sma.calculator';
import { PriceChangeValue } from '@/modules/analytics/indicators/price-change.calculator';

import { TradingPairEntity } from '@/modules/persistence/postgres/entities/trading-pair.entity';

import { mergeCandleSources } from './candle-merge';

export interface IndicatorBundle {
  rsi: (IndicatorValue & { period: number }) | null;
  sma20: (IndicatorValue & { period: number }) | null;
  sma50: (IndicatorValue & { period: number }) | null;
  priceChange: (PriceChangeValue & { lookback: number }) | null;
}

/**
 * Thin glue between the REST controller and the storage layer.
 *
 * Hard rule (per architecture, Chapter 2): READ ONLY. No indicator computation
 * here — values are precomputed by AnalyticsService and read from Redis.
 */
@Injectable()
export class MarketDataService {
  constructor(
    private readonly candleRepo: CandleRepository,
    private readonly redis: RedisService,
  ) {}

  listPairs(): Promise<TradingPairEntity[]> {
    return this.candleRepo.findActivePairs();
  }

  async findCandles(args: {
    symbol: string;
    timeframe: string;
    limit: number;
    from?: number;
    to?: number;
  }): Promise<CandleRow[]> {
    const rows = await this.candleRepo.findCandles({
      symbol: args.symbol,
      timeframe: args.timeframe,
      limit: args.limit,
      fromTs: args.from,
      toTs: args.to,
    });

    // Bounded time-range queries use Postgres only.
    if (args.from !== undefined || args.to !== undefined) {
      return rows;
    }

    const recent = await this.redis.getRecentCandles(
      args.symbol,
      args.timeframe,
      args.limit,
    );

    return mergeCandleSources(rows, recent, {
      symbol: args.symbol,
      timeframe: args.timeframe,
    }, args.limit);
  }

  /**
   * Read the latest tick price.
   * Fallback chain: Redis price -> latest candle close in Redis -> 404.
   */
  async getPrice(symbol: string): Promise<{ symbol: string; price: string; source: string }> {
    const direct = await this.redis.getPrice(symbol);
    if (direct !== null) return { symbol, price: direct, source: 'price' };

    // Fallback: latest candle close from Redis. Try common timeframes in order.
    for (const tf of ['1m', '5m', '15m', '1h']) {
      const candle = await this.redis.getLatestCandle(symbol, tf);
      if (candle?.close) return { symbol, price: candle.close, source: `candle:${tf}` };
    }

    throw new NotFoundException(`No price available for ${symbol}`);
  }

  async getTicker24h(symbol: string): Promise<TickerData> {
    const data = await this.redis.getTicker24h(symbol);
    if (!data) throw new NotFoundException(`No 24h ticker for ${symbol}`);
    return data;
  }

  /**
   * Read all available pre-computed indicators for a (symbol, timeframe).
   * Missing values are returned as null — never recomputed synchronously.
   */
  async getIndicators(symbol: string, timeframe: string): Promise<IndicatorBundle> {
    const [rsi, sma20, sma50, priceChange] = await Promise.all([
      this.redis.getIndicator<IndicatorValue & { period: number }>(
        RedisKeys.indicatorRsi(symbol, timeframe),
      ),
      this.redis.getIndicator<IndicatorValue & { period: number }>(
        RedisKeys.indicatorSma(symbol, timeframe, 20),
      ),
      this.redis.getIndicator<IndicatorValue & { period: number }>(
        RedisKeys.indicatorSma(symbol, timeframe, 50),
      ),
      this.redis.getIndicator<PriceChangeValue & { lookback: number }>(
        RedisKeys.indicatorPriceChange(symbol, timeframe),
      ),
    ]);
    return { rsi, sma20, sma50, priceChange };
  }
}
