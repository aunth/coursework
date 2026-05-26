import { CandleRepository } from '@/modules/persistence/postgres/candle.repository';
import { RedisService } from '@/modules/persistence/redis/redis.service';
import { PubSubService } from '@/modules/persistence/redis/pubsub.service';
import { KlineEvent, TickerEvent, TradeEvent } from '@/shared/dto/market-event.dto';
import { RedisChannels } from '@/shared/constants/redis-keys.const';
import { RoutingService } from '@/modules/ingestion/routing.service';

function makeKline(opts?: { isClosed?: boolean }): KlineEvent {
  return {
    type: 'kline',
    symbol: 'BTCUSDT',
    timeframe: '1m',
    timestamp: 1,
    candle: {
      openTime: 1,
      closeTime: 60,
      open: '1',
      high: '2',
      low: '0.5',
      close: '1.5',
      volume: '10',
      tradesCount: 1,
      isClosed: opts?.isClosed ?? true,
    },
  };
}

describe('RoutingService', () => {
  let candleRepo: jest.Mocked<Pick<CandleRepository, 'bufferForBatchInsert'>>;
  let redis: jest.Mocked<
    Pick<
      RedisService,
      'setLatestCandle' | 'pushRecentCandle' | 'setPrice' | 'setTicker24h'
    >
  >;
  let pubsub: jest.Mocked<Pick<PubSubService, 'publish'>>;
  let svc: RoutingService;

  beforeEach(() => {
    candleRepo = { bufferForBatchInsert: jest.fn() };
    redis = {
      setLatestCandle: jest.fn().mockResolvedValue(undefined),
      pushRecentCandle: jest.fn().mockResolvedValue(undefined),
      setPrice: jest.fn().mockResolvedValue(undefined),
      setTicker24h: jest.fn().mockResolvedValue(undefined),
    };
    pubsub = { publish: jest.fn().mockResolvedValue(1) };
    svc = new RoutingService(
      candleRepo as unknown as CandleRepository,
      redis as unknown as RedisService,
      pubsub as unknown as PubSubService,
    );
  });

  it('routes a closed kline to all three lanes (Postgres + Redis cache + Pub/Sub)', async () => {
    const ev = makeKline({ isClosed: true });
    await svc.route(ev);

    expect(candleRepo.bufferForBatchInsert).toHaveBeenCalledWith(ev);
    expect(redis.setLatestCandle).toHaveBeenCalledWith('BTCUSDT', '1m', ev.candle);
    expect(redis.pushRecentCandle).toHaveBeenCalledWith('BTCUSDT', '1m', ev.candle);
    expect(pubsub.publish).toHaveBeenCalledWith(RedisChannels.marketUpdates, ev);
  });

  it('does NOT push to recentCandles for an open kline', async () => {
    await svc.route(makeKline({ isClosed: false }));
    expect(redis.setLatestCandle).toHaveBeenCalled();
    expect(redis.pushRecentCandle).not.toHaveBeenCalled();
  });

  it('routes a ticker to setPrice + setTicker24h + Pub/Sub (no Postgres lane)', async () => {
    const ev: TickerEvent = {
      type: 'ticker',
      symbol: 'BTCUSDT',
      timestamp: 1,
      data: {
        lastPrice: '50000',
        priceChange: '0',
        priceChangePercent: '0',
        high24h: '0',
        low24h: '0',
        volume24h: '0',
      },
    };
    await svc.route(ev);
    expect(candleRepo.bufferForBatchInsert).not.toHaveBeenCalled();
    expect(redis.setPrice).toHaveBeenCalledWith('BTCUSDT', '50000');
    expect(redis.setTicker24h).toHaveBeenCalledWith('BTCUSDT', ev.data);
    expect(pubsub.publish).toHaveBeenCalledWith(RedisChannels.marketUpdates, ev);
  });

  it('routes a trade only to Pub/Sub (no Postgres, no cache)', async () => {
    const ev: TradeEvent = {
      type: 'trade',
      symbol: 'BTCUSDT',
      timestamp: 1,
      trade: { price: '50000', quantity: '0.1', isBuyerMaker: false },
    };
    await svc.route(ev);
    expect(candleRepo.bufferForBatchInsert).not.toHaveBeenCalled();
    expect(redis.setLatestCandle).not.toHaveBeenCalled();
    expect(redis.setPrice).not.toHaveBeenCalled();
    expect(pubsub.publish).toHaveBeenCalledWith(RedisChannels.marketUpdates, ev);
  });

  it('continues firing other lanes even when one throws (Promise.allSettled contract)', async () => {
    redis.setLatestCandle.mockRejectedValueOnce(new Error('redis down'));
    pubsub.publish.mockRejectedValueOnce(new Error('pubsub down'));

    const ev = makeKline({ isClosed: true });
    await expect(svc.route(ev)).resolves.toBeUndefined();
    // Postgres lane is sync (just buffer push) — must still happen.
    expect(candleRepo.bufferForBatchInsert).toHaveBeenCalledWith(ev);
  });
});
