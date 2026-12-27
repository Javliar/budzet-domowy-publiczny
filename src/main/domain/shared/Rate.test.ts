import { describe, it, expect } from 'vitest';
import { Rate } from './Rate';

describe('Rate', () => {
  it('konwertuje procenty na punkty bazowe', () => {
    expect(Rate.ofPercent(5.35).bps).toBe(535);
    expect(Rate.ofBps(535).toPercent()).toBe(5.35);
    expect(Rate.ofBps(535).toFraction()).toBeCloseTo(0.0535, 10);
  });

  it('dodaje stopy (np. CPI + marza)', () => {
    const cpi = Rate.ofPercent(3.1);
    const margin = Rate.ofPercent(2.0);
    expect(cpi.add(margin).toPercent()).toBe(5.1);
  });

  it('odrzuca niecalkowite bps', () => {
    expect(() => Rate.ofBps(10.5)).toThrow();
  });
});
