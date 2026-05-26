import { PriceChangeCalculator } from '@/modules/analytics/indicators/price-change.calculator';

describe('PriceChangeCalculator', () => {
  const pc = new PriceChangeCalculator();

  it('returns null when window is too short', () => {
    expect(pc.calculate([1, 2, 3], 24, 1)).toBeNull();
  });

  it('computes percent and absolute correctly for +10%', () => {
    const closes = Array.from({ length: 25 }, (_, i) => 100 + i);
    // last = 124, ref (24 ago) = 100 -> +24 / 100 -> +24 %
    const out = pc.calculate(closes, 24, 999);
    expect(out).not.toBeNull();
    expect(out!.absolute).toBeCloseTo(24, 10);
    expect(out!.percent).toBeCloseTo(24, 10);
    expect(out!.referenceClose).toBe(100);
    expect(out!.timestamp).toBe(999);
  });

  it('handles negative changes', () => {
    const closes = [100, ...Array.from({ length: 24 }, (_, i) => 100 - i - 1)];
    const out = pc.calculate(closes, 24, 1);
    expect(out!.absolute).toBeLessThan(0);
    expect(out!.percent).toBeLessThan(0);
  });

  it('rejects zero reference price', () => {
    const closes = [0, ...Array.from({ length: 24 }, () => 50)];
    expect(pc.calculate(closes, 24, 1)).toBeNull();
  });
});
