import { Test } from '@nestjs/testing';
import { ValidationPipe, NotFoundException } from '@nestjs/common';

import { MarketDataController } from '@/modules/api/market-data.controller';
import { MarketDataService } from '@/modules/api/market-data.service';
import { CandlesQueryDto } from '@/modules/api/dto/candles-query.dto';

describe('MarketDataController', () => {
  let controller: MarketDataController;
  let service: jest.Mocked<MarketDataService>;

  beforeEach(async () => {
    const module = await Test.createTestingModule({
      controllers: [MarketDataController],
      providers: [
        {
          provide: MarketDataService,
          useValue: {
            listPairs: jest.fn().mockResolvedValue([]),
            findCandles: jest.fn().mockResolvedValue([]),
            getPrice: jest.fn(),
            getTicker24h: jest.fn(),
            getIndicators: jest.fn(),
          },
        },
      ],
    }).compile();
    controller = module.get(MarketDataController);
    service = module.get(MarketDataService);
  });

  it('GET /candles returns shape { symbol, timeframe, count, candles }', async () => {
    service.findCandles.mockResolvedValue([
      {
        symbol: 'BTCUSDT', timeframe: '1m',
        openTime: 1, closeTime: 2,
        open: '1', high: '2', low: '0.5', close: '1.5',
        volume: '10', tradesCount: 1, isClosed: true,
      },
    ]);
    const q = Object.assign(new CandlesQueryDto(), {
      symbol: 'BTCUSDT',
      timeframe: '1m' as const,
      limit: 500,
    });
    const out = await controller.getCandles(q);
    expect(out).toMatchObject({
      symbol: 'BTCUSDT',
      timeframe: '1m',
      count: 1,
      candles: expect.any(Array),
    });
  });

  it('GET /price/:symbol forwards 404 from service', async () => {
    service.getPrice.mockRejectedValue(new NotFoundException('No price'));
    await expect(controller.getPrice('BTCUSDT')).rejects.toBeInstanceOf(NotFoundException);
  });

  it('uppercases the path symbol on /price/:symbol', async () => {
    service.getPrice.mockResolvedValue({ symbol: 'BTCUSDT', price: '1', source: 'price' });
    await controller.getPrice('btcusdt');
    expect(service.getPrice).toHaveBeenCalledWith('BTCUSDT');
  });

  it('rejects an invalid timeframe via the global ValidationPipe', async () => {
    const pipe = new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true });
    await expect(
      pipe.transform(
        { symbol: 'BTCUSDT', timeframe: '7m', limit: 100 },
        { type: 'query', metatype: CandlesQueryDto },
      ),
    ).rejects.toBeDefined();
  });

  it('rejects symbols with lowercase characters', async () => {
    const pipe = new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true });
    await expect(
      pipe.transform(
        { symbol: 'btcusdt', timeframe: '1m', limit: 100 },
        { type: 'query', metatype: CandlesQueryDto },
      ),
    ).rejects.toBeDefined();
  });
});
