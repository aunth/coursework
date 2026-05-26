/**
 * Default trading pair set — used only as a fallback when TRADING_PAIRS env var
 * is missing. Production pair selection comes from configuration. Keeping a
 * default lets tests and migrations seed deterministic data.
 */
export const DEFAULT_TRADING_PAIRS: ReadonlyArray<string> = [
  'BTCUSDT',
  'ETHUSDT',
  'BNBUSDT',
  'SOLUSDT',
  'XRPUSDT',
] as const;

export const DEFAULT_TIMEFRAMES: ReadonlyArray<string> = [
  '1m',
  '5m',
  '15m',
  '1h',
  '4h',
  '1d',
] as const;

export const SUPPORTED_TIMEFRAMES: ReadonlySet<string> = new Set([
  '1m',
  '3m',
  '5m',
  '15m',
  '30m',
  '1h',
  '2h',
  '4h',
  '6h',
  '8h',
  '12h',
  '1d',
  '3d',
  '1w',
  '1M',
]);

/**
 * Map a base+quote pair into a canonical Binance symbol. Centralized so REST,
 * WS, and tests stay in lockstep.
 */
export function makeSymbol(base: string, quote: string): string {
  return `${base.toUpperCase()}${quote.toUpperCase()}`;
}
