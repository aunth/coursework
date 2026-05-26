import { IsBoolean, IsInt, IsNumberString, IsString } from 'class-validator';

/**
 * Binance individual trade (`<symbol>@trade`).
 *
 * Reference: https://developers.binance.com/docs/binance-spot-api-docs/web-socket-streams#trade-streams
 */
export class BinanceTradeDto {
  @IsString()
  e!: string; // event type ('trade' or 'aggTrade')

  @IsInt()
  E!: number; // event time

  @IsInt()
  T!: number; // trade time

  @IsString()
  s!: string; // symbol

  @IsInt()
  t!: number; // trade id

  @IsNumberString()
  p!: string; // price

  @IsNumberString()
  q!: string; // quantity

  @IsInt()
  b!: number; // buyer order id

  @IsInt()
  a!: number; // seller order id

  @IsBoolean()
  m!: boolean; // is the buyer the market maker

  @IsBoolean()
  M!: boolean; // ignore (best price match)
}
