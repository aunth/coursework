import { BinanceKlineEnvelopeDto } from '@/modules/ingestion/dto/binance-kline.dto';
import { BinanceTickerDto } from '@/modules/ingestion/dto/binance-ticker.dto';
import { BinanceTradeDto } from '@/modules/ingestion/dto/binance-trade.dto';
import { NormalizationService } from '@/modules/ingestion/normalization.service';

describe('NormalizationService', () => {
  const svc = new NormalizationService();

  it('maps a Binance kline envelope to KlineEvent with exact fields', () => {
    const envelope = Object.assign(new BinanceKlineEnvelopeDto(), {
      e: 'kline',
      E: 1700000000000,
      s: 'BTCUSDT',
      k: {
        t: 1700000000000,
        T: 1700000059999,
        s: 'BTCUSDT',
        i: '1m',
        o: '50000.00',
        c: '50100.00',
        h: '50200.00',
        l: '49900.00',
        v: '12.345',
        n: 100,
        x: true,
      },
    });
    const out = svc.normalizeKline(envelope);
    expect(out).toMatchObject({
      type: 'kline',
      symbol: 'BTCUSDT',
      timeframe: '1m',
      timestamp: 1700000000000,
      candle: {
        openTime: 1700000000000,
        closeTime: 1700000059999,
        open: '50000.00',
        high: '50200.00',
        low: '49900.00',
        close: '50100.00',
        volume: '12.345',
        tradesCount: 100,
        isClosed: true,
      },
    });
  });

  it('maps a Binance ticker to TickerEvent with exact fields', () => {
    const dto = Object.assign(new BinanceTickerDto(), {
      e: '24hrTicker', E: 1, s: 'BTCUSDT',
      c: '50100', p: '100', P: '0.2', h: '51000', l: '49000', v: '12345',
    });
    const out = svc.normalizeTicker(dto);
    expect(out).toEqual({
      type: 'ticker',
      symbol: 'BTCUSDT',
      timestamp: 1,
      data: {
        lastPrice: '50100',
        priceChange: '100',
        priceChangePercent: '0.2',
        high24h: '51000',
        low24h: '49000',
        volume24h: '12345',
      },
    });
  });

  it('maps a Binance trade to TradeEvent with exact fields', () => {
    const dto = Object.assign(new BinanceTradeDto(), {
      e: 'trade', E: 1, T: 2, s: 'BTCUSDT', p: '50000', q: '0.5', m: false,
    });
    const out = svc.normalizeTrade(dto);
    expect(out).toEqual({
      type: 'trade',
      symbol: 'BTCUSDT',
      timestamp: 2,
      trade: { price: '50000', quantity: '0.5', isBuyerMaker: false },
    });
  });
});
