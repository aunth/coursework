import { Transform } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Matches, Max, Min } from 'class-validator';

const ALLOWED_TIMEFRAMES = ['1m', '5m', '15m', '1h', '4h', '1d'] as const;
export type AllowedTimeframe = (typeof ALLOWED_TIMEFRAMES)[number];

export const ALLOWED_TIMEFRAMES_LIST: ReadonlyArray<string> = ALLOWED_TIMEFRAMES;

export class CandlesQueryDto {
  /** Trading pair symbol, e.g. BTCUSDT. */
  @IsString()
  @Matches(/^[A-Z0-9]+$/, { message: 'symbol must be uppercase alphanumeric' })
  symbol!: string;

  @IsString()
  @IsIn(ALLOWED_TIMEFRAMES as unknown as string[])
  timeframe!: AllowedTimeframe;

  @IsOptional()
  @Transform(({ value }) => (value !== undefined ? Number(value) : undefined))
  @IsInt()
  @Min(1)
  @Max(1000)
  limit: number = 500;

  @IsOptional()
  @Transform(({ value }) => (value !== undefined ? Number(value) : undefined))
  @IsInt()
  from?: number;

  @IsOptional()
  @Transform(({ value }) => (value !== undefined ? Number(value) : undefined))
  @IsInt()
  to?: number;
}
