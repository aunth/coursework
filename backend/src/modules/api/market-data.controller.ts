import { Controller, Get, Param, Query } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';

import { CandlesQueryDto } from './dto/candles-query.dto';
import { IndicatorQueryDto } from './dto/rsi-query.dto';
import { MarketDataService } from './market-data.service';

/**
 * REST controller — Layer 4. Read-only.
 *
 * Throttling: the global ThrottlerGuard already protects every endpoint at
 * 100 req / 60s / IP. Per-endpoint @Throttle() overrides are used only where
 * a tighter bound is appropriate (e.g. /candles bursts).
 */
@Controller()
export class MarketDataController {
  constructor(private readonly service: MarketDataService) {}

  @Get('pairs')
  async getPairs() {
    const pairs = await this.service.listPairs();
    return pairs.map((p) => ({
      symbol: p.symbol,
      baseAsset: p.baseAsset,
      quoteAsset: p.quoteAsset,
      isActive: p.isActive,
    }));
  }

  /**
   * GET /api/v1/candles?symbol=BTCUSDT&timeframe=1m&limit=500&from=<ms>&to=<ms>
   * limit default 500, max 1000.
   */
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @Get('candles')
  async getCandles(@Query() q: CandlesQueryDto) {
    const rows = await this.service.findCandles({
      symbol: q.symbol,
      timeframe: q.timeframe,
      limit: q.limit,
      from: q.from,
      to: q.to,
    });
    return { symbol: q.symbol, timeframe: q.timeframe, count: rows.length, candles: rows };
  }

  @Get('price/:symbol')
  async getPrice(@Param('symbol') symbol: string) {
    return this.service.getPrice(symbol.toUpperCase());
  }

  @Get('ticker24h/:symbol')
  async getTicker24h(@Param('symbol') symbol: string) {
    return this.service.getTicker24h(symbol.toUpperCase());
  }

  /**
   * GET /api/v1/indicators/:symbol?timeframe=1h
   * Returns whatever AnalyticsService has pre-computed; never recomputes here.
   */
  @Get('indicators/:symbol')
  async getIndicators(
    @Param('symbol') symbol: string,
    @Query() q: IndicatorQueryDto,
  ) {
    const data = await this.service.getIndicators(symbol.toUpperCase(), q.timeframe);
    return { symbol: symbol.toUpperCase(), timeframe: q.timeframe, ...data };
  }
}
