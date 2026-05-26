import { PostgreSqlContainer, StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { GenericContainer, StartedTestContainer } from 'testcontainers';
import WebSocket from 'ws';
import { AddressInfo } from 'net';
import type { INestApplication } from '@nestjs/common';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';

jest.setTimeout(240_000);

/**
 * E2E test runs against a fully bootstrapped NestApplication minus IngestionModule.
 *
 * Why exclude ingestion: IngestionService dials Binance on startup. The
 * decoupling we want to verify is exactly that AnalyticsModule and the WS
 * gateway only see Redis Pub/Sub events. Publishing synthetic events directly
 * to Pub/Sub is the most faithful way to exercise the architecture in test.
 *
 * NestJS modules are imported dynamically inside beforeAll so that env vars
 * (DATABASE_URL, REDIS_HOST, ...) populated from container ports are visible
 * by the time @nestjs/config's Joi validation runs at module evaluation time.
 */
describe('App e2e (REST + WS + Pub/Sub flow)', () => {
  let pgContainer: StartedPostgreSqlContainer;
  let redisContainer: StartedTestContainer;
  let app: INestApplication;
  let port: number;

  // Lazy refs to dynamically-imported symbols.
  let RedisChannelsRef: typeof import('@/shared/constants/redis-keys.const').RedisChannels;
  let RedisKeysRef: typeof import('@/shared/constants/redis-keys.const').RedisKeys;
  let CandleRepositoryRef: typeof import('@/modules/persistence/postgres/candle.repository').CandleRepository;
  let RedisServiceRef: typeof import('@/modules/persistence/redis/redis.service').RedisService;
  let PubSubServiceRef: typeof import('@/modules/persistence/redis/pubsub.service').PubSubService;

  beforeAll(async () => {
    pgContainer = await new PostgreSqlContainer('postgres:16-alpine')
      .withDatabase('crypto_monitor')
      .withUsername('crypto')
      .withPassword('crypto')
      .start();
    redisContainer = await new GenericContainer('redis:7-alpine')
      .withExposedPorts(6379)
      .start();

    process.env.NODE_ENV = 'test';
    process.env.PORT = '3001';
    process.env.LOG_LEVEL = 'warn';
    process.env.DATABASE_URL = pgContainer.getConnectionUri();
    process.env.REDIS_HOST = redisContainer.getHost();
    process.env.REDIS_PORT = String(redisContainer.getMappedPort(6379));
    process.env.BINANCE_WS_URL = 'wss://example.test/stream';
    process.env.BINANCE_REST_URL = 'https://example.test';
    process.env.TRADING_PAIRS = 'BTCUSDT,ETHUSDT';
    process.env.TIMEFRAMES = '1m,1h';

    const { Module, ValidationPipe } = await import('@nestjs/common');
    const { Test } = await import('@nestjs/testing');
    const { FastifyAdapter } = await import('@nestjs/platform-fastify');
    const { WsAdapter } = await import('@nestjs/platform-ws');
    const { DataSource } = await import('typeorm');

    const { CoreModule } = await import('@/modules/core');
    const { PersistenceModule } = await import('@/modules/persistence');
    const { AnalyticsModule } = await import('@/modules/analytics');
    const { ApiModule } = await import('@/modules/api');
    const { RealtimeModule } = await import('@/modules/realtime');

    ({ CandleRepository: CandleRepositoryRef } = await import(
      '@/modules/persistence/postgres/candle.repository'
    ));
    ({ RedisService: RedisServiceRef } = await import(
      '@/modules/persistence/redis/redis.service'
    ));
    ({ PubSubService: PubSubServiceRef } = await import(
      '@/modules/persistence/redis/pubsub.service'
    ));
    ({ RedisChannels: RedisChannelsRef, RedisKeys: RedisKeysRef } = await import(
      '@/shared/constants/redis-keys.const'
    ));

    @Module({
      imports: [CoreModule, PersistenceModule, AnalyticsModule, ApiModule, RealtimeModule],
    })
    class E2ETestModule {}

    const moduleRef = await Test.createTestingModule({
      imports: [E2ETestModule],
    }).compile();

    app = moduleRef.createNestApplication<NestFastifyApplication>(new FastifyAdapter());
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    );
    app.useWebSocketAdapter(new WsAdapter(app));
    app.setGlobalPrefix('api/v1', { exclude: ['health'] });

    const ds = app.get(DataSource);
    const qr = ds.createQueryRunner();
    await qr.connect();
    const { InitialSchema1700000000000 } = await import(
      '../../migrations/1700000000000-InitialSchema'
    );
    await new InitialSchema1700000000000().up(qr);
    await qr.release();

    await app.init();
    await (app as NestFastifyApplication).listen(0, '0.0.0.0');

    const server = (app as NestFastifyApplication).getHttpServer();
    const addr = server.address() as AddressInfo;
    port = addr.port;
  });

  afterAll(async () => {
    await app?.close().catch(() => undefined);
    await pgContainer?.stop().catch(() => undefined);
    await redisContainer?.stop().catch(() => undefined);
  });

  it('GET /health reports postgres + redis up', async () => {
    const res = await fetch(`http://127.0.0.1:${port}/health`);
    expect(res.ok).toBe(true);
    const body = (await res.json()) as { postgres: string; redis: string; binance: string };
    expect(body.postgres).toBe('up');
    expect(body.redis).toBe('up');
    expect(body.binance).toBe('unknown');
  });

  it('GET /api/v1/pairs returns the seeded trading pairs', async () => {
    const res = await fetch(`http://127.0.0.1:${port}/api/v1/pairs`);
    expect(res.ok).toBe(true);
    const body = (await res.json()) as Array<{ symbol: string }>;
    const symbols = body.map((p) => p.symbol).sort();
    expect(symbols).toEqual(expect.arrayContaining(['BTCUSDT', 'ETHUSDT']));
  });

  it('GET /api/v1/candles returns rows after a manually buffered kline', async () => {
    const repo = app.get(CandleRepositoryRef);
    const symbol = 'BTCUSDT';
    const t = Math.floor(Date.now() / 60_000) * 60_000;

    repo.bufferForBatchInsert({
      type: 'kline', symbol, timeframe: '1m', timestamp: t,
      candle: {
        openTime: t, closeTime: t + 59_999,
        open: '50000', high: '50100', low: '49900', close: '50050',
        volume: '1', tradesCount: 1, isClosed: true,
      },
    });
    await new Promise((r) => setTimeout(r, 1500));

    const res = await fetch(
      `http://127.0.0.1:${port}/api/v1/candles?symbol=BTCUSDT&timeframe=1m&limit=10`,
    );
    expect(res.ok).toBe(true);
    const body = (await res.json()) as { candles: unknown[] };
    expect(body.candles.length).toBeGreaterThanOrEqual(1);
  });

  it('WS subscribe -> Pub/Sub publish -> client receives kline.update', async () => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
    const inbox = createInbox(ws);

    await new Promise<void>((resolve, reject) => {
      ws.once('open', () => resolve());
      ws.once('error', reject);
    });

    await inbox.waitFor((m) => (m as { type: string }).type === 'connected');

    ws.send(
      JSON.stringify({
        event: 'subscribe',
        data: { symbols: ['BTCUSDT'], timeframes: ['1m'] },
      }),
    );
    await inbox.waitFor((m) => (m as { type: string }).type === 'subscribed');

    const pubsub = app.get(PubSubServiceRef);
    await pubsub.publish(RedisChannelsRef.marketUpdates, {
      type: 'kline',
      symbol: 'BTCUSDT',
      timeframe: '1m',
      timestamp: Date.now(),
      candle: {
        openTime: Date.now(),
        closeTime: Date.now() + 60_000,
        open: '1', high: '2', low: '0.5', close: '1.5',
        volume: '0', tradesCount: 0, isClosed: true,
      },
    });

    const got = await inbox.waitFor(
      (m) => (m as { type: string }).type === 'kline.update',
    );
    expect((got as { symbol: string }).symbol).toBe('BTCUSDT');

    ws.close();
  });

  it('AnalyticsService writes RSI to Redis after closed-kline events', async () => {
    const redis = app.get(RedisServiceRef);
    const pubsub = app.get(PubSubServiceRef);
    const symbol = 'ETHUSDT';
    const tf = '1m';

    const base = Date.now() - 60 * 60_000;
    for (let i = 0; i < 60; i += 1) {
      const close = String(100 + Math.sin(i / 5) * 5 + i * 0.1);
      await redis.pushRecentCandle(symbol, tf, {
        openTime: base + i * 60_000,
        closeTime: base + i * 60_000 + 59_999,
        open: '100', high: '110', low: '90', close,
        volume: '1', tradesCount: 1, isClosed: true,
      });
    }

    await pubsub.publish(RedisChannelsRef.marketUpdates, {
      type: 'kline', symbol, timeframe: tf, timestamp: Date.now(),
      candle: {
        openTime: Date.now(), closeTime: Date.now() + 60_000,
        open: '100', high: '110', low: '90', close: '105',
        volume: '1', tradesCount: 1, isClosed: true,
      },
    });

    await waitFor(async () => {
      const v = await redis.getIndicator(RedisKeysRef.indicatorRsi(symbol, tf));
      return v !== null;
    }, 5000);

    const rsi = await redis.getIndicator<{ value: number }>(
      RedisKeysRef.indicatorRsi(symbol, tf),
    );
    expect(rsi).not.toBeNull();
    expect(typeof rsi!.value).toBe('number');
  });
});

