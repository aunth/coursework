import { KlineCandle } from '@/shared/dto/market-event.dto';
import { CandleRow } from '@/modules/persistence/postgres/candle.repository';

/**
 * Merge Postgres history with Redis recent window into one ascending series.
 *
 * Why: bootstrap writes ~100 closed candles to Redis only; Postgres may hold a
 * handful of sparse rows from partial ingestion. Returning Postgres alone leaves
 * huge time gaps on the chart — candles look "disconnected".
 *
 * On duplicate openTime, Redis wins (hotter, includes the open bar).
 */
export function mergeCandleSources(
  postgres: CandleRow[],
  redis: KlineCandle[],
  meta: { symbol: string; timeframe: string },
  limit: number,
): CandleRow[] {
  const byOpenTime = new Map<number, CandleRow>();

  for (const c of postgres) {
    byOpenTime.set(c.openTime, c);
  }

  for (const c of redis) {
    byOpenTime.set(c.openTime, {
      symbol: meta.symbol,
      timeframe: meta.timeframe,
      openTime: c.openTime,
      closeTime: c.closeTime,
      open: c.open,
      high: c.high,
      low: c.low,
      close: c.close,
      volume: c.volume,
      tradesCount: c.tradesCount,
      isClosed: c.isClosed,
    });
  }

  return Array.from(byOpenTime.values())
    .filter(isValidCandleRow)
    .sort((a, b) => a.openTime - b.openTime)
    .slice(-limit);
}

function isValidCandleRow(c: CandleRow): boolean {
  const o = Number(c.open);
  const h = Number(c.high);
  const l = Number(c.low);
  const cl = Number(c.close);
  if (![o, h, l, cl].every(Number.isFinite)) return false;
  if (h < l) return false;
  if (h < Math.max(o, cl) || l > Math.min(o, cl)) return false;
  return true;
}
