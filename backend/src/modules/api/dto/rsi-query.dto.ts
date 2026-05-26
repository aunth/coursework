import { IsIn, IsString } from 'class-validator';

import { ALLOWED_TIMEFRAMES_LIST, AllowedTimeframe } from './candles-query.dto';

/** Query DTO for indicator endpoints (kept generic — also used by /indicators). */
export class IndicatorQueryDto {
  @IsString()
  @IsIn(ALLOWED_TIMEFRAMES_LIST as unknown as string[])
  timeframe!: AllowedTimeframe;
}
