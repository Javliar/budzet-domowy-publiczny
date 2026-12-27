import { describe, it, expect } from 'vitest';
import { Money } from '../shared/Money';
import { Transaction } from './Transaction';
import { isErr, isOk } from '../shared/Result';

const base = {
  id: 't1',
  accountId: 'acc1',
  operationDate: new Date('2026-06-05T00:00:00Z'),
  bookingDate: new Date('2026-06-05T00:00:00Z'),
  description: 'BIEDRONKA 4521 WARSZAWA'
};

describe('Transaction', () => {
  it.each(['operationDate', 'bookingDate'] as const)('odrzuca nieprawidłowe pole %s prostym komunikatem', (field) => {
    const result = Transaction.create({ ...base, [field]: new Date('nieprawidłowa data'), amount: Money.zero('PLN'), type: 'CORRECTION' });
    expect(isErr(result)).toBe(true);
    if (isErr(result)) {
      expect(result.error.code).toBe('TX_DATE_INVALID');
      expect(result.error.message).toContain('prawidłową datę');
    }
  });
  it('tworzy wydatek z ujemna kwota', () => {
    const r = Transaction.create({ ...base, amount: Money.ofMajor('-128.40', 'PLN'), type: 'EXPENSE' });
    expect(isOk(r)).toBe(true);
  });

  it('odrzuca wydatek z dodatnia kwota', () => {
    const r = Transaction.create({ ...base, amount: Money.ofMajor('128.40', 'PLN'), type: 'EXPENSE' });
    expect(isErr(r)).toBe(true);
    if (isErr(r)) expect(r.error.code).toBe('TX_EXPENSE_SIGN');
  });

  it('odrzuca pusty opis', () => {
    const r = Transaction.create({ ...base, description: '   ', amount: Money.zero('PLN'), type: 'CORRECTION' });
    expect(isErr(r)).toBe(true);
  });

  it('liczy stabilny dedupHash niezalezny od wielkosci liter/bialych znakow', () => {
    const h1 = Transaction.computeDedupHash({
      accountId: 'acc1',
      bookingDate: base.bookingDate,
      amount: Money.ofMajor('-128.40', 'PLN'),
      description: 'Biedronka   4521   Warszawa'
    });
    const h2 = Transaction.computeDedupHash({
      accountId: 'acc1',
      bookingDate: base.bookingDate,
      amount: Money.ofMajor('-128.40', 'PLN'),
      description: 'BIEDRONKA 4521 WARSZAWA'
    });
    expect(h1).toBe(h2);
    expect(h1).toMatch(/^[0-9a-f]{16}$/);
  });

  it('oznacza transfer wewnetrzny', () => {
    const r = Transaction.create({ ...base, amount: Money.ofMajor('-2000.00', 'PLN'), type: 'EXPENSE' });
    if (isOk(r)) {
      r.value.markAsInternalTransfer('acc2', 'grp1');
      expect(r.value.snapshot().isInternalTransfer).toBe(true);
      expect(r.value.snapshot().type).toBe('TRANSFER');
    }
  });
});
