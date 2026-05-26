import { configValidationSchema, type ValidatedEnv } from './config.schema';
import type { AppConfig } from './app-config.interface';
import { parseList } from './config.schema';

/**
 * Validate env with Joi. Returns SCREAMING_SNAKE_CASE keys for ConfigModule.forRoot({ validate })
 * so Nest assigns them onto process.env before other providers boot.
 */
export function validateAppConfig(env: Record<string, unknown> = process.env): ValidatedEnv {
  const { error, value } = configValidationSchema.validate(env, {
    abortEarly: false,
    allowUnknown: true,
    stripUnknown: true,
  });

  if (error) {
    throw new Error(`Config validation error: ${error.message}`);
  }

  return value as ValidatedEnv;
}

/**
 * Validate env and map to camelCase AppConfig for APP_CONFIG injection.
 * Throws on invalid env so the process fails fast at boot.
 */
export function loadAppConfig(env: Record<string, unknown> = process.env): AppConfig {
  return mapValidatedEnvToAppConfig(validateAppConfig(env));
}

function mapValidatedEnvToAppConfig(env: ValidatedEnv): AppConfig {
  return {
    nodeEnv: env.NODE_ENV,
    port: env.PORT,
    logLevel: env.LOG_LEVEL,
    databaseUrl: env.DATABASE_URL,
    redisHost: env.REDIS_HOST,
    redisPort: env.REDIS_PORT,
    wsBaseUrl: env.BINANCE_WS_URL,
    restBaseUrl: env.BINANCE_REST_URL,
    tradingPairs: parseList(env.TRADING_PAIRS),
    timeframes: parseList(env.TIMEFRAMES),
    throttleTtl: env.THROTTLE_TTL,
    throttleLimit: env.THROTTLE_LIMIT,
  };
}
