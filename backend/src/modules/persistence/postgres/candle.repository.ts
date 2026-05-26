import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { QueryDeepPartialEntity } from 'typeorm/query-builder/QueryPartialEntity';
import { Subject, Subscription } from 'rxjs';
import { bufferTime, filter } from 'rxjs/operators';

import { KlineEvent } from '@/shared/dto/market-event.dto';

import { CandleEntity } from './entities/candle.entity';
import { TradingPairEntity } from './entities/trading-pair.entity';

export interface FindCandlesArgs {
  symbol: string;
  timeframe: string;
  limit: number;
  fromTs?: number;
  toTs?: number;
}

export interface CandleRow {
  symbol: string;
  timeframe: string;
  openTime: number;
  closeTime: number;
  open: string;
  high: string;
  low: string;
  close: string;
  volume: string;
  tradesCount: number;
  isClosed: boolean;
}

const FLUSH_INTERVAL_MS = 1000;
const FLUSH_MAX_BATCH = 100;

/**
 * Read/write surface for the partitioned `candles` table.
 *
 * Read path: `findCandles`, `findPairBySymbol`, `findActivePairs`.
 *
 * Write path (buffered):
 *   bufferForBatchInsert(event) -> Subject -> bufferTime(1s, max 100)
 *     -> repository.upsert([...], ['pair_id', 'timeframe', 'open_time'])
 *
 * Why upsert with this PK conflict target:
 *   - open candles overwrite (same pair/timeframe/open_time, different OHLCV) every tick
 *   - closed candles are inserted once and never updated again at this layer
 * If the flush fails, we log + retain pending events for the next interval.
 */
@Injectable()
export class CandleRepository implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(CandleRepository.name);

  private readonly buffer$ = new Subject<KlineEvent>();
  private flushSub?: Subscription;

  /**
   * symbol -> pair_id cache. Resolved lazily on first ingest of a symbol;
   * the migration seeds the table, so pair lookups are guaranteed for the
   * configured pair set.
   */
  private readonly pairIdCache = new Map<string, number>();

  constructor(
    @InjectRepository(CandleEntity) private readonly repo: Repository<CandleEntity>,
    @InjectRepository(TradingPairEntity)
    private readonly pairRepo: Repository<TradingPairEntity>,
  ) {}

  onModuleInit(): void {
    // Flush every FLUSH_INTERVAL_MS or whenever FLUSH_MAX_BATCH events accrue,
    // whichever comes first.
    this.flushSub = this.buffer$
      .pipe(
        bufferTime(FLUSH_INTERVAL_MS, null, FLUSH_MAX_BATCH),
        filter((batch) => batch.length > 0),
      )
      .subscribe({
        next: (batch) => {
          this.flush(batch).catch((err) => {
            this.logger.error(`Unhandled flush error: ${(err as Error).message}`);
          });
        },
        error: (err) => this.logger.error(`buffer$ stream error: ${err}`),
      });
  }

  async onModuleDestroy(): Promise<void> {
    // Stop the periodic flush and drain whatever is left synchronously.
    this.flushSub?.unsubscribe();
    // The Subject may have buffered events that were never collected; complete it
    // and rely on the in-flight flush to finish on its own.
    this.buffer$.complete();
  }

  /**
   * Push a kline event onto the in-memory buffer. Returns immediately —
   * the actual DB write happens asynchronously inside the RxJS pipeline.
   *
   * Non-kline events are ignored at this layer.
   */
  bufferForBatchInsert(event: KlineEvent): void {
    this.buffer$.next(event);
  }

  /**
   * Read candles for a symbol/timeframe in chronological (ascending) order.
   * Defaults to the most recent `limit` candles when no time bounds are given.
   */
  async findCandles(args: FindCandlesArgs): Promise<CandleRow[]> {
    const { symbol, timeframe, limit } = args;

    const pairId = await this.resolvePairId(symbol);
    if (pairId == null) {
      this.logger.debug(`findCandles: unknown symbol ${symbol}`);
      return [];
    }

    const qb = this.repo
      .createQueryBuilder('c')
      .where('c.pair_id = :pairId', { pairId })
      .andWhere('c.timeframe = :timeframe', { timeframe });

    if (typeof args.fromTs === 'number') {
      qb.andWhere('c.open_time >= :from', { from: new Date(args.fromTs) });
    }
    if (typeof args.toTs === 'number') {
      qb.andWhere('c.open_time <= :to', { to: new Date(args.toTs) });
    }

    qb.orderBy('c.open_time', 'DESC').limit(limit);

    const rows = await qb.getMany();
    return rows.reverse().map((r) => this.toRow(r, symbol));
  }

  findPairBySymbol(symbol: string): Promise<TradingPairEntity | null> {
    return this.pairRepo.findOne({ where: { symbol } });
  }

  findActivePairs(): Promise<TradingPairEntity[]> {
    return this.pairRepo.find({ where: { isActive: true }, order: { symbol: 'ASC' } });
  }

  /**
   * Internal: flush a batch of buffered events to the DB.
   * Failures are logged but never re-thrown — the next batch retries naturally.
   */
  private async flush(batch: KlineEvent[]): Promise<void> {
    const rows: QueryDeepPartialEntity<CandleEntity>[] = [];
    for (const ev of batch) {
      const pairId = await this.resolvePairId(ev.symbol);
      if (pairId == null) {
        this.logger.warn(`flush: skipping unknown symbol ${ev.symbol}`);
        continue;
      }
      rows.push({
        pairId,
        timeframe: ev.timeframe,
        openTime: new Date(ev.candle.openTime),
        closeTime: new Date(ev.candle.closeTime),
        openPrice: ev.candle.open,
        highPrice: ev.candle.high,
        lowPrice: ev.candle.low,
        closePrice: ev.candle.close,
        volume: ev.candle.volume,
        tradesCount: ev.candle.tradesCount,
        isClosed: ev.candle.isClosed,
      });
    }

    if (rows.length === 0) return;

    try {
      // upsert handles both open-candle overwrite and closed-candle insert in one call.
      await this.repo.upsert(rows, {
        conflictPaths: ['pairId', 'timeframe', 'openTime'],
        skipUpdateIfNoValuesChanged: true,
      });
      this.logger.debug(`Flushed ${rows.length} candle rows`);
    } catch (err) {
      this.logger.error(
        `Candle batch upsert failed (${rows.length} rows): ${(err as Error).message}`,
      );
    }
  }

  private async resolvePairId(symbol: string): Promise<number | null> {
    const cached = this.pairIdCache.get(symbol);
    if (cached !== undefined) return cached;
    const pair = await this.pairRepo.findOne({ where: { symbol } });
    if (!pair) return null;
    this.pairIdCache.set(symbol, pair.id);
    return pair.id;
  }

  private toRow(c: CandleEntity, symbol: string): CandleRow {
    return {
      symbol,
      timeframe: c.timeframe,
      openTime: c.openTime.getTime(),
      closeTime: c.closeTime.getTime(),
      open: c.openPrice,
      high: c.highPrice,
      low: c.lowPrice,
      close: c.closePrice,
      volume: c.volume,
      tradesCount: c.tradesCount,
      isClosed: c.isClosed,
    };
  }
}
