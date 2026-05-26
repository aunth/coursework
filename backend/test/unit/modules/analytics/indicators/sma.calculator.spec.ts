import { SmaCalculator } from '@/modules/analytics/indicators/sma.calculator';

describe('SmaCalculator', () => {
  const sma = new SmaCalculator();

  it('returns null when fewer than `period` closes', () => {
    expect(sma.calculate([1, 2, 3], 5, 1)).toBeNull();
  });

  it('returns null for invalid period', () => {
    expect(sma.calculate([1, 2, 3, 4, 5], 0, 1)).toBeNull();
    expect(sma.calculate([1, 2, 3, 4, 5], -1, 1)).toBeNull();
  });

  it('computes textbook SMA(5) for [1..10] => last value 8', () => {
    // SMA over the last 5 of 1..10: (6+7+8+9+10)/5 = 8
    const out = sma.calculate([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 5, 1700000000);
    expect(out).not.toBeNull();
    expect(out!.value).toBeCloseTo(8, 10);
    expect(out!.timestamp).toBe(1700000000);
  });

  it('produces correct value at exact period boundary', () => {
    // SMA(3) over [10, 20, 30] -> 20
    const out = sma.calculate([10, 20, 30], 3, 1);
    expect(out!.value).toBeCloseTo(20, 10);
  });
});
