import { describe, expect, it, vi } from 'vitest';
import { Money } from '@main/domain/shared/Money';
import { Transaction } from '@main/domain/banking/Transaction';
import type { TransactionRepository } from '@main/domain/ports/repositories';
import { ListTransactionsUseCase, MAX_TRANSACTION_EXPORT_ROWS } from './ListTransactionsUseCase';

describe('ListTransactionsUseCase - eksport', () => {
  it('przekazuje kursor kolejnej strony i zachowuje sortowanie', async () => {
    const list = vi.fn().mockResolvedValue({ items: [], nextCursor: 'next-page' });
    const useCase = new ListTransactionsUseCase({ list } as unknown as TransactionRepository);
    const result = await useCase.execute({ cursor: 'last-row-on-previous-page', limit: 25, sortKey: 'date', sortDir: 'desc' });
    expect(list).toHaveBeenCalledWith(expect.objectContaining({ cursor: 'last-row-on-previous-page', limit: 25, sortKey: 'date', sortDir: 'desc' }));
    expect(result.nextCursor).toBe('next-page');
    await useCase.execute({ cursor: null, limit: 25 });
    expect(list).toHaveBeenLastCalledWith(expect.objectContaining({ cursor: undefined }));
  });
  it('przekazuje filtry i sortowanie oraz zwraca dane gotowe do eksportu', async () => {
    const transactionResult = Transaction.create({
      id: 'tx-1',
      accountId: 'account-1',
      operationDate: new Date('2026-07-15T10:00:00.000Z'),
      bookingDate: new Date('2026-07-16T10:00:00.000Z'),
      description: 'Zakup testowy',
      counterpartyName: 'Sklep',
      transactionTitle: 'Płatność kartą',
      operationType: 'PŁATNOŚĆ',
      amount: Money.ofMajor('-12.34', 'PLN'),
      type: 'EXPENSE',
      categoryId: 'category-1'
    });
    if (!transactionResult.ok) throw transactionResult.error;

    const listForExport = vi.fn().mockResolvedValue({ items: [transactionResult.value], truncated: false });
    const repository = { listForExport } as unknown as TransactionRepository;
    const useCase = new ListTransactionsUseCase(repository);

    const result = await useCase.executeForExport({
      accountId: 'account-1',
      sortKey: 'date',
      sortDir: 'desc',
      filters: [{ field: 'category', values: ['category-1'] }]
    });

    expect(listForExport).toHaveBeenCalledOnce();
    expect(listForExport).toHaveBeenCalledWith(expect.objectContaining({
      accountId: 'account-1',
      limit: 500,
      sortKey: 'date',
      sortDir: 'desc',
      filters: [{ field: 'category', values: ['category-1'] }]
    }), MAX_TRANSACTION_EXPORT_ROWS);
    expect(result).toMatchObject({ truncated: false, maxRows: MAX_TRANSACTION_EXPORT_ROWS });
    expect(result.items).toHaveLength(1);
    expect(result.items[0]).toMatchObject({ id: 'tx-1', accountId: 'account-1', categoryId: 'category-1' });
  });
});
