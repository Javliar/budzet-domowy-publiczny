import { describe, expect, it } from 'vitest';
import { CreateTransactionUseCase } from './CreateTransactionUseCase';

describe('ręczne dodanie transakcji', () => {
  it('zapisuje kategorię, kontrahenta, tytuł i typ operacji', async () => {
    const saved: any[] = [];
    const accounts = { findById: async (id: string) => (id === 'acc' ? { id } : null) } as any;
    const transactions = { existsByDedupHash: async () => false, save: async (t: any) => { saved.push(t.snapshot()); } } as any;
    const useCase = new CreateTransactionUseCase(accounts, transactions, () => 'tx-1');
    const result = await useCase.execute({ accountId: 'acc', operationDate: '2026-11-20T12:00:00.000Z', bookingDate: '2026-11-20T12:00:00.000Z', description: 'Zakupy', transactionTitle: 'Zakupy', counterpartyName: 'Sklep', operationType: 'Płatność kartą', amountMinor: '-1250', currency: 'PLN', type: 'EXPENSE', categoryId: 'cat-food' });
    expect(result.ok).toBe(true);
    expect(saved[0]).toMatchObject({ categoryId: 'cat-food', counterpartyName: 'Sklep', transactionTitle: 'Zakupy', operationType: 'Płatność kartą' });
  });
  it('pusta kategoria zostaje pusta', async () => {
    const saved: any[] = [];
    const useCase = new CreateTransactionUseCase({ findById: async () => ({ id: 'acc' }) } as any, { existsByDedupHash: async () => false, save: async (t: any) => { saved.push(t.snapshot()); } } as any, () => 'tx-2');
    await useCase.execute({ accountId: 'acc', operationDate: '2026-11-20T12:00:00.000Z', bookingDate: '2026-11-20T12:00:00.000Z', description: 'Wpływ', amountMinor: '5000', currency: 'PLN', type: 'INCOME', categoryId: '' });
    expect(saved[0].categoryId).toBeNull();
  });
});
