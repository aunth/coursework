import { Injectable, Logger } from '@nestjs/common';

import { CandleRepository } from '@/modules/persistence/postgres/candle.repository';
import { RedisService } from '@/modules/persistence/redis/redis.service';
import { PubSubService } from '@/modules/persistence/redis/pubsub.service';
import { MarketEvent } from '@/shared/dto/market-event.dto';
import { RedisChannels } from '@/shared/constants/redis-keys.const';

/**
 * The three parallel writes from Chapter 2, Fig 2.2:
 *   route(event) -> [persistToPostgres | cacheCurrentState | publishToPubSub]
 *
 * Promise.allSettled (NOT Promise.all): a failure in one path must not block
 * the others. Each rejection is logged but never re-thrown — IngestionService
 * is the single ingestion path and may not crash on transient downstream errors.
 */
@Injectable()
export class RoutingService {
  private readonly logger = new Logger(RoutingService.name);

  constructor(
    private readonly candleRepo: CandleRepository,
    private readonly redis: RedisService,
    private readonly pubsub: PubSubService,
  ) {}

  async route(event: MarketEvent): Promise<void> {
    const results = await Promise.allSettled([
      this.persistToPostgres(event),
      this.cacheCurrentState(event),
      this.publishToPubSub(event),
    ]);
    for (const r of results) {
      if (r.status === 'rejected') {
        this.logger.warn(`route: parallel branch rejected: ${String(r.reason)}`);
      }
    }
  }

  /** Postgres lane — only kline events get persisted to OHLCV history. */
  private async persistToPostgres(event: MarketEvent): Promise<void> {
    if (event.type !== 'kline') return;
    this.candleRepo.bufferForBatchInsert(event);
  }

  /**
   * Redis cache lane:
   *   - kline: setLatestCandle, plus pushRecentCandle when isClosed
   *   - ticker: setPrice + setTicker24h
   *   - trade: ignored (still goes to pub/sub for clients that want raw trades)
   */
  private async cacheCurrentState(event: MarketEvent): Promise<void> {
    switch (event.type) {
      case 'kline': {
        await this.redis.setLatestCandle(event.symbol, event.timeframe, event.candle);
        if (event.candle.isClosed) {
          await this.redis.pushRecentCandle(event.symbol, event.timeframe, event.candle);
        }
        return;
      }
      case 'ticker': {
        await Promise.all([
          this.redis.setPrice(event.symbol, event.data.lastPrice),
          this.redis.setTicker24h(event.symbol, event.data),
        ]);
        return;
      }
      case 'trade':
        return;
    }
  }

  /** Pub/Sub lane — every event flows out for AnalyticsService and the WS gateway. */
  private async publishToPubSub(event: MarketEvent): Promise<void> {
    await this.pubsub.publish(RedisChannels.marketUpdates, event);
  }
}
