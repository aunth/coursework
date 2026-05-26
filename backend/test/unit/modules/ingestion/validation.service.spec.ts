import { ValidationService } from '@/modules/ingestion/validation.service';
import { BinanceKlineEnvelopeDto } from '@/modules/ingestion/dto/binance-kline.dto';
import { BinanceTickerDto } from '@/modules/ingestion/dto/binance-ticker.dto';
import { BinanceTradeDto } from '@/modules/ingestion/dto/binance-trade.dto';

describe('ValidationService — Binance wire payloads', () => {
  const svc = new ValidationService();

  it('accepts a full 24hrTicker payload (forbidNonWhitelisted regression)', async () => {
    const payload = {
    e: '24hrTicker',
    E: 1779749024118,
    s: 'BNBUSDT',
    p: '6.98000000',
    P: '1.067',
    w: '664.43768105',
    x: '654.02000000',
    c: '661.00000000',
    Q: '0.19100000',
    b: '660.99000000',
    B: '53.22400000',
    a: '661.00000000',
    A: '12.00000000',
    o: '654.02000000',
    h: '673.07000000',
    l: '653.50000000',
    v: '123456.78900000',
    q: '82000000.00000000',
    O: 1779660800000,
    C: 1779747199999,
    F: 1501000000,
    L: 1501637162,
    n: 50000,
  };
    await expect(svc.validate(BinanceTickerDto, payload)).resolves.toMatchObject({
      s: 'BNBUSDT',
      c: '661.00000000',
    });
  });

  it('accepts a full kline envelope payload (forbidNonWhitelisted regression)', async () => {
    const payload = {
      e: 'kline',
      E: 1779749024118,
      s: 'BNBUSDT',
      k: {
        t: 1779748980000,
        T: 1779749039999,
        s: 'BNBUSDT',
        i: '1m',
        f: 1501636954,
        L: 1501637162,
        o: '661.02000000',
        c: '661.00000000',
        h: '661.02000000',
        l: '660.99000000',
        v: '12.34500000',
        n: 42,
        x: false,
        q: '8160.00000000',
        V: '6.00000000',
        Q: '3966.00000000',
        B: '0',
      },
    };
    await expect(svc.validate(BinanceKlineEnvelopeDto, payload)).resolves.toMatchObject({
      s: 'BNBUSDT',
      k: { i: '1m', x: false },
    });
  });

  it('accepts a full trade payload (forbidNonWhitelisted regression)', async () => {
    const payload = {
      e: 'trade',
      E: 1779749024118,
      s: 'BNBUSDT',
      t: 1501637162,
      p: '661.00000000',
      q: '0.19100000',
      b: 123456789,
      a: 987654321,
      T: 1779749024100,
      m: true,
      M: true,
    };
    await expect(svc.validate(BinanceTradeDto, payload)).resolves.toMatchObject({
      s: 'BNBUSDT',
      p: '661.00000000',
    });
  });
});
