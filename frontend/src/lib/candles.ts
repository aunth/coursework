import type { CandlestickData, UTCTimestamp } from 'lightweight-charts';
import type { CandleRow, KlineCandle } from '@/api/types';

/**
 * Build a single ascending series for lightweight-charts.
 * Dedupes by bar time; live candle overwrites the REST row for the same openTime.
 */
export function buildChartSeries(
  candles: CandleRow[],
  live?: KlineCandle | null,
): CandlestickData<UTCTimestamp>[] {
  const byTime = new Map<number, CandlestickData<UTCTimestamp>>();

  for (const c of candles) {
    const point = rowToPoint(c);
    if (point) byTime.set(point.time, point);
  }

  if (live) {
    const point = klineToPoint(live);
    if (point) byTime.set(point.time, point);
  }

  return Array.from(byTime.values()).sort((a, b) => a.time - b.time);
}

function rowToPoint(c: CandleRow): CandlestickData<UTCTimestamp> | null {
  return ohlcToPoint(c.openTime, c.open, c.high, c.low, c.close);
}

function klineToPoint(c: KlineCandle): CandlestickData<UTCTimestamp> | null {
  return ohlcToPoint(c.openTime, c.open, c.high, c.low, c.close);
}

function ohlcToPoint(
  openTimeMs: number,
  open: string,
  high: string,
  low: string,
  close: string,
): CandlestickData<UTCTimestamp> | null {
  const o = Number(open);
  const h = Number(high);
  const l = Number(low);
  const c = Number(close);
  if (![o, h, l, c].every(Number.isFinite)) return null;
  if (h < l) return null;

  return {
    time: Math.floor(openTimeMs / 1000) as UTCTimestamp,
    open: o,
    high: h,
    low: l,
    close: c,
  };
}
