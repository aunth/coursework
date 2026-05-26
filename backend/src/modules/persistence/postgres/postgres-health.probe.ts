import { Injectable, Logger } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

import { HealthProbe } from '@/modules/core/health/health.tokens';

/**
 * Liveness probe: a one-shot `SELECT 1`. Cheap, but bypassed under load — the
 * probe is gated by Nest's controller throttler exemption.
 */
@Injectable()
export class PostgresHealthProbe implements HealthProbe {
  private readonly logger = new Logger(PostgresHealthProbe.name);

  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  async isHealthy(): Promise<boolean> {
    if (!this.dataSource.isInitialized) return false;
    try {
      await this.dataSource.query('SELECT 1');
      return true;
    } catch (err) {
      this.logger.warn(`Postgres health probe failed: ${(err as Error).message}`);
      return false;
    }
  }
}
