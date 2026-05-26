import { Column, Entity, Index, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm';

import { TradingPairEntity } from './trading-pair.entity';

/**
 * OHLCV candle. Composite primary key (pair_id, timeframe, open_time) maps directly
 * to a Binance kline. Table is RANGE-partitioned by open_time at the SQL level —
 * TypeORM cannot model partitions natively, so the partitioning is created in the
 * initial migration and the entity is treated as a normal table for CRUD purposes.
 *
 * `is_closed = false` means the candle is still open (current bar) and may be
 * overwritten on each tick by upsert. `is_closed = true` is final and immutable.
 */
@Entity({ name: 'candles' })
@Index('idx_candles_pair_tf_time', ['pair', 'timeframe', 'openTime'])
export class CandleEntity {
  @PrimaryColumn({ type: 'int', name: 'pair_id' })
  pairId!: number;

  @PrimaryColumn({ type: 'varchar', length: 5 })
  timeframe!: string;

  @PrimaryColumn({ type: 'timestamptz', name: 'open_time' })
  openTime!: Date;

  @Column({ type: 'timestamptz', name: 'close_time' })
  closeTime!: Date;

  @Column({ type: 'numeric', precision: 20, scale: 10, name: 'open_price' })
  openPrice!: string;

  @Column({ type: 'numeric', precision: 20, scale: 10, name: 'high_price' })
  highPrice!: string;

  @Column({ type: 'numeric', precision: 20, scale: 10, name: 'low_price' })
  lowPrice!: string;

  @Column({ type: 'numeric', precision: 20, scale: 10, name: 'close_price' })
  closePrice!: string;

  @Column({ type: 'numeric', precision: 30, scale: 10 })
  volume!: string;

  @Column({ type: 'int', name: 'trades_count', default: 0 })
  tradesCount!: number;

  @Column({ type: 'boolean', name: 'is_closed', default: false })
  isClosed!: boolean;

  @ManyToOne(() => TradingPairEntity, (p) => p.candles, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'pair_id', referencedColumnName: 'id' })
  pair!: TradingPairEntity;
}
