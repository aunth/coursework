/**
 * Wire types — mirror the backend response shapes 1:1.
 *
 * Numeric fields stay as strings on the wire to preserve full exchange
 * precision. Convert to Number only at the rendering boundary.
 */

export interface TradingPair {
  symbol: string;
  baseAsset: string;
  quoteAsset: string;
  isActive: boolean;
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

export interface CandlesResponse {
  symbol: string;
  timeframe: string;
  count: number;
  candles: CandleRow[];
}

export interface PriceResponse {
  symbol: string;
  price: string;
  source: string;
}

export interface TickerData {
  lastPrice: string;
  priceChange: string;
  priceChangePercent: string;
  high24h: string;
  low24h: string;
  volume24h: string;
}

export interface IndicatorValueWithPeriod {
  value: number;
  timestamp: number;
  period: number;
}

export interface PriceChangeValue {
  absolute: number;
  percent: number;
  fromPrice: number;
  toPrice: number;
  timestamp: number;
  lookback: number;
}

export interface IndicatorBundle {
  symbol: string;
  timeframe: string;
  rsi: IndicatorValueWithPeriod | null;
  sma20: IndicatorValueWithPeriod | null;
  sma50: IndicatorValueWithPeriod | null;
  priceChange: PriceChangeValue | null;
}

// ----- WebSocket payloads (what the server pushes) -----

export interface KlineCandle {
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

export type ServerMessage =
  | { type: 'connected'; serverTime: number; id: string }
  | { type: 'subscribed'; symbols: string[]; timeframes: string[] }
  | { type: 'unsubscribed' }
  | { type: 'error'; message: string }
  | { type: 'kline.update'; symbol: string; timeframe: string; candle: KlineCandle }
  | { type: 'ticker.update'; symbol: string; data: TickerData }
  | {
      type: 'trade.update';
      symbol: string;
      trade: { price: string; quantity: string; isBuyerMaker: boolean };
    };

export interface SubscribePayload {
  event: 'subscribe' | 'unsubscribe';
  data: { symbols: string[]; timeframes: string[] };
}

export type Timeframe = '1m' | '5m' | '15m' | '1h' | '4h' | '1d';

export const TIMEFRAMES: Timeframe[] = ['1m', '5m', '15m', '1h', '4h', '1d'];
