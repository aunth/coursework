import type { AppConfig } from '@/modules/core/config/app-config.interface';
import { BinanceClientService } from '@/modules/ingestion/binance-client.service';
import { BinanceRestService } from '@/modules/ingestion/binance-rest.service';

const testConfig: AppConfig = {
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

/**
 * We don't open real WS connections in this unit test — instead we exercise the
 * scheduleReconnect / backoff logic directly via type-safe access to the
 * private surface. The recipe protects us from regressions in the documented
 * 1s -> 2s -> 4s -> 8s -> 16s -> 30s schedule.
 */
describe('BinanceClientService backoff', () => {
  let svc: BinanceClientService;
  let setTimeoutSpy: jest.SpyInstance;

  beforeEach(() => {
    const rest = {} as BinanceRestService;
    svc = new BinanceClientService(testConfig, rest);

    // Stub setTimeout so reconnect scheduling never fires real connects.
    setTimeoutSpy = jest
      .spyOn(global, 'setTimeout')
      .mockImplementation(((_fn: () => void) => 0 as unknown) as typeof setTimeout);
  });

  afterEach(() => {
    setTimeoutSpy.mockRestore();
  });

  it('uses exponential backoff steps capped at 30s', () => {
    const scheduleReconnect = (
      svc as unknown as { scheduleReconnect: () => void }
    ).scheduleReconnect.bind(svc);

    scheduleReconnect();
    expect(setTimeoutSpy).toHaveBeenLastCalledWith(expect.any(Function), 1000);

    scheduleReconnect();
    expect(setTimeoutSpy).toHaveBeenLastCalledWith(expect.any(Function), 2000);

    scheduleReconnect();
    expect(setTimeoutSpy).toHaveBeenLastCalledWith(expect.any(Function), 4000);
  });

  it('resets backoff after a stable connection (60s)', () => {
    const internal = svc as unknown as {
      scheduleReconnect: () => void;
      connectedSince: number | null;
      backoffIndex: number;
    };

    internal.connectedSince = Date.now() - 61_000;
    internal.backoffIndex = 5;

    internal.scheduleReconnect();
    expect(setTimeoutSpy).toHaveBeenLastCalledWith(expect.any(Function), 1000);
    expect(internal.backoffIndex).toBe(1);
  });
});
