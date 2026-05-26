/**
 * Centralized Redis key templates and channel names.
 *
 * Why centralized: Redis keys are an implicit contract between IngestionService
 * (writer), AnalyticsService (reader/writer), the REST controller (reader),
 * and the WebSocket gateway (reader). One source of truth prevents drift.
 */
export const RedisKeys = {
  /** Latest tick price. TTL 60s — stale price beats no price for the UI. */
  price: (symbol: string): string => `price:${symbol}`,

  /** Full 24h ticker payload, JSON-encoded. TTL 60s. */
  ticker24h: (symbol: string): string => `ticker24h:${symbol}`,

  /** Most recent (possibly open) candle for `{symbol}:{timeframe}`. */
  latestCandle: (symbol: string, timeframe: string): string =>
    `candles:${symbol}:${timeframe}:latest`,

  /**
   * Sorted set of the last N closed candles, scored by openTime (ms).
   * Trimmed to 200 elements via ZREMRANGEBYRANK.
   */
  recentCandles: (symbol: string, timeframe: string): string =>
    `candles:${symbol}:${timeframe}:recent`,

  indicatorRsi: (symbol: string, timeframe: string): string =>
    `indicator:rsi:${symbol}:${timeframe}`,

  indicatorSma: (symbol: string, timeframe: string, period: number): string =>
    `indicator:sma:${symbol}:${timeframe}:${period}`,

  indicatorPriceChange: (symbol: string, timeframe: string): string =>
    `indicator:pricechange:${symbol}:${timeframe}`,
} as const;

export const RedisChannels = {
  /** Single inter-service event bus. AnalyticsService and MarketGateway subscribe. */
  marketUpdates: 'market-updates',
} as const;

/** Maximum recent candles retained in the sorted-set window per symbol/timeframe. */
export const RECENT_CANDLES_WINDOW = 200;
