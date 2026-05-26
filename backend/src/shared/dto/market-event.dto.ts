/**
 * Canonical internal market event shape — produced by NormalizationService
 * and consumed by every downstream component (RoutingService, AnalyticsService,
 * MarketGateway). Decoupled from the Binance wire format on purpose: a future
 * change of upstream provider should not ripple beyond NormalizationService.
 *
 * Numeric fields are kept as strings to preserve full exchange precision.
 */
export type MarketEventType = 'kline' | 'ticker' | 'trade';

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

export interface KlineEvent {
  type: 'kline';
  symbol: string;
  timeframe: string;
  timestamp: number;
  candle: KlineCandle;
}

export interface TickerData {
  lastPrice: string;
  priceChange: string;
  priceChangePercent: string;
  high24h: string;
  low24h: string;
  volume24h: string;
}

export interface TickerEvent {
  type: 'ticker';
  symbol: string;
  timestamp: number;
  data: TickerData;
}

export interface TradeEvent {
  type: 'trade';
  symbol: string;
  timestamp: number;
  trade: {
    price: string;
    quantity: string;
    isBuyerMaker: boolean;
  };
}

export type MarketEvent = KlineEvent | TickerEvent | TradeEvent;
