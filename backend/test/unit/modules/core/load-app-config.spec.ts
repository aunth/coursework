import { loadAppConfig } from '@/modules/core/config/load-app-config';

describe('loadAppConfig', () => {
  it('maps env vars to camelCase AppConfig', () => {
    const config = loadAppConfig({
      NODE_ENV: 'test',
      PORT: '3001',
      LOG_LEVEL: 'warn',
      DATABASE_URL: 'postgres://localhost:5432/db',
      REDIS_HOST: '127.0.0.1',
      REDIS_PORT: '6379',
      BINANCE_WS_URL: 'wss://stream.binance.com:9443/stream',
      BINANCE_REST_URL: 'https://api.binance.com',
      TRADING_PAIRS: 'BTCUSDT,ETHUSDT',
      TIMEFRAMES: '1m,1h',
      THROTTLE_TTL: '60',
      THROTTLE_LIMIT: '100',
    });

    expect(config.wsBaseUrl).toBe('wss://stream.binance.com:9443/stream');
    expect(config.restBaseUrl).toBe('https://api.binance.com');
    expect(config.tradingPairs).toEqual(['BTCUSDT', 'ETHUSDT']);
    expect(config.timeframes).toEqual(['1m', '1h']);
    expect(config.port).toBe(3001);
  });

  it('throws on invalid env', () => {
    expect(() =>
      loadAppConfig({
        DATABASE_URL: 'not-a-url',
        REDIS_HOST: 'localhost',
        REDIS_PORT: '6379',
        BINANCE_WS_URL: 'wss://stream.binance.com/stream',
        BINANCE_REST_URL: 'https://api.binance.com',
        TRADING_PAIRS: 'BTCUSDT',
        TIMEFRAMES: '1m',
      }),
    ).toThrow(/Config validation error/);
  });
});
