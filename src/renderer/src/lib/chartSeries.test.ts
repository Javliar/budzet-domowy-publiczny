import { describe, expect, it } from 'vitest';
import { monthLabel, quantityToScaled, trimLeadingInactiveMonthlySeries } from './chartSeries';
import { profileOnboardingKey } from './storageKeys';

describe('chartSeries', () => {
  it('monthLabel skraca RRRR-MM do MM\'RR, inne napisy zostawia', () => {
    expect(monthLabel('2026-11')).toBe("11'26");
    expect(monthLabel('2026')).toBe('2026');
  });

  it('quantityToScaled przelicza ilość na liczbę całkowitą z 6 miejscami', () => {
    expect(quantityToScaled('1,5')).toBe(1_500_000n);
    expect(quantityToScaled('-0.000001')).toBe(-1n);
    expect(quantityToScaled('12')).toBe(12_000_000n);
    expect(quantityToScaled('0.1234567')).toBe(123_456n);
  });

  it('trimLeadingInactiveMonthlySeries pomija miesiące przed pierwszą aktywnością', () => {
    const rows = [
      { month: '2026-01', incomeMinor: '0', expenseMinor: '0' },
      { month: '2026-02', incomeMinor: '100', expenseMinor: '0' },
      { month: '2026-03', incomeMinor: '0', expenseMinor: '0' }
    ];
    expect(trimLeadingInactiveMonthlySeries(rows).map((r) => r.month)).toEqual(['2026-02', '2026-03']);
    expect(trimLeadingInactiveMonthlySeries([{ month: '2026-01', incomeMinor: '0' }])).toEqual([]);
  });
});

describe('storageKeys', () => {
  it('klucz profilu bez profilu używa „setup”', () => {
    expect(profileOnboardingKey('k', 'p1')).toBe('k:p1');
    expect(profileOnboardingKey('k', null)).toBe('k:setup');
  });
});
