import { Module } from '@nestjs/common';

import { MarketDataController } from './market-data.controller';
import { MarketDataService } from './market-data.service';

/**
 * Layer 4, REST. Read-only translation between HTTP and the storage layer.
 * No business logic — every value either lives in PostgreSQL (history) or
 * Redis (real-time + indicators).
 */
@Module({
  controllers: [MarketDataController],
  providers: [MarketDataService],
})
export class ApiModule {}
