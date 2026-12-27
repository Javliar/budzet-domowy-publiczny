import { describe, expect, it, vi } from 'vitest';
import { canReconcileSavingsPayout, settleSaving } from './savingsPayouts';
import type { SavingsPayoutDto } from '@shared/types/dto';

describe('łączenie wypłat oszczędności z importem bankowym', () => {
  const payout: SavingsPayoutDto = { kind: 'DEPOSIT', productId: 'd', accountId: 'a', amountMinor: '12345', currency: 'PLN', date: '2026-01-01T12:00:00Z', transactionId: 't', name: 'Lokata roczna' };
  const row = { accountId: 'a', amountMinor: 12345n, currency: 'PLN', bookingDate: new Date('2026-01-03T12:00:00Z'), description: 'Zakończenie lokaty', counterpartyName: null, transactionTitle: null };
  it('rozpoznaje zgodny przelew z kilkudniowym przesunięciem księgowania', () => expect(canReconcileSavingsPayout(payout, row)).toBe(true));
  it('nie łączy innej kwoty, waluty ani konta', () => {
    expect(canReconcileSavingsPayout(payout, { ...row, amountMinor: 12346n })).toBe(false);
    expect(canReconcileSavingsPayout(payout, { ...row, currency: 'EUR' })).toBe(false);
    expect(canReconcileSavingsPayout(payout, { ...row, accountId: 'b' })).toBe(false);
  });
  it('nie łączy zwykłego przelewu tylko dlatego, że ma tę samą kwotę', () => expect(canReconcileSavingsPayout(payout, { ...row, description: 'Wynagrodzenie' })).toBe(false));
  it('nie łączy odległych zdarzeń', () => expect(canReconcileSavingsPayout(payout, { ...row, bookingDate: new Date('2026-02-01') })).toBe(false));
});

describe('wypłaty częściowe lokaty', () => {
  const setup = () => {
    let saved: SavingsPayoutDto[] = [];
    const transactions = new Map<string, any>();
    const tx = {
      appSetting: { findUnique: async () => ({ value: JSON.stringify(saved) }), upsert: async ({ create }: any) => { saved = JSON.parse(create.value); } },
      account: { findUnique: async () => ({ id: 'bank', currency: 'PLN', type: 'CHECKING', isActive: true }) },
      transaction: {
        findUnique: async ({ where }: any) => transactions.get(where.id),
        create: vi.fn(async ({ data }: any) => { transactions.set(data.id, data); return data; }),
        update: vi.fn(async ({ where, data }: any) => Object.assign(transactions.get(where.id), data))
      }
    };
    return { prisma: { $transaction: async (run: any) => run(tx) } as any, tx, transactions, history: () => saved };
  };
  const product = { name: 'Lokata', currency: 'PLN', totalValueMinor: '10000' };
  const input = { kind: 'DEPOSIT' as const, productId: 'deposit', accountId: 'bank', amountMinor: '4000', date: '2026-01-01T12:00:00Z', closeProduct: false };
  it('zachowuje kolejne wypłaty i zamyka produkt dopiero po wypłacie reszty', async () => {
    const { prisma, history } = setup();
    expect((await settleSaving(prisma, input, product)).isPartial).toBe(true);
    expect((await settleSaving(prisma, { ...input, amountMinor: '6000' }, product)).isPartial).toBe(false);
    expect(history()).toHaveLength(2);
    await expect(settleSaving(prisma, input, product)).rejects.toThrow('już wypłacone');
  });
  it('nie pozwala wypłacić więcej niż pozostała wartość', async () => {
    const { prisma, tx, history } = setup();
    await settleSaving(prisma, input, product);
    await expect(settleSaving(prisma, { ...input, amountMinor: '7000' }, product)).rejects.toThrow('przekracza');
    expect(history()).toHaveLength(1);
    expect(tx.transaction.create).toHaveBeenCalledTimes(1);
  });
  it('ponowienie tego samego zapisu nie wypłaca środków drugi raz', async () => {
    const { prisma, tx, history } = setup();
    const request = { ...input, requestId: '12345678-1234-4234-8234-123456789abc' };
    const first = await settleSaving(prisma, request, product);
    expect(await settleSaving(prisma, request, product)).toEqual(first);
    expect(tx.transaction.create).toHaveBeenCalledTimes(1);
    expect(history()).toHaveLength(1);
  });
  it('łączy z istniejącym przelewem bez dodawania nowej transakcji i bez ponownego użycia tego przelewu', async () => {
    const { prisma, tx, transactions } = setup();
    transactions.set('imported', { id: 'imported', accountId: 'bank', currency: 'PLN', amountMinor: 4000n });
    await settleSaving(prisma, { ...input, transactionId: 'imported' }, product);
    expect(tx.transaction.create).not.toHaveBeenCalled();
    expect(transactions.get('imported').isInternalTransfer).toBe(true);
    await expect(settleSaving(prisma, { ...input, transactionId: 'imported' }, product)).rejects.toThrow('już przypisany');
  });
});
