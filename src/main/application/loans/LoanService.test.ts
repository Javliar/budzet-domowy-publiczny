import { describe, expect, it } from 'vitest';
import { LoanService, summarize } from './LoanService';
import type { LoanDto } from '@shared/loans';

const loan: LoanDto = { id: 'a', name: 'Hipoteka', lender: null, kind: 'MORTGAGE', principalMinor: '40000000', currency: 'PLN', startDate: '2024-12-20', firstPaymentDate: '2025-01-15', termMonths: 300, annualRateBps: 750, installmentType: 'ANNUITY', paymentAccountId: null, liabilityId: null, note: null, events: [] };

describe('podsumowanie kredytu', () => {
  it('bez nadpłat nie pokazuje oszczędności', () => {
    const s = summarize(loan, '2026-12-03');
    expect(s.status.paidInstallments).toBe(23);
    expect(s.status.next!.date).toBe('2026-12-15');
    expect(s.interestSavedMinor).toBe(0);
    expect(s.monthsSaved).toBe(0);
  });
  it('zapisane nadpłaty z bazy (kwoty jako tekst) skracają kredyt', () => {
    const s = summarize({ ...loan, events: [{ id: 'e', type: 'OVERPAYMENT', date: '2025-06-01', amountMinor: '1000000', annualRateBps: null, mode: 'REDUCE_TERM', repeatMonthly: true, untilDate: null, feeBps: null, note: null }] }, '2026-12-03');
    expect(s.monthsSaved).toBeGreaterThan(100);
    expect(s.interestSavedMinor).toBeGreaterThan(10_000_000);
    expect(s.totals.overpaidMinor).toBeGreaterThan(0);
  });
});

describe('zobowiązanie powiązane z kredytem', () => {
  it('dostaje walutę i rodzaj kredytu', async () => {
    const updates: Array<Record<string, unknown>> = [];
    const row = { ...loan, principalMinor: 40_000_000n, currency: 'EUR', kind: 'CASH', liabilityId: 'L1', startDate: new Date('2024-12-20T00:00:00Z'), firstPaymentDate: new Date('2025-01-15T00:00:00Z'), events: [] };
    const prisma = {
      loan: { findMany: async () => [row] },
      liability: {
        findUnique: async () => ({ id: 'L1', name: 'Hipoteka', type: 'MORTGAGE', currency: 'PLN', currentBalanceMinor: 1n, monthlyPaymentMinor: null, dueDate: null, interestRateBps: null, isActive: true }),
        update: async (args: { data: Record<string, unknown> }) => { updates.push(args.data); }
      }
    };
    await new LoanService(prisma as never).list('2026-12-05');
    expect(updates[0]).toMatchObject({ currency: 'EUR', type: 'LOAN', isActive: true });
  });
});
