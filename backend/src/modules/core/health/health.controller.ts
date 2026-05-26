import { Controller, Get, Inject, Logger, Optional } from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';

import {
  BINANCE_HEALTH,
  HealthProbe,
  POSTGRES_HEALTH,
  REDIS_HEALTH,
} from './health.tokens';

type Status = 'up' | 'down' | 'unknown';

interface HealthResponse {
  postgres: Status;
  redis: Status;
  binance: Status;
  timestamp: number;
}

/**
 * GET /health — liveness/readiness combined.
 *
 * Each probe is optional: subsystems wire themselves in by providing a token.
 * Until a subsystem registers, its status is reported as `unknown` rather than
 * `down`, so step-by-step bring-up of the modular monolith does not look broken.
 */
@SkipThrottle()
@Controller('health')
export class HealthController {
  private readonly logger = new Logger(HealthController.name);

  constructor(
    @Optional() @Inject(POSTGRES_HEALTH) private readonly postgres?: HealthProbe,
    @Optional() @Inject(REDIS_HEALTH) private readonly redis?: HealthProbe,
    @Optional() @Inject(BINANCE_HEALTH) private readonly binance?: HealthProbe,
  ) {}

  @Get()
  async check(): Promise<HealthResponse> {
    const [postgres, redis, binance] = await Promise.all([
      this.probe(this.postgres),
      this.probe(this.redis),
      this.probe(this.binance),
    ]);
    return { postgres, redis, binance, timestamp: Date.now() };
  }

  private async probe(p?: HealthProbe): Promise<Status> {
    if (!p) return 'unknown';
    try {
      const ok = await p.isHealthy();
      return ok ? 'up' : 'down';
    } catch (err) {
      this.logger.warn(`Health probe failure: ${(err as Error).message}`);
      return 'down';
    }
  }
}
