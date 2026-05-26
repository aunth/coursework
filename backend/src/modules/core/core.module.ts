import { Module, Global } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { APP_GUARD } from '@nestjs/core';
import { WinstonModule } from 'nest-winston';

import { APP_CONFIG } from './config/app-config.constants';
import type { AppConfig } from './config/app-config.interface';
import { loadAppConfig, validateAppConfig } from './config/load-app-config';
import { buildWinstonConfig } from './logger/winston.config';
import { HealthController } from './health/health.controller';

/**
 * CoreModule — cross-cutting infrastructure.
 *
 * Responsibilities:
 *   - load and validate environment via Joi → typed AppConfig
 *   - wire winston as the global Nest logger
 *   - register a global throttler (default: 100 req / 60s / IP)
 *   - expose GET /health
 *
 * @Global so feature modules inject APP_CONFIG without re-importing CoreModule.
 */
@Global()
@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      validate: validateAppConfig,
    }),

    WinstonModule.forRootAsync({
      inject: [APP_CONFIG],
      useFactory: (config: AppConfig) =>
        buildWinstonConfig({
          nodeEnv: config.nodeEnv,
          logLevel: config.logLevel,
        }),
    }),

    ThrottlerModule.forRootAsync({
      inject: [APP_CONFIG],
      useFactory: (config: AppConfig) => [
        {
          ttl: config.throttleTtl * 1000,
          limit: config.throttleLimit,
        },
      ],
    }),
  ],
  controllers: [HealthController],
  providers: [
    {
      provide: APP_CONFIG,
      useFactory: (): ReturnType<typeof loadAppConfig> => loadAppConfig(),
    },
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
  ],
  exports: [ConfigModule, APP_CONFIG],
})
export class CoreModule {}
