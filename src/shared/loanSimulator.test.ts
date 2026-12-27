import { describe, expect, it } from 'vitest';
import { compareOverpaymentVariants, rateStress, requiredMonthlyOverpayment, type OverpaymentPlan } from './loanSimulator';
import type { LoanInput } from './loanSchedule';

// Przykład z kalkulatora nadpłat: 300 000 zł, 7,2%, 25 lat; 500 zł co miesiąc przez 60 rat i 10 000 zł przy 12. racie.
const loan: LoanInput = { principalMinor: 30_000_000, firstPaymentDate: '2027-01-10', termMonths: 300, annualRateBps: 720, installmentType: 'ANNUITY', events: [] };
const plan: OverpaymentPlan = { oneOffMinor: 1_000_000, oneOffDate: '2027-12-10', monthlyMinor: 50_000, monthlyFrom: '2027-01-10', monthlyUntil: '2031-12-10' };
const near = (a: number, b: number, tolerance: number) => expect(Math.abs(a - b)).toBeLessThanOrEqual(tolerance);

describe('symulator kredytu', () => {
  it('oba sposoby nadpłaty obok siebie, zgodnie z kalkulatorem zewnętrznym', () => {
    const r = compareOverpaymentVariants(loan, plan, '2026-12-06')!;
    expect(r.current.paymentAfterMinor).toBe(215_877);
    const [term, installment] = r.variants;
    expect(term!.months).toBe(224); // 18 lat 8 mies.
    near(term!.interestMinor, 22_348_482, 22_348_482 * 0.005);
    expect(installment!.months).toBe(300);
    near(installment!.interestMinor, 30_597_655, 30_597_655 * 0.005);
    expect(term!.savedGrossMinor).toBeGreaterThan(installment!.savedGrossMinor);
    expect(installment!.paymentAfterMinor).toBeLessThan(215_877);
  });

  it('opłata stała i procentowa pomniejszają oszczędność netto', () => {
    const r = compareOverpaymentVariants(loan, { ...plan, monthlyMinor: 0, feeBps: 100, feeFixedMinor: 5_000 }, '2026-12-06')!;
    const term = r.variants[0]!;
    expect(term.extraFeesMinor).toBe(10_000 + 5_000);
    expect(term.savedNetMinor).toBe(term.savedGrossMinor - 15_000);
  });

  it('nadpłata potrzebna do spłaty w 15 lat (z jednorazową 10 000 zł)', () => {
    const r = requiredMonthlyOverpayment(loan, { ...plan, monthlyMinor: 0, monthlyUntil: null }, '2041-12')!;
    // Kalkulator zewnętrzny podaje 486,68 zł; my zaokrąglamy w górę do pełnych złotych.
    expect(r.amountMinor % 100).toBe(0);
    expect(r.amountMinor).toBeGreaterThanOrEqual(48_000);
    expect(r.amountMinor).toBeLessThanOrEqual(49_500);
    expect(r.endDate!.slice(0, 7) <= '2041-12').toBe(true);
    const less = requiredMonthlyOverpayment(loan, { ...plan, monthlyMinor: 0 }, '2045-12')!;
    expect(less.amountMinor).toBeLessThan(r.amountMinor);
  });

  it('cel już spełniony daje 0, a termin przed pierwszą ratą jest nieosiągalny', () => {
    expect(requiredMonthlyOverpayment(loan, { ...plan, oneOffMinor: 0 }, '2060-01')!.amountMinor).toBe(0);
    expect(requiredMonthlyOverpayment(loan, { ...plan, oneOffMinor: 0, monthlyFrom: '2027-06-10' }, '2027-03')).toBeNull();
  });

  it('rata przy innym oprocentowaniu, zgodnie z kalkulatorem UOKiK', () => {
    const uokik: LoanInput = { principalMinor: 30_000_000, firstPaymentDate: '2027-01-10', termMonths: 160, annualRateBps: 255, installmentType: 'ANNUITY', events: [] };
    const rows = rateStress(uokik, '2026-12-06')!;
    const payment = (delta: number) => rows.find((r) => r.deltaBps === delta)!.paymentMinor;
    near(payment(0), 221_375, 1);
    near(payment(-200), 194_502, 1);
    near(payment(100), 235_635, 1);
    near(payment(300), 265_768, 1);
    const plus1 = rows.find((r) => r.deltaBps === 100)!;
    expect(plus1.yearlyChangeMinor).toBe(plus1.monthlyChangeMinor * 12);
    expect(plus1.interestChangeMinor).toBeGreaterThan(0);
  });

  it('oprocentowanie nie spada poniżej zera', () => {
    const rows = rateStress({ ...loan, annualRateBps: 150 }, '2026-12-06')!;
    expect(rows.map((r) => r.rateBps)).toEqual([0, 50, 150, 250, 350, 450]);
  });
});
