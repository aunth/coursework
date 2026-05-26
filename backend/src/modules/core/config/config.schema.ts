import * as Joi from 'joi';

import { SUPPORTED_TIMEFRAMES } from '@/shared/constants/trading-pairs.const';

/**
 * Joi schema for raw environment variables (SCREAMING_SNAKE_CASE).
 *
 * Loaded by CoreModule via @nestjs/config `validate: validateAppConfig`.
 * Mapped to camelCase `AppConfig` after validation — see load-app-config.ts.
 */
export const configValidationSchema = Joi.object({
  NODE_ENV: Joi.string().valid('development', 'test', 'production').default('development'),

  PORT: Joi.number().integer().min(1).max(65535).default(3000),
  LOG_LEVEL: Joi.string().valid('error', 'warn', 'info', 'debug', 'verbose').default('info'),

  DATABASE_URL: Joi.string()
    .uri({ scheme: ['postgres', 'postgresql'] })
    .required(),

  REDIS_HOST: Joi.string().hostname().required(),
  REDIS_PORT: Joi.number().integer().min(1).max(65535).required(),

  BINANCE_WS_URL: Joi.string()
    .uri({ scheme: ['ws', 'wss'] })
    .required(),
  BINANCE_REST_URL: Joi.string()
    .uri({ scheme: ['http', 'https'] })
    .required(),

  TRADING_PAIRS: Joi.string()
    .pattern(/^[A-Z0-9]+(,[A-Z0-9]+)*$/)
    .required(),
  TIMEFRAMES: Joi.string()
    .custom((value: string, helpers) => {
      const parts = value.split(',').map((s) => s.trim());
      for (const p of parts) {
        if (!SUPPORTED_TIMEFRAMES.has(p)) {
          return helpers.error('any.invalid', { value: p });
        }
      }
      return value;
    })
    .required(),

  THROTTLE_TTL: Joi.number().integer().min(1).default(60),
  THROTTLE_LIMIT: Joi.number().integer().min(1).default(100),
});

/** Output shape of Joi validation (env var names). */
export interface ValidatedEnv {
  NODE_ENV: 'development' | 'test' | 'production';
  PORT: number;
  LOG_LEVEL: 'error' | 'warn' | 'info' | 'debug' | 'verbose';
  DATABASE_URL: string;
  REDIS_HOST: string;
  REDIS_PORT: number;
  BINANCE_WS_URL: string;
  BINANCE_REST_URL: string;
  TRADING_PAIRS: string;
  TIMEFRAMES: string;
  THROTTLE_TTL: number;
  THROTTLE_LIMIT: number;
}

/** Parses a comma-separated env var into a unique uppercase array. */
export function parseList(raw: string): string[] {
  return Array.from(new Set(raw.split(',').map((s) => s.trim()).filter(Boolean)));
}
