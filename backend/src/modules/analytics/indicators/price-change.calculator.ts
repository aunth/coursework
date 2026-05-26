import { Injectable } from '@nestjs/common';

import { IndicatorValue } from './sma.calculator';

export interface PriceChangeValue extends IndicatorValue {
  /** Absolute price delta over the window (last - reference). */
  absolute: number;
  /** Percent change relative to the reference. */
  percent: number;
  /** Reference candle close used for the comparison. */
  referenceClose: number;
}

/**
 * Last close vs close N candles ago. The default lookback is 24 — a daily change
 * over hourly candles, per the spec. Passing a different `lookback` lets the
 * REST controller compute alt windows in the future without touching this file.
 */
@Injectable()
export class PriceChangeCalculator {
  calculate(
    closes: number[],
    lookback: number,
    timestamp: number,
  ): PriceChangeValue | null {
    if (!Number.isInteger(lookback) || lookback <= 0) return null;
    if (closes.length < lookback + 1) return null;

    const last = closes[closes.length - 1];
    const ref = closes[closes.length - 1 - lookback];
    if (!Number.isFinite(last) || !Number.isFinite(ref) || ref === 0) return null;

    const absolute = last - ref;
    const percent = (absolute / ref) * 100;

    return { value: percent, absolute, percent, referenceClose: ref, timestamp };
  }
}
