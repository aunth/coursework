import { ArrayMaxSize, ArrayMinSize, IsArray, IsString, Matches } from 'class-validator';

export class ClientSubscribeDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @IsString({ each: true })
  @Matches(/^[A-Z0-9]+$/, { each: true, message: 'symbols must be uppercase alphanumeric' })
  symbols!: string[];

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(20)
  @IsString({ each: true })
  timeframes!: string[];
}

export class ClientUnsubscribeDto extends ClientSubscribeDto {}

export interface ClientEnvelope {
  type: string;
  payload?: unknown;
}
