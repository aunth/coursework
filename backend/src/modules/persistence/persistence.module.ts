import { Global, Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { RedisOptions } from 'ioredis';

import { APP_CONFIG } from '@/modules/core/config/app-config.constants';
import type { AppConfig } from '@/modules/core/config/app-config.interface';
import { POSTGRES_HEALTH, REDIS_HEALTH } from '@/modules/core/health/health.tokens';
import { CandleEntity } from './postgres/entities/candle.entity';
import { TradingPairEntity } from './postgres/entities/trading-pair.entity';
import { AuditLogEntity } from './postgres/entities/audit-log.entity';
import { CandleRepository } from './postgres/candle.repository';
import { PostgresHealthProbe } from './postgres/postgres-health.probe';
import { REDIS_OPTIONS, RedisService } from './redis/redis.service';
import { PubSubService } from './redis/pubsub.service';

/**
 * Layer 3 — storage. Owns all PostgreSQL and Redis access.
 *
 * @Global because every service-layer module reads or writes through it,
 * and re-importing in each feature module is noise for a modular monolith
 * with a single composition root.
 */
@Global()
@Module({
  imports: [
    TypeOrmModule.forRootAsync({
      inject: [APP_CONFIG],
      useFactory: (config: AppConfig) => ({
        type: 'postgres' as const,
        url: config.databaseUrl,
        entities: [TradingPairEntity, CandleEntity, AuditLogEntity],
        synchronize: false,
        logging: config.nodeEnv === 'development' ? ['warn', 'error'] : false,
        autoLoadEntities: false,
      }),
    }),
    TypeOrmModule.forFeature([TradingPairEntity, CandleEntity, AuditLogEntity]),
  ],
  providers: [
    {
      provide: REDIS_OPTIONS,
      inject: [APP_CONFIG],
      useFactory: (config: AppConfig): RedisOptions => ({
        host: config.redisHost,
        port: config.redisPort,
      }),
    },
    RedisService,
    PubSubService,
    CandleRepository,
    PostgresHealthProbe,
    { provide: POSTGRES_HEALTH, useExisting: PostgresHealthProbe },
    { provide: REDIS_HEALTH, useExisting: RedisService },
  ],
  exports: [
    CandleRepository,
    RedisService,
    PubSubService,
    TypeOrmModule,
    POSTGRES_HEALTH,
    REDIS_HEALTH,
  ],
})
export class PersistenceModule {}
