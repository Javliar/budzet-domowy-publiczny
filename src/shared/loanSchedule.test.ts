import { describe, expect, it } from 'vitest';
import { addMonths, loanSchedule, loanStatus, overpaymentEffect, type LoanInput } from './loanSchedule';

const base: LoanInput = { principalMinor: 30_000_000, firstPaymentDate: '2025-01-15', termMonths: 360, annualRateBps: 720, installmentType: 'ANNUITY', events: [] };

describe('harmonogram kredytu', () => {
  it('daty rat nie przeskakują końca miesiąca', () => {
    expect(addMonths('2025-01-31', 1)).toBe('2025-02-28');
    expect(addMonths('2024-01-31', 1)).toBe('2024-02-29');
    expect(addMonths('2025-11-15', 3)).toBe('2026-02-15');
  });

  it('rata annuitetowa 300 tys. zł, 7,2%, 30 lat ≈ 2036 zł i saldo spada do zera', () => {
    const s = loanSchedule(base);
    expect(s.rows).toHaveLength(360);
    expect(s.rows[0]!.paymentMinor).toBeGreaterThan(203_500);
    expect(s.rows[0]!.paymentMinor).toBeLessThan(203_800);
    expect(s.rows[0]!.interestMinor).toBe(180_000);
    expect(s.rows.at(-1)!.balanceMinor).toBe(0);
    expect(s.rows.reduce((n, r) => n + r.principalMinor, 0)).toBe(30_000_000);
    expect(Math.abs(s.rows.at(-1)!.paymentMinor - s.rows[0]!.paymentMinor)).toBeLessThan(1000); // ostatnia rata domyka zaokrąglenia
  });

  it('raty malejące: stała część kapitałowa, rata maleje', () => {
    const s = loanSchedule({ ...base, installmentType: 'DECREASING', termMonths: 120, principalMinor: 12_000_000 });
    expect(s.rows[0]!.principalMinor).toBe(100_000);
    expect(s.rows[0]!.paymentMinor).toBeGreaterThan(s.rows[50]!.paymentMinor);
    expect(s.rows.at(-1)!.balanceMinor).toBe(0);
    expect(s.rows).toHaveLength(120);
  });

  it('nadpłata ze skróceniem okresu zostawia ratę i skraca kredyt', () => {
    const e = overpaymentEffect({ ...base, events: [{ type: 'OVERPAYMENT', date: '2026-01-10', amountMinor: 5_000_000, mode: 'REDUCE_TERM' }] });
    const row = e.withOverpayments.rows.find((r) => r.overpaymentMinor > 0)!;
    expect(row.date).toBe('2026-01-15');
    expect(e.monthsSaved).toBeGreaterThan(60);
    expect(e.interestSavedMinor).toBeGreaterThan(0);
    const after = e.withOverpayments.rows[row.n]!;
    expect(Math.abs(after.paymentMinor - row.paymentMinor)).toBeLessThan(100);
  });

  it('nadpłata z obniżeniem raty zostawia okres i zmniejsza ratę', () => {
    const e = overpaymentEffect({ ...base, events: [{ type: 'OVERPAYMENT', date: '2026-01-10', amountMinor: 5_000_000, mode: 'REDUCE_INSTALLMENT' }] });
    const row = e.withOverpayments.rows.find((r) => r.overpaymentMinor > 0)!;
    expect(e.monthsSaved).toBe(0);
    expect(e.withOverpayments.rows[row.n]!.paymentMinor).toBeLessThan(row.paymentMinor - 30_000);
    expect(e.interestSavedMinor).toBeGreaterThan(0);
    expect(e.interestSavedMinor).toBeLessThan(overpaymentEffect({ ...base, events: [{ type: 'OVERPAYMENT', date: '2026-01-10', amountMinor: 5_000_000, mode: 'REDUCE_TERM' }] }).interestSavedMinor);
  });

  it('nadpłata comiesięczna działa do daty końca i liczy prowizję', () => {
    const s = loanSchedule({ ...base, events: [{ type: 'OVERPAYMENT', date: '2025-03-01', amountMinor: 50_000, mode: 'REDUCE_TERM', repeatMonthly: true, untilDate: '2025-12-31', feeBps: 100 }] });
    const over = s.rows.filter((r) => r.overpaymentMinor > 0);
    expect(over.map((r) => r.date)).toEqual(['2025-03-15', '2025-04-15', '2025-05-15', '2025-06-15', '2025-07-15', '2025-08-15', '2025-09-15', '2025-10-15', '2025-11-15', '2025-12-15']);
    expect(s.totals.feesMinor).toBe(10 * 500);
    expect(s.totals.overpaidMinor).toBe(500_000);
  });

  it('zmiana oprocentowania przelicza ratę od kolejnej raty', () => {
    const s = loanSchedule({ ...base, events: [{ type: 'RATE_CHANGE', date: '2025-06-01', annualRateBps: 600 }] });
    expect(s.rows[4]!.annualRateBps).toBe(720);
    expect(s.rows[5]!.annualRateBps).toBe(600);
    expect(s.rows[5]!.paymentMinor).toBeLessThan(s.rows[4]!.paymentMinor);
    expect(s.rows.at(-1)!.balanceMinor).toBe(0);
    expect(s.rows).toHaveLength(360);
  });

  it('wakacje kredytowe przesuwają koniec o miesiąc', () => {
    const s = loanSchedule({ ...base, events: [{ type: 'PAYMENT_HOLIDAY', date: '2025-08-15' }] });
    const h = s.rows.find((r) => r.holiday)!;
    expect(h.date).toBe('2025-08-15');
    expect(h.paymentMinor).toBe(0);
    expect(s.totals.months).toBe(360);
    expect(s.rows).toHaveLength(361);
  });

  it('korekta salda z banku nadpisuje wyliczone saldo', () => {
    const s = loanSchedule({ ...base, events: [{ type: 'BALANCE', date: '2025-12-15', balanceMinor: 20_000_000 }] });
    expect(s.rows.find((r) => r.date === '2025-12-15')!.balanceMinor).toBe(20_000_000);
    expect(s.rows.at(-1)!.balanceMinor).toBe(0);
  });

  it('saldo z banku sprzed dnia raty obowiązuje przed tą ratą', () => {
    const s = loanSchedule({ ...base, events: [{ type: 'BALANCE', date: '2025-12-05', balanceMinor: 20_000_000 }] });
    const row = s.rows.find((r) => r.date === '2025-12-15')!;
    expect(row.principalMinor).toBeGreaterThan(0);
    expect(row.interestMinor).toBe(120_000); // 7,2% / 12 od 200 tys. zł
    expect(row.balanceMinor).toBe(20_000_000 - row.principalMinor);
    expect(s.rows.at(-1)!.balanceMinor).toBe(0);
    expect(s.rows).toHaveLength(360);
  });

  it('nadpłata w miesiącu wakacji kredytowych nie znika', () => {
    const s = loanSchedule({ ...base, events: [{ type: 'PAYMENT_HOLIDAY', date: '2025-08-15' }, { type: 'OVERPAYMENT', date: '2025-08-10', amountMinor: 100_000, mode: 'REDUCE_TERM' }] });
    const h = s.rows.find((r) => r.holiday)!;
    expect(h.paymentMinor).toBe(0);
    expect(h.overpaymentMinor).toBe(100_000);
    expect(h.balanceMinor).toBe(s.rows[h.n - 2]!.balanceMinor - 100_000);
    expect(s.totals.overpaidMinor).toBe(100_000);
  });

  it('nadpłata comiesięczna obejmuje wpłatę w dniu końca, choć rata jest później', () => {
    const s = loanSchedule({ ...base, events: [{ type: 'OVERPAYMENT', date: '2025-03-10', amountMinor: 50_000, mode: 'REDUCE_TERM', repeatMonthly: true, untilDate: '2026-01-10' }] });
    const over = s.rows.filter((r) => r.overpaymentMinor > 0).map((r) => r.date);
    expect(over).toHaveLength(11);
    expect(over.at(-1)).toBe('2026-01-15');
  });

  it('saldo z banku po nadpłacie nie zaniża oszczędności', () => {
    const over = { type: 'OVERPAYMENT' as const, date: '2025-06-01', amountMinor: 5_000_000, mode: 'REDUCE_TERM' as const };
    const plain = overpaymentEffect({ ...base, events: [over] });
    const bank = plain.withOverpayments.rows.find((r) => r.date === '2026-01-15')!.balanceMinor;
    const withBank = overpaymentEffect({ ...base, events: [over, { type: 'BALANCE', date: '2026-01-15', balanceMinor: bank }] });
    // Korekta przelicza ratę na nowo, więc zostają drobne różnice zaokrągleń (< 1%).
    expect(Math.abs(withBank.interestSavedMinor - plain.interestSavedMinor)).toBeLessThan(plain.interestSavedMinor / 100);
    expect(withBank.monthsSaved).toBe(plain.monthsSaved);
    // Wcześniej plan „bez nadpłat” też dostawał to saldo: tu ok. 149,5 tys. zł zamiast ok. 222 tys. zł oszczędności.
    const oldBaseline = loanSchedule({ ...base, events: [{ type: 'BALANCE', date: '2026-01-15', balanceMinor: bank }] });
    expect(oldBaseline.totals.interestMinor - withBank.withOverpayments.totals.interestMinor).toBeLessThan(plain.interestSavedMinor * 0.7);
  });

  it('nadpłata całości kończy kredyt', () => {
    const s = loanSchedule({ ...base, events: [{ type: 'OVERPAYMENT', date: '2025-03-01', amountMinor: 99_999_999, mode: 'REDUCE_TERM' }] });
    expect(s.rows).toHaveLength(3);
    expect(s.rows.at(-1)!.balanceMinor).toBe(0);
  });

  it('stan na dzień: spłacone raty, saldo, najbliższa rata', () => {
    const s = loanSchedule(base);
    const st = loanStatus(s, base.principalMinor, '2025-03-20');
    expect(st.paidInstallments).toBe(3);
    expect(st.remainingInstallments).toBe(357);
    expect(st.next!.date).toBe('2025-04-15');
    expect(st.balanceMinor).toBe(s.rows[2]!.balanceMinor);
    expect(st.progressPct).toBeGreaterThan(0);
    expect(loanStatus(s, base.principalMinor, '2024-12-01').balanceMinor).toBe(base.principalMinor);
  });

  it('błędne dane dają ostrzeżenie zamiast pętli', () => {
    expect(loanSchedule({ ...base, principalMinor: 0 }).warnings).toHaveLength(1);
    expect(loanSchedule({ ...base, annualRateBps: 0, termMonths: 12, principalMinor: 1_200_000 }).rows[0]!.paymentMinor).toBe(100_000);
  });
});
