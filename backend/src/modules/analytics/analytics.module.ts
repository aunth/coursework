import { Module } from '@nestjs/common';

import { SmaCalculator } from './indicators/sma.calculator';
import { RsiCalculator } from './indicators/rsi.calculator';
import { PriceChangeCalculator } from './indicators/price-change.calculator';
import { AnalyticsService } from './analytics.service';

/**
 * Layer 2, Service 2 — AnalyticsModule.
 *
 * Self-contained. Inputs come exclusively from Redis Pub/Sub
 * (RedisChannels.marketUpdates) and Redis recentCandles state.
 * Outputs are written to Redis indicator:* keys.
 */
@Module({
  providers: [SmaCalculator, RsiCalculator, PriceChangeCalculator, AnalyticsService],
  exports: [],
})
export class AnalyticsModule {}
