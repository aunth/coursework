/**
 * Display-side numeric formatting.
 *
 * The wire keeps prices as exchange-precision strings; we only convert to
 * Number at the rendering boundary, where a few ULPs of drift are visually
 * irrelevant.
 */

export function fmtPrice(value: string | number, maxDigits = 8): string {
  const n = typeof value === 'string' ? Number(value) : value;
  if (!Number.isFinite(n)) return '—';
  // Heuristic precision: BTC-style large numbers get 2 decimals, dust pairs
  // keep more. This avoids the "0.00" rendering for micro-priced assets.
  let digits: number;
  const abs = Math.abs(n);
  if (abs >= 1000) digits = 2;
  else if (abs >= 1) digits = 4;
  else if (abs >= 0.01) digits = 6;
  else digits = maxDigits;
  return n.toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: digits,
  });
}

export function fmtPercent(value: number): string {
  if (!Number.isFinite(value)) return '—';
  const sign = value > 0 ? '+' : '';
  return `${sign}${value.toFixed(2)}%`;
}

export function fmtVolume(value: string | number): string {
  const n = typeof value === 'string' ? Number(value) : value;
  if (!Number.isFinite(n)) return '—';
  if (n >= 1e9) return `${(n / 1e9).toFixed(2)}B`;
  if (n >= 1e6) return `${(n / 1e6).toFixed(2)}M`;
  if (n >= 1e3) return `${(n / 1e3).toFixed(2)}K`;
  return n.toFixed(2);
}

export function fmtTime(ts: number): string {
  return new Date(ts).toLocaleTimeString();
}
