import { describe, expect, it } from 'vitest';
import { monthsLabel, parseAmountMinor, parseRateBps, yearlySummary } from './loanForm';
import { loanSchedule } from '@shared/loanSchedule';

describe('formularz kredytu', () => {
  it('czyta kwoty i oprocentowanie w polskim zapisie', () => {
    expect(parseAmountMinor('350 000,50')).toBe(35_000_050);
    expect(parseAmountMinor('1200 zł')).toBe(120_000);
    expect(parseAmountMinor('12,3')).toBe(1230);
    expect(parseAmountMinor('abc')).toBeNull();
    expect(parseRateBps('7,25')).toBe(725);
    expect(parseRateBps('6.1 %')).toBe(610);
    expect(parseRateBps('-1')).toBeNull();
  });
  it('opisuje okres po polsku', () => {
    expect(monthsLabel(360)).toBe('30 lat');
    expect(monthsLabel(26)).toBe('2 lata 2 mies.');
    expect(monthsLabel(12)).toBe('1 rok');
    expect(monthsLabel(5)).toBe('5 mies.');
  });
  it('sumy roczne zgadzają się z harmonogramem', () => {
    const s = loanSchedule({ principalMinor: 1_200_000, firstPaymentDate: '2025-07-10', termMonths: 12, annualRateBps: 600, installmentType: 'ANNUITY', events: [] });
    const y = yearlySummary(s.rows);
    expect(y.map((r) => r.year)).toEqual([2025, 2026]);
    expect(y[0]!.rows).toBe(6);
    expect(y[1]!.endBalanceMinor).toBe(0);
    expect(y.reduce((n, r) => n + r.principalMinor, 0)).toBe(1_200_000);
  });
});
