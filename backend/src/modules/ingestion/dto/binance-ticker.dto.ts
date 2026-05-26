import { IsInt, IsNumberString, IsString } from 'class-validator';

/**
 * Binance individual symbol 24hr ticker (`<symbol>@ticker`).
 *
 * We whitelist every field Binance sends — ValidationService uses
 * forbidNonWhitelisted, so omitting optional-looking fields still breaks
 * ingestion at runtime.
 *
 * Reference: https://developers.binance.com/docs/binance-spot-api-docs/web-socket-streams#individual-symbol-ticker-streams
 */
export class BinanceTickerDto {
  @IsString()
  e!: string; // event type ('24hrTicker' or '24hrMiniTicker')

  @IsInt()
  E!: number; // event time

  @IsString()
  s!: string; // symbol

  @IsNumberString()
  p!: string; // 24h price change (absolute)

  @IsNumberString()
  P!: string; // 24h price change (%)

  @IsNumberString()
  w!: string; // weighted average price

  @IsNumberString()
  x!: string; // first trade price in the 24h window

  @IsNumberString()
  c!: string; // last price

  @IsNumberString()
  Q!: string; // last quantity

  @IsNumberString()
  b!: string; // best bid price

  @IsNumberString()
  B!: string; // best bid quantity

  @IsNumberString()
  a!: string; // best ask price

  @IsNumberString()
  A!: string; // best ask quantity

  @IsNumberString()
  o!: string; // open price

  @IsNumberString()
  h!: string; // 24h high

  @IsNumberString()
  l!: string; // 24h low

  @IsNumberString()
  v!: string; // 24h volume (base asset)

  @IsNumberString()
  q!: string; // 24h volume (quote asset)

  @IsInt()
  O!: number; // statistics open time

  @IsInt()
  C!: number; // statistics close time

  @IsInt()
  F!: number; // first trade id

  @IsInt()
  L!: number; // last trade id

  @IsInt()
  n!: number; // total number of trades
}
