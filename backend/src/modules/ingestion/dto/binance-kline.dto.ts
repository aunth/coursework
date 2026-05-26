import { Type } from 'class-transformer';
import { IsBoolean, IsInt, IsNumberString, IsString, ValidateNested } from 'class-validator';

/**
 * Binance kline payload (combined-stream `data.k` shape).
 *
 * Exchange wire format: numeric fields are sent as decimal strings.
 * We validate them as numeric strings, then NormalizationService maps to KlineEvent.
 *
 * Reference: https://developers.binance.com/docs/binance-spot-api-docs/web-socket-streams#klinecandlestick-streams-for-utc
 */
export class BinanceKlineDto {
  @IsInt()
  t!: number; // open time (ms)

  @IsInt()
  T!: number; // close time (ms)

  @IsString()
  s!: string; // symbol

  @IsString()
  i!: string; // interval

  @IsInt()
  f!: number; // first trade id

  @IsInt()
  L!: number; // last trade id

  @IsNumberString()
  o!: string; // open price

  @IsNumberString()
  c!: string; // close price

  @IsNumberString()
  h!: string; // high price

  @IsNumberString()
  l!: string; // low price

  @IsNumberString()
  v!: string; // base asset volume

  @IsNumberString()
  q!: string; // quote asset volume

  @IsInt()
  n!: number; // number of trades

  @IsBoolean()
  x!: boolean; // is candle closed

  @IsNumberString()
  V!: string; // taker buy base asset volume

  @IsNumberString()
  Q!: string; // taker buy quote asset volume

  @IsString()
  B!: string; // ignore (Binance sends it; not used downstream)
}

/** Envelope for `<symbol>@kline_<interval>` stream payloads. */
export class BinanceKlineEnvelopeDto {
  @IsString()
  e!: string; // event type, always 'kline' for this stream

  @IsInt()
  E!: number; // event time

  @IsString()
  s!: string;

  @ValidateNested()
  @Type(() => BinanceKlineDto)
  k!: BinanceKlineDto;
}
