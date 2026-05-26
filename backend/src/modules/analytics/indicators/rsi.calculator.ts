import { Injectable } from '@nestjs/common';
import { RSI } from 'technicalindicators';

import { IndicatorValue } from './sma.calculator';

/**
 * Relative Strength Index (Wilder's smoothing as implemented in `technicalindicators`).
 * Returns the latest value or null when below the period requirement.
 */
@Injectable()
export class RsiCalculator {
  calculate(closes: number[], period: number, timestamp: number): IndicatorValue | null {
    if (!Number.isInteger(period) || period <= 0) return null;
    // RSI needs period + 1 closes to produce its first value.
    if (closes.length < period + 1) return null;

    const out = RSI.calculate({ period, values: closes });
    if (out.length === 0) return null;

    const value = out[out.length - 1];
    if (!Number.isFinite(value)) return null;
    return { value, timestamp };
  }
}
