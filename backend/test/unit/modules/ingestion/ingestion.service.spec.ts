import type { AppConfig } from '@/modules/core/config/app-config.interface';
import { CandleRepository } from '@/modules/persistence/postgres/candle.repository';
import { RedisService } from '@/modules/persistence/redis/redis.service';
import { KlineEvent, MarketEvent, TickerEvent } from '@/shared/dto/market-event.dto';
import { BinanceClientService } from '@/modules/ingestion/binance-client.service';
import { BinanceRestService } from '@/modules/ingestion/binance-rest.service';
import { ValidationService } from '@/modules/ingestion/validation.service';
import { NormalizationService } from '@/modules/ingestion/normalization.service';
import { RoutingService } from '@/modules/ingestion/routing.service';
import { IngestionService } from '@/modules/ingestion/ingestion.service';

function sampleKlineEnvelope(overrides: Record<string, unknown> = {}) {
  return {
    e: 'kline',
    E: 1700000000000,
    s: 'BTCUSDT',
    k: {
      t: 1700000000000,
      T: 1700000059999,
      s: 'BTCUSDT',
      i: '1m',
      f: 100,
      L: 200,
      o: '50000.00',
      c: '50100.00',
      h: '50200.00',
      l: '49900.00',
      v: '12.345',
      q: '617250.00',
      n: 100,
      x: true,
      V: '6.000',
      Q: '300000.00',
      B: '0',
    },
    ...overrides,
  };
}

function sampleTicker(overrides: Record<string, unknown> = {}) {
  return {
    e: '24hrTicker',
    E: 1,
    s: 'BTCUSDT',
    p: '0',
    P: '0',
    w: '50000',
    x: '49900',
    c: '50000',
    Q: '0.1',
    b: '49999',
    B: '1',
    a: '50001',
    A: '1',
    o: '49900',
    h: '0',
    l: '0',
    v: '0',
    q: '0',
    O: 1,
    C: 2,
    F: 3,
    L: 4,
    n: 5,
    ...overrides,
  };
}

/**
 * Trace test: prove that IngestionService.handleRawMessage walks the full
 * validate -> normalize -> route pipeline for kline, ticker, and trade
 * combined-stream envelopes.
 */
describe('IngestionService.handleRawMessage', () => {
  let svc: IngestionService;
  let routingRoute: jest.SpyInstance;
  let setMessageHandlerSpy: jest.SpyInstance;

  beforeEach(() => {
    const config: AppConfig = {
      nodeEnv: 'test',
      port: 3000,
      logLevel: 'warn',
      databaseUrl: 'postgres://localhost/test',
      redisHost: 'localhost',
      redisPort: 6379,
      wsBaseUrl: 'wss://example.test/stream',
      restBaseUrl: 'https://example.test',
      tradingPairs: ['BTCUSDT'],
      timeframes: ['1m'],
      throttleTtl: 60,
      throttleLimit: 100,
    };

    const binanceClient = {
      setMessageHandler: jest.fn(),
      start: jest.fn(),
    } as unknown as BinanceClientService;
    setMessageHandlerSpy = jest.spyOn(binanceClient, 'setMessageHandler');

    const binanceRest = {
      fetchExchangeInfo: jest.fn().mockResolvedValue([]),
      fetchKlines: jest.fn().mockResolvedValue([]),
    } as unknown as BinanceRestService;

    const validation = new ValidationService();
    const normalization = new NormalizationService();
    const routing = {
      route: jest.fn().mockResolvedValue(undefined),
    } as unknown as RoutingService;
    routingRoute = jest.spyOn(routing, 'route');

    const candleRepo = {} as CandleRepository;
    const redis = {
      pushRecentCandle: jest.fn().mockResolvedValue(undefined),
    } as unknown as RedisService;

    svc = new IngestionService(
      config,
      binanceClient,
      binanceRest,
      validation,
      normalization,
      routing,
      candleRepo,
      redis,
    );
  });

  it('routes a combined-stream kline envelope through to RoutingService.route', async () => {
    const raw = {
      stream: 'btcusdt@kline_1m',
      data: sampleKlineEnvelope(),
    };
    await svc.handleRawMessage(raw);

    expect(routingRoute).toHaveBeenCalledTimes(1);
    const event = routingRoute.mock.calls[0][0] as KlineEvent;
    expect(event.type).toBe('kline');
    expect(event.symbol).toBe('BTCUSDT');
    expect(event.timeframe).toBe('1m');
    expect(event.candle.close).toBe('50100.00');
    expect(event.candle.isClosed).toBe(true);
  });

  it('routes a ticker envelope', async () => {
    await svc.handleRawMessage({
      stream: 'btcusdt@ticker',
      data: sampleTicker(),
    });
    const event = routingRoute.mock.calls[0][0] as TickerEvent;
    expect(event.type).toBe('ticker');
    expect(event.data.lastPrice).toBe('50000');
  });

  it('drops messages with unknown event type', async () => {
    await svc.handleRawMessage({ stream: 'x', data: { e: 'whatever' } });
    expect(routingRoute).not.toHaveBeenCalled();
  });

  it('catches validation errors and never throws', async () => {
    const malformed = {
      stream: 'btcusdt@kline_1m',
      data: sampleKlineEnvelope({ E: 'not-a-number' }),
    };
    await expect(svc.handleRawMessage(malformed)).resolves.toBeUndefined();
    expect(routingRoute).not.toHaveBeenCalled();
  });

  it('handles plain (non-combined) envelope without stream wrapper', async () => {
    await svc.handleRawMessage(sampleTicker());
    const event = routingRoute.mock.calls[0][0] as MarketEvent;
    expect(event.type).toBe('ticker');
  });

  it('onModuleInit wires the binance message handler', async () => {
    // Internals of bootstrap (REST exchangeInfo / fetchKlines) are mocked away.
    await svc.onModuleInit();
    expect(setMessageHandlerSpy).toHaveBeenCalledTimes(1);
  });
});
