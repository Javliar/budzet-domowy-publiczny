import { describe, expect, it } from 'vitest';
import { defaultBondMaturityDate } from './bondHelpers';

describe('defaultBondMaturityDate', () => {
  it('OTS trwa 3 miesiące, także od końca miesiąca', () => {
    expect(defaultBondMaturityDate('OTS', '2026-01-15')).toBe('2026-04-15');
    expect(defaultBondMaturityDate('OTS', '2026-11-30')).toBe('2027-02-28');
  });
});
