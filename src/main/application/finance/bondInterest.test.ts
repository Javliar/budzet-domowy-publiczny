import { describe, expect, it } from 'vitest';
import { addBondMonths, bondPeriodIndexAt, buildBondPeriods, payoutBondValuation } from './bondInterest';
import { needsBondRates } from './FinanceService';

const day = (iso: string): Date => new Date(`${iso}T12:00:00`);

describe('okresy obligacji', () => {
  it('kończy okres ostatniego dnia krótszego miesiąca', () => {
    expect(addBondMonths(day('2026-01-31'), 1).toDateString()).toBe(day('2026-02-28').toDateString());
  });
  it('uzupełnia nieogłoszone stawki ostatnią znaną i oznacza je jako prognozę', () => {
    const periods = buildBondPeriods('EDO', day('2024-02-10'), [680, 620, 390]);
    expect(periods).toHaveLength(10);
    expect(periods[2]).toMatchObject({ rateBps: 390, isProjected: false });
    expect(periods[9]).toMatchObject({ rateBps: 390, isProjected: true });
  });
  it('zmienia okres w dniu wypłaty i zatrzymuje się na ostatnim', () => {
    expect(bondPeriodIndexAt('ROR', day('2026-01-10'), day('2026-02-09'))).toBe(0);
    expect(bondPeriodIndexAt('ROR', day('2026-01-10'), day('2026-02-10'))).toBe(1);
    expect(bondPeriodIndexAt('ROR', day('2026-01-10'), day('2030-01-10'))).toBe(11);
  });
});

describe('payoutBondValuation', () => {
  it('COI po roku liczy tylko odsetki bieżącego okresu, a poprzednie podaje osobno', () => {
    const result = payoutBondValuation('COI', 100_000n, day('2025-01-01'), day('2026-07-02'), [600, 400]);
    expect(result).toEqual({ currentValue: 100_000n + 4_000n * 182n / 365n, projectedRedemptionValue: 104_000n, currentRateBps: 400, paidInterest: 6_000n });
  });
  it('ROR nalicza jedną dwunastą stawki miesięcznie, bez doliczania marży', () => {
    expect(payoutBondValuation('ROR', 120_000n, day('2026-01-01'), day('2026-03-01'), [500, 475, 450])).toMatchObject({ currentValue: 120_000n, paidInterest: 500n + 475n, currentRateBps: 450 });
  });
  it('OTS po terminie ma pełne odsetki za 3 miesiące', () => {
    expect(payoutBondValuation('OTS', 100_000n, day('2026-01-01'), day('2027-01-01'), [300])).toMatchObject({ currentValue: 100_750n, paidInterest: 0n });
  });
});

describe('needsBondRates', () => {
  const now = day('2026-12-22');
  const row = (type: string, purchase: string, rates: number[], extra: Record<string, unknown> = {}): Record<string, unknown> => ({
    type, seriesCode: `${type}0136`, purchaseDate: day(purchase), firstPeriodRateBps: rates[0], marginBps: 150, isRedeemed: false, periods: buildBondPeriods(type, day(purchase), rates), ...extra
  });
  it('nie odświeża, gdy bieżący okres ma ogłoszoną stawkę', () => {
    expect(needsBondRates(row('EDO', '2025-02-10', [680, 620]), now)).toBe(false);
    expect(needsBondRates(row('EDO', '2024-02-10', [680, 620, 390]), now)).toBe(false);
  });
  it('odświeża, gdy bieżąca stawka jest tylko prognozą', () => {
    expect(needsBondRates(row('EDO', '2024-02-10', [680, 620]), now)).toBe(true);
  });
  it('odświeża stawki zgadywane przez dawne wersje i okresy roczne obligacji miesięcznych', () => {
    expect(needsBondRates(row('COI', '2025-02-10', [600, 750]), now)).toBe(true);
    const yearly = [{ periodIndex: 0, startDate: day('2026-12-01'), endDate: day('2027-12-01'), rateBps: 500, isProjected: false }];
    expect(needsBondRates(row('ROR', '2026-12-01', [500], { periods: yearly }), now)).toBe(true);
  });
  it('nie rusza TOS ani wykupionych', () => {
    expect(needsBondRates(row('TOS', '2025-02-10', []), now)).toBe(false);
    expect(needsBondRates(row('EDO', '2024-02-10', [680], { isRedeemed: true }), now)).toBe(false);
  });
});
