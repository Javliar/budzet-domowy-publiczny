import { describe, expect, it } from 'vitest';
import { PIT_2026 } from '../main/application/taxFunding/taxRules';
import { scaleTaxMinor } from '../main/application/taxFunding/pitEngine';
import { PIT_FREE_AMOUNT_MINOR, PIT_SCALE_2026, jointScaleTax, marginalRate, scaleTax } from './pitScale';

describe('skala PIT dla interfejsu', () => {
  it('zgodna z regułami silnika', () => {
    expect(String(PIT_SCALE_2026.thresholdMinor)).toBe(PIT_2026.thresholdMinor);
    expect(String(PIT_SCALE_2026.reductionMinor)).toBe(PIT_2026.reductionMinor);
    expect(Number(PIT_SCALE_2026.lowerRateBps)).toBe(PIT_2026.lowerRateBps);
    expect(Number(PIT_SCALE_2026.upperRateBps)).toBe(PIT_2026.upperRateBps);
    for (const base of [0n, 2500000n, 3000000n, 9999999n, 12000000n, 15000000n, 40000000n]) expect(scaleTax(base)).toBe(scaleTaxMinor(base));
  });
  it('kwota wolna, stawka krańcowa i wariant wspólny', () => {
    expect(PIT_FREE_AMOUNT_MINOR).toBe(3000000n);
    expect(marginalRate(2000000n)).toBe(0);
    expect(marginalRate(5000000n)).toBe(12);
    expect(marginalRate(13000000n)).toBe(32);
    // 160 000 zł pary = 2 × 80 000 → 2 × (9 600 − 3 600) = 12 000 zł
    expect(jointScaleTax(16000000n)).toBe(1200000n);
  });
});
