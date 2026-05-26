import { Injectable } from '@nestjs/common';

import { KlineEvent, TickerEvent, TradeEvent } from '@/shared/dto/market-event.dto';

import { BinanceKlineEnvelopeDto } from './dto/binance-kline.dto';
import { BinanceTickerDto } from './dto/binance-ticker.dto';
import { BinanceTradeDto } from './dto/binance-trade.dto';

/**
 * Pure stateless mapping from Binance wire DTOs to internal MarketEvent.
 *
 * Pure: no side effects, no I/O, deterministic, no logging.
 * The point of this layer is to isolate "Binance shape" from everything
 * downstream so a future provider swap requires only this file to change.
 */
@Injectable()
export class NormalizationService {
  normalizeKline(envelope: BinanceKlineEnvelopeDto): KlineEvent {
    const k = envelope.k;
    return {
      type: 'kline',
      symbol: envelope.s,
      timeframe: k.i,
      timestamp: envelope.E,
      candle: {
        openTime: k.t,
        closeTime: k.T,
        open: k.o,
        high: k.h,
        low: k.l,
        close: k.c,
        volume: k.v,
        tradesCount: k.n,
        isClosed: k.x,
      },
    };
  }

  normalizeTicker(raw: BinanceTickerDto): TickerEvent {
    return {
      type: 'ticker',
      symbol: raw.s,
      timestamp: raw.E,
      data: {
        lastPrice: raw.c,
        priceChange: raw.p,
        priceChangePercent: raw.P,
        high24h: raw.h,
        low24h: raw.l,
        volume24h: raw.v,
      },
    };
  }

  normalizeTrade(raw: BinanceTradeDto): TradeEvent {
    return {
      type: 'trade',
      symbol: raw.s,
      timestamp: raw.T,
      trade: {
        price: raw.p,
        quantity: raw.q,
        isBuyerMaker: raw.m,
      },
    };
  }
}
