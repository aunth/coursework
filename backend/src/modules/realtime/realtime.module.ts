import { Module } from '@nestjs/common';

import { ValidationService } from '@/modules/ingestion/validation.service';

import { MarketGateway } from './market.gateway';

/**
 * Layer 4 — WebSocket gateway.
 *
 * Note: ValidationService is provided here directly because IngestionModule
 * does not export it (it's an internal detail of ingestion). For client
 * payload validation we want the same DTO/class-validator pipeline.
 * Providing it again keeps module boundaries clean and avoids exposing
 * IngestionModule's internals.
 */
@Module({
  providers: [ValidationService, MarketGateway],
})
export class RealtimeModule {}
