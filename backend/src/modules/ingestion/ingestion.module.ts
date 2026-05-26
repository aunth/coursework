import { Module } from '@nestjs/common';

import { BINANCE_HEALTH } from '@/modules/core/health/health.tokens';

import { BinanceClientService } from './binance-client.service';
import { BinanceRestService } from './binance-rest.service';
import { ValidationService } from './validation.service';
import { NormalizationService } from './normalization.service';
import { RoutingService } from './routing.service';
import { IngestionService } from './ingestion.service';

/**
 * Layer 2, Service 1 — IngestionModule.
 *
 * Every dependency is private to this module; the only outbound surface is
 * the side effects produced via PersistenceModule (which is @Global).
 * AnalyticsModule and RealtimeModule do NOT import IngestionModule — they
 * consume Redis Pub/Sub instead.
 */
@Module({
  providers: [
    BinanceRestService,
    BinanceClientService,
    ValidationService,
    NormalizationService,
    RoutingService,
    IngestionService,
    { provide: BINANCE_HEALTH, useExisting: BinanceClientService },
  ],
  exports: [BINANCE_HEALTH],
})
export class IngestionModule {}
