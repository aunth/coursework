import { mergeCandleSources } from '@/modules/api/candle-merge';
import type { CandleRow } from '@/modules/persistence/postgres/candle.repository';

describe('mergeCandleSources', () => {
  const meta = { symbol: 'BNBUSDT', timeframe: '1m' };

  it('fills gaps when Postgres is sparse and Redis has recent window', () => {
    const postgres: CandleRow[] = [
      row(1_000_000, '100'),
      row(1_060_000, '101'),
    ];
    const redis = [
      kline(1_700_000, '660'),
      kline(1_760_000, '661'),
      kline(1_820_000, '662'),
    ];

    const merged = mergeCandleSources(postgres, redis, meta, 500);
    expect(merged.map((c) => c.openTime)).toEqual([1_000_000, 1_060_000, 1_700_000, 1_760_000, 1_820_000]);
  });

  it('prefers Redis on duplicate openTime', () => {
    const postgres: CandleRow[] = [row(1_000_000, '100')];
    const redis = [kline(1_000_000, '200')];

    const merged = mergeCandleSources(postgres, redis, meta, 10);
    expect(merged).toHaveLength(1);
    expect(merged[0]!.close).toBe('200');
  });
});

function row(openTime: number, close: string): CandleRow {
  return {
    symbol: 'BNBUSDT',
    timeframe: '1m',
    openTime,
    closeTime: openTime + 59_999,
    open: close,
    high: close,
    low: close,
    close,
    volume: '1',
    tradesCount: 1,
    isClosed: true,
  };
}

function kline(openTime: number, close: string) {
  return {
    openTime,
    closeTime: openTime + 59_999,
    open: close,
    high: close,
    low: close,
    close,
    volume: '1',
    tradesCount: 1,
    isClosed: true,
  };
}
