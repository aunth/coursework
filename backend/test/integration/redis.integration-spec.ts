import { GenericContainer, StartedTestContainer } from 'testcontainers';

import { RedisService, REDIS_OPTIONS } from '@/modules/persistence/redis/redis.service';
import { PubSubService } from '@/modules/persistence/redis/pubsub.service';
import { RedisKeys } from '@/shared/constants/redis-keys.const';

jest.setTimeout(120_000);

describe('Redis integration (testcontainers)', () => {
  let container: StartedTestContainer;
  let redisOptions: { host: string; port: number };
  let svc: RedisService;
  let pubsub: PubSubService;

  beforeAll(async () => {
    container = await new GenericContainer('redis:7-alpine')
      .withExposedPorts(6379)
      .start();
    redisOptions = {
      host: container.getHost(),
      port: container.getMappedPort(6379),
    };

    svc = new RedisService(redisOptions);
    await svc.onModuleInit();
    pubsub = new PubSubService(redisOptions);
    await pubsub.onModuleInit();
  });

  afterAll(async () => {
    await svc.onModuleDestroy().catch(() => undefined);
    await pubsub.onModuleDestroy().catch(() => undefined);
    await container.stop().catch(() => undefined);
  });

  it('round-trips price', async () => {
    await svc.setPrice('BTCUSDT', '50000');
    expect(await svc.getPrice('BTCUSDT')).toBe('50000');
  });

  it('round-trips an indicator JSON value', async () => {
    const key = RedisKeys.indicatorRsi('BTCUSDT', '1m');
    await svc.setIndicator(key, { value: 55.5, timestamp: 1, period: 14 });
    const out = await svc.getIndicator<{ value: number; period: number }>(key);
    expect(out).toEqual({ value: 55.5, timestamp: 1, period: 14 });
  });

  it('pushRecentCandle trims to RECENT_CANDLES_WINDOW (200)', async () => {
    for (let i = 0; i < 250; i += 1) {
      await svc.pushRecentCandle('BTCUSDT', '1m', {
        openTime: i,
        closeTime: i + 60,
        open: '0', high: '0', low: '0', close: String(i),
        volume: '0', tradesCount: 0, isClosed: true,
      });
    }
    const got = await svc.getRecentCandles('BTCUSDT', '1m', 1000);
    expect(got.length).toBeLessThanOrEqual(200);
    expect(got[got.length - 1].close).toBe('249');
  });

  it('PubSub publish/subscribe round-trip', async () => {
    const received: object[] = [];
    await pubsub.subscribe('test-channel', (msg) => {
      received.push(msg);
    });

    await pubsub.publish('test-channel', { hello: 'world' });
    // Allow the message to traverse Redis and the local subscriber.
    await new Promise((r) => setTimeout(r, 200));

    expect(received).toContainEqual({ hello: 'world' });
  });

  it('reports healthy after a successful op', () => {
    expect(svc.isHealthy()).toBe(true);
  });

  it('REDIS_OPTIONS token symbol is exported', () => {
    expect(typeof REDIS_OPTIONS).toBe('symbol');
  });
});
