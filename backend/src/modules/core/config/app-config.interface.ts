/**
 * Typed application configuration (camelCase).
 *
 * Populated once at boot by `loadAppConfig()` after Joi validates process.env.
 * Inject via `@Inject(APP_CONFIG) config: AppConfig` and use `config.wsBaseUrl`,
 * not stringly-typed `config.getOrThrow('BINANCE_WS_URL')`.
 */
export interface AppConfig {
  nodeEnv: 'development' | 'test' | 'production';
  port: number;
  logLevel: 'error' | 'warn' | 'info' | 'debug' | 'verbose';

  databaseUrl: string;

  redisHost: string;
  redisPort: number;

  wsBaseUrl: string;
  restBaseUrl: string;

  /** Uppercase symbols, deduped — parsed from TRADING_PAIRS. */
  tradingPairs: string[];
  /** Parsed from TIMEFRAMES, validated against SUPPORTED_TIMEFRAMES. */
  timeframes: string[];

  throttleTtl: number;
  throttleLimit: number;
}
