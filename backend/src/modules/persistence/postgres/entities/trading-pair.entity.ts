import { Column, CreateDateColumn, Entity, Index, OneToMany, PrimaryGeneratedColumn } from 'typeorm';

import { CandleEntity } from './candle.entity';

@Entity({ name: 'trading_pairs' })
export class TradingPairEntity {
  @PrimaryGeneratedColumn({ type: 'int' })
  id!: number;

  @Index({ unique: true })
  @Column({ type: 'varchar', length: 20 })
  symbol!: string;

  @Column({ type: 'varchar', length: 10, name: 'base_asset' })
  baseAsset!: string;

  @Column({ type: 'varchar', length: 10, name: 'quote_asset' })
  quoteAsset!: string;

  @Column({ type: 'numeric', precision: 20, scale: 10, name: 'price_tick', default: 0.0000000001 })
  priceTick!: string;

  @Column({ type: 'boolean', name: 'is_active', default: true })
  isActive!: boolean;

  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" })
  metadata!: Record<string, unknown>;

  @CreateDateColumn({ type: 'timestamptz', name: 'created_at' })
  createdAt!: Date;

  @OneToMany(() => CandleEntity, (c) => c.pair)
  candles!: CandleEntity[];
}
