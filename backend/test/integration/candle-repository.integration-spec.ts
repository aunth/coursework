import { Test, TestingModule } from '@nestjs/testing';
import { TypeOrmModule } from '@nestjs/typeorm';
import { PostgreSqlContainer, StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { DataSource } from 'typeorm';

import { TradingPairEntity } from '@/modules/persistence/postgres/entities/trading-pair.entity';
import { CandleEntity } from '@/modules/persistence/postgres/entities/candle.entity';
import { AuditLogEntity } from '@/modules/persistence/postgres/entities/audit-log.entity';
import { CandleRepository } from '@/modules/persistence/postgres/candle.repository';

import { InitialSchema1700000000000 } from '../../migrations/1700000000000-InitialSchema';

jest.setTimeout(180_000);

describe('CandleRepository integration (Postgres + partitioned table)', () => {
  let container: StartedPostgreSqlContainer;
  let module: TestingModule;
  let repo: CandleRepository;
  let dataSource: DataSource;

  beforeAll(async () => {
    container = await new PostgreSqlContainer('postgres:16-alpine')
      .withDatabase('crypto_monitor')
      .withUsername('crypto')
      .withPassword('crypto')
      .start();

    module = await Test.createTestingModule({
      imports: [
        TypeOrmModule.forRoot({
          type: 'postgres',
          url: container.getConnectionUri(),
          entities: [TradingPairEntity, CandleEntity, AuditLogEntity],
          synchronize: false,
        }),
        TypeOrmModule.forFeature([TradingPairEntity, CandleEntity, AuditLogEntity]),
      ],
      providers: [CandleRepository],
    }).compile();

    repo = module.get(CandleRepository);
    dataSource = module.get(DataSource);

    // Apply schema by running the migration directly against the running DB.
    const queryRunner = dataSource.createQueryRunner();
    await queryRunner.connect();
    await new InitialSchema1700000000000().up(queryRunner);
    await queryRunner.release();

    // The repository starts the buffered flush pipeline in onModuleInit.
    repo.onModuleInit();
  });

  afterAll(async () => {
    await repo.onModuleDestroy().catch(() => undefined);
    await module.close().catch(() => undefined);
    await container.stop().catch(() => undefined);
  });

  it('seeds trading pairs via migration', async () => {
    const pairs = await repo.findActivePairs();
    const symbols = pairs.map((p) => p.symbol).sort();
    expect(symbols).toEqual(expect.arrayContaining(['BTCUSDT', 'ETHUSDT']));
  });

  it('buffered insert -> findCandles round trip', async () => {
    const symbol = 'BTCUSDT';
    const baseTime = Math.floor(Date.now() / 60_000) * 60_000; // recent minute boundary

    for (let i = 0; i < 5; i += 1) {
      repo.bufferForBatchInsert({
        type: 'kline',
        symbol,
        timeframe: '1m',
        timestamp: baseTime + i * 60_000,
        candle: {
          openTime: baseTime + i * 60_000,
          closeTime: baseTime + i * 60_000 + 59_999,
          open: '50000',
          high: '50100',
          low: '49900',
          close: String(50000 + i),
          volume: '1.0',
          tradesCount: 1,
          isClosed: true,
        },
      });
    }

    // Wait > flush interval (1s) for the RxJS pipeline to drain.
    await new Promise((r) => setTimeout(r, 1500));

    const rows = await repo.findCandles({ symbol, timeframe: '1m', limit: 100 });
    expect(rows.length).toBeGreaterThanOrEqual(5);
    // Most recent close should be 50004 (last inserted).
    expect(rows[rows.length - 1].close).toMatch(/^50004(\.0+)?$/);
  });

  it('upsert overwrites an open candle on second buffered write', async () => {
    const symbol = 'ETHUSDT';
    const t = Math.floor(Date.now() / 60_000) * 60_000;

    repo.bufferForBatchInsert({
      type: 'kline', symbol, timeframe: '1m', timestamp: t,
      candle: {
        openTime: t, closeTime: t + 59_999,
        open: '3000', high: '3100', low: '2900', close: '3050',
        volume: '0.5', tradesCount: 1, isClosed: false,
      },
    });
    await new Promise((r) => setTimeout(r, 1200));

    repo.bufferForBatchInsert({
      type: 'kline', symbol, timeframe: '1m', timestamp: t,
      candle: {
        openTime: t, closeTime: t + 59_999,
        open: '3000', high: '3200', low: '2900', close: '3150',
        volume: '0.7', tradesCount: 2, isClosed: false,
      },
    });
    await new Promise((r) => setTimeout(r, 1200));

    const rows = await repo.findCandles({ symbol, timeframe: '1m', limit: 1 });
    expect(rows[0].close).toMatch(/^3150/);
    expect(rows[0].high).toMatch(/^3200/);
  });
});