// ----- helpers -----

interface Inbox {
  waitFor(predicate: (msg: object) => boolean, timeoutMs?: number): Promise<object>;
}

/**
 * Attach a buffering message listener immediately so we never lose a server
 * frame between `ws.open` and the first explicit waitFor. waitFor() consumes
 * the first matching frame from the buffer (or future frames if none match yet).
 */
function createInbox(ws: WebSocket): Inbox {
  const buffer: object[] = [];
  const waiters: Array<{
    predicate: (m: object) => boolean;
    resolve: (m: object) => void;
  }> = [];

  ws.on('message', (data: WebSocket.RawData) => {
    let parsed: object;
    try {
      parsed = JSON.parse(data.toString()) as object;
    } catch {
      return;
    }
    const idx = waiters.findIndex((w) => w.predicate(parsed));
    if (idx >= 0) {
      const [w] = waiters.splice(idx, 1);
      w.resolve(parsed);
    } else {
      buffer.push(parsed);
    }
  });

  return {
    waitFor(predicate, timeoutMs = 5000) {
      const idx = buffer.findIndex(predicate);
      if (idx >= 0) return Promise.resolve(buffer.splice(idx, 1)[0]);
      return new Promise<object>((resolve, reject) => {
        const waiter = { predicate, resolve };
        waiters.push(waiter);
        setTimeout(() => {
          const i = waiters.indexOf(waiter);
          if (i >= 0) {
            waiters.splice(i, 1);
            reject(new Error('Timed out waiting for ws message'));
          }
        }, timeoutMs);
      });
    },
  };
}

async function waitFor(predicate: () => Promise<boolean>, timeoutMs: number): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await predicate()) return;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('waitFor timed out');
}
