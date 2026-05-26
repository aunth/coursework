import { Injectable } from '@nestjs/common';
import { SMA } from 'technicalindicators';

export interface IndicatorValue {
  value: number;
  timestamp: number;
}

/**
 * Simple Moving Average. Pure: closes[] in, single trailing value out.
 *
 * Returns null if there is insufficient data (< period closes) or the
 * library produces no output — callers must treat null as "not enough data
 * yet" rather than zero.
 */
@Injectable()
export class SmaCalculator {
  calculate(closes: number[], period: number, timestamp: number): IndicatorValue | null {
    if (!Number.isInteger(period) || period <= 0) return null;
    if (closes.length < period) return null;

    const out = SMA.calculate({ period, values: closes });
    if (out.length === 0) return null;

    const value = out[out.length - 1];
    if (!Number.isFinite(value)) return null;
    return { value, timestamp };
  }
}
