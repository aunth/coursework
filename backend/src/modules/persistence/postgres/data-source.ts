import 'reflect-metadata';
import { DataSource } from 'typeorm';
import * as dotenv from 'dotenv';
import * as path from 'path';

import { CandleEntity, TradingPairEntity, AuditLogEntity } from './entities';

dotenv.config({ path: path.resolve(process.cwd(), '.env') });

/**
 * DataSource used by the TypeORM CLI (migrations) and by integration tests.
 * Application code uses the NestJS DataSource provided by TypeOrmModule.forRoot
 * — they share the same entity/migration set.
 *
 * TypeORM CLI requires exactly one DataSource export in this file (default only).
 */
const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  throw new Error('DATABASE_URL is not set');
}

export default new DataSource({
  type: 'postgres',
  url: databaseUrl,
  entities: [TradingPairEntity, CandleEntity, AuditLogEntity],
  migrations: [path.join(__dirname, '../../../../migrations/*.{ts,js}')],
  synchronize: false,
  logging: process.env.NODE_ENV === 'development' ? ['error', 'warn'] : false,
});
