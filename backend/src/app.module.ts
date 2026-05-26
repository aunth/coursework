import { Module } from '@nestjs/common';

import { CoreModule } from './modules/core';
import { PersistenceModule } from './modules/persistence';
import { IngestionModule } from './modules/ingestion';
import { AnalyticsModule } from './modules/analytics';
import { ApiModule } from './modules/api';
import { RealtimeModule } from './modules/realtime';

/**
 * Root module — composition root for the modular monolith.
 *
 * Modules are wired in 1:1 with the architectural layers from the course paper:
 *   CoreModule         → cross-cutting (config, logger, throttler, health)
 *   PersistenceModule  → Layer 3 (Postgres, Redis cache, Pub/Sub)
 *   IngestionModule    → Layer 2, Service 1 (Binance → write fan-out)
 *   AnalyticsModule    → Layer 2, Service 2 (Pub/Sub → indicators → Redis)
 *   ApiModule          → Layer 4, REST
 *   RealtimeModule     → Layer 4, WebSocket
 */
@Module({
  imports: [
    CoreModule,
    PersistenceModule,
    IngestionModule,
    AnalyticsModule,
    ApiModule,
    RealtimeModule,
  ],
})
export class AppModule {}
