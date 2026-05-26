import { MigrationInterface, QueryRunner } from 'typeorm';

import { DEFAULT_TRADING_PAIRS } from '../src/shared/constants/trading-pairs.const';

/**
 * Initial schema — Layer 3 of the architecture.
 *
 * `candles` is RANGE-partitioned by open_time. We create one partition per
 * calendar month, starting at the first day of the current UTC month and
 * spanning the next 5 months. A simple cron-like maintenance job (out of
 * scope here) should append new partitions on the 25th of each month.
 *
 * The trading_pairs seed uses DEFAULT_TRADING_PAIRS as the deterministic
 * baseline; runtime can override the in-memory pair list via TRADING_PAIRS
 * env var, but the DB row is the source of truth for FK references.
 */
export class InitialSchema1700000000000 implements MigrationInterface {
  name = 'InitialSchema1700000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE trading_pairs (
        id           SERIAL PRIMARY KEY,
        symbol       VARCHAR(20) UNIQUE NOT NULL,
        base_asset   VARCHAR(10) NOT NULL,
        quote_asset  VARCHAR(10) NOT NULL,
        price_tick   NUMERIC(20, 10) NOT NULL DEFAULT 0.0000000001,
        is_active    BOOLEAN DEFAULT true,
        metadata     JSONB DEFAULT '{}'::jsonb,
        created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
      );
    `);

    await queryRunner.query(`
      CREATE TABLE candles (
        pair_id      INT NOT NULL REFERENCES trading_pairs(id) ON DELETE CASCADE,
        timeframe    VARCHAR(5) NOT NULL,
        open_time    TIMESTAMPTZ NOT NULL,
        close_time   TIMESTAMPTZ NOT NULL,
        open_price   NUMERIC(20, 10) NOT NULL,
        high_price   NUMERIC(20, 10) NOT NULL,
        low_price    NUMERIC(20, 10) NOT NULL,
        close_price  NUMERIC(20, 10) NOT NULL,
        volume       NUMERIC(30, 10) NOT NULL,
        trades_count INT NOT NULL DEFAULT 0,
        is_closed    BOOLEAN NOT NULL DEFAULT false,
        PRIMARY KEY (pair_id, timeframe, open_time)
      ) PARTITION BY RANGE (open_time);
    `);

    await queryRunner.query(
      `CREATE INDEX idx_candles_open_time ON candles (open_time DESC);`,
    );
    await queryRunner.query(
      `CREATE INDEX idx_candles_pair_tf_time ON candles (pair_id, timeframe, open_time DESC);`,
    );

    // Generate monthly partitions: current month + 5 future months.
    const partitions = this.buildMonthlyPartitions(new Date(), 6);
    for (const p of partitions) {
      await queryRunner.query(
        `CREATE TABLE IF NOT EXISTS ${p.name} PARTITION OF candles ` +
          `FOR VALUES FROM ('${p.from}') TO ('${p.to}');`,
      );
    }

    await queryRunner.query(`
      CREATE TABLE audit_logs (
        id          BIGSERIAL PRIMARY KEY,
        level       VARCHAR(10) NOT NULL,
        message     TEXT NOT NULL,
        context     JSONB,
        created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
      );
    `);
    await queryRunner.query(
      `CREATE INDEX idx_audit_logs_level_created ON audit_logs (level, created_at DESC);`,
    );

    for (const symbol of DEFAULT_TRADING_PAIRS) {
      const base = symbol.replace(/USDT$/, '').replace(/BTC$/, '');
      const quote = symbol.endsWith('USDT') ? 'USDT' : symbol.slice(-3);
      await queryRunner.query(
        `INSERT INTO trading_pairs (symbol, base_asset, quote_asset) ` +
          `VALUES ($1, $2, $3) ON CONFLICT (symbol) DO NOTHING;`,
        [symbol, base, quote],
      );
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS audit_logs;`);
    // Dropping the parent cascades to partitions.
    await queryRunner.query(`DROP TABLE IF EXISTS candles CASCADE;`);
    await queryRunner.query(`DROP TABLE IF EXISTS trading_pairs;`);
  }

  /**
   * Build monthly RANGE partitions starting from the first day of the UTC month
   * containing `start`. Returns `count` consecutive partitions.
   */
  private buildMonthlyPartitions(
    start: Date,
    count: number,
  ): Array<{ name: string; from: string; to: string }> {
    const out: Array<{ name: string; from: string; to: string }> = [];
    const y0 = start.getUTCFullYear();
    const m0 = start.getUTCMonth();
    for (let i = 0; i < count; i += 1) {
      const fromY = y0 + Math.floor((m0 + i) / 12);
      const fromM = (m0 + i) % 12;
      const toY = y0 + Math.floor((m0 + i + 1) / 12);
      const toM = (m0 + i + 1) % 12;

      const fmt = (y: number, m: number) =>
        `${y}-${String(m + 1).padStart(2, '0')}-01`;

      out.push({
        name: `candles_${fromY}_${String(fromM + 1).padStart(2, '0')}`,
        from: fmt(fromY, fromM),
        to: fmt(toY, toM),
      });
    }
    return out;
  }
}
