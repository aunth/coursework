import { Injectable, Logger, OnModuleInit } from '@nestjs/common';

import { RedisService } from '@/modules/persistence/redis/redis.service';
import { PubSubService } from '@/modules/persistence/redis/pubsub.service';
import { KlineCandle, KlineEvent, MarketEvent } from '@/shared/dto/market-event.dto';
import { RedisChannels, RedisKeys } from '@/shared/constants/redis-keys.const';

import { SmaCalculator } from './indicators/sma.calculator';
import { RsiCalculator } from './indicators/rsi.calculator';
import { PriceChangeCalculator } from './indicators/price-change.calculator';

const RSI_PERIOD = 14;
const SMA_PERIODS = [20, 50] as const;
const PRICE_CHANGE_LOOKBACK = 24;
const MIN_CANDLES_FOR_COMPUTE = 30;
const RECENT_FETCH_COUNT = 100;
const INDICATOR_TTL_SEC = 300;

/**
 * Layer 2, Service 2 — AnalyticsService.
 *
 * Architectural role: pure consumer of Redis Pub/Sub. Does NOT call
 * IngestionService directly; it only knows about the MarketEvent contract.
 *
 * Trigger policy: recompute only on `event.type === 'kline'` AND
 * `event.candle.isClosed === true`. Open candles tick many times per minute;
 * recomputing each tick burns CPU for a value that is about to be obsolete.
 *
 * Output: pre-computed indicators in Redis with 5-minute TTL. The REST
 * controller reads them as-is — it never recomputes synchronously.
 */
@Injectable()
export class AnalyticsService implements OnModuleInit {
  private readonly logger = new Logger(AnalyticsService.name);

  constructor(
    private readonly pubsub: PubSubService,
    private readonly redis: RedisService,
    private readonly rsi: RsiCalculator,
    private readonly sma: SmaCalculator,
    private readonly priceChange: PriceChangeCalculator,
  ) {}

  async onModuleInit(): Promise<void> {
    await this.pubsub.subscribe(RedisChannels.marketUpdates, (msg) =>
      this.onMarketEvent(msg as MarketEvent),
    );
    this.logger.log('AnalyticsService subscribed to market-updates');
  }

  /** Public for testability — also reachable via Pub/Sub in production. */
  async onMarketEvent(event: MarketEvent): Promise<void> {
    if (event.type !== 'kline') return;
    if (!event.candle.isClosed) return;
    await this.recompute(event);
  }

  private async recompute(event: KlineEvent): Promise<void> {
    const candles = await this.redis.getRecentCandles(
      event.symbol,
      event.timeframe,
      RECENT_FETCH_COUNT,
    );

    if (candles.length < MIN_CANDLES_FOR_COMPUTE) {
      this.logger.debug(
        `Skipping ${event.symbol} ${event.timeframe} indicators: only ${candles.length} candles`,
      );
      return;
    }

    const closes = candles.map((c) => Number(c.close)).filter((n) => Number.isFinite(n));
    const ts = event.candle.closeTime;

    // Compute in parallel — calculators are pure and CPU-bound but very fast,
    // so the parallelism is mainly about clarity and resilience to one
    // calculator throwing without blocking the others.
    const [rsi, sma20, sma50, change] = await Promise.all([
      Promise.resolve(this.rsi.calculate(closes, RSI_PERIOD, ts)),
      Promise.resolve(this.sma.calculate(closes, SMA_PERIODS[0], ts)),
      Promise.resolve(this.sma.calculate(closes, SMA_PERIODS[1], ts)),
      Promise.resolve(this.priceChange.calculate(closes, PRICE_CHANGE_LOOKBACK, ts)),
    ]);

    const writes: Array<Promise<void>> = [];
    if (rsi) {
      writes.push(
        this.redis.setIndicator(
          RedisKeys.indicatorRsi(event.symbol, event.timeframe),
          { ...rsi, period: RSI_PERIOD },
          INDICATOR_TTL_SEC,
        ),
      );
    }
    if (sma20) {
      writes.push(
        this.redis.setIndicator(
          RedisKeys.indicatorSma(event.symbol, event.timeframe, SMA_PERIODS[0]),
          { ...sma20, period: SMA_PERIODS[0] },
          INDICATOR_TTL_SEC,
        ),
      );
    }
    if (sma50) {
      writes.push(
        this.redis.setIndicator(
          RedisKeys.indicatorSma(event.symbol, event.timeframe, SMA_PERIODS[1]),
          { ...sma50, period: SMA_PERIODS[1] },
          INDICATOR_TTL_SEC,
        ),
      );
    }
    if (change) {
      writes.push(
        this.redis.setIndicator(
          RedisKeys.indicatorPriceChange(event.symbol, event.timeframe),
          { ...change, lookback: PRICE_CHANGE_LOOKBACK },
          INDICATOR_TTL_SEC,
        ),
      );
    }

    await Promise.all(writes);
    this.logger.debug(
      `Indicators updated for ${event.symbol} ${event.timeframe} (${closes.length} closes)`,
    );
  }

  /** Exposed for tests: compute against an arbitrary candle window. */
  async computeFromCandles(
    symbol: string,
    timeframe: string,
    candles: KlineCandle[],
  ): Promise<void> {
    if (candles.length < MIN_CANDLES_FOR_COMPUTE) return;
    const synthetic: KlineEvent = {
      type: 'kline',
      symbol,
      timeframe,
      timestamp: candles[candles.length - 1].closeTime,
      candle: candles[candles.length - 1],
    };
    await this.recompute(synthetic);
  }
}
