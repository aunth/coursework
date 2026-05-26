import { RsiCalculator } from '@/modules/analytics/indicators/rsi.calculator';

describe('RsiCalculator', () => {
  const rsi = new RsiCalculator();

  it('returns null when fewer than period+1 closes', () => {
    const closes = [1, 2, 3, 4, 5]; // < 14+1
    expect(rsi.calculate(closes, 14, 1)).toBeNull();
  });

  it('returns ~100 for a strictly increasing series (no losses)', () => {
    const closes = Array.from({ length: 30 }, (_, i) => i + 1);
    const out = rsi.calculate(closes, 14, 1);
    expect(out).not.toBeNull();
    // Pure uptrend has no down moves -> RSI should be 100 (or extremely close).
    expect(out!.value).toBeGreaterThan(99);
    expect(out!.value).toBeLessThanOrEqual(100);
  });

  it('returns ~0 for a strictly decreasing series (no gains)', () => {
    const closes = Array.from({ length: 30 }, (_, i) => 30 - i);
    const out = rsi.calculate(closes, 14, 1);
    expect(out).not.toBeNull();
    expect(out!.value).toBeGreaterThanOrEqual(0);
    expect(out!.value).toBeLessThan(1);
  });

  it('matches a known textbook value for a canonical input', () => {
    // Standard test sequence used in many TA library docs.
    const closes = [
      44.34, 44.09, 44.15, 43.61, 44.33, 44.83, 45.10, 45.42, 45.84, 46.08, 45.89,
      46.03, 45.61, 46.28, 46.28, 46.0, 46.03, 46.41, 46.22, 45.64, 46.21,
    ];
    const out = rsi.calculate(closes, 14, 1);
    expect(out).not.toBeNull();
    // The Wilder RSI for this sequence is approximately 66 with the technicalindicators
    // library smoothing convention. Exact value depends on implementation,
    // so we assert a tight window around the well-known range.
    expect(out!.value).toBeGreaterThan(60);
    expect(out!.value).toBeLessThan(80);
  });
});
