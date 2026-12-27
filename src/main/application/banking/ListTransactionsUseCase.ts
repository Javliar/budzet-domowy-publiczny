import { TransactionListCriteria, TransactionRepository } from '@main/domain/ports/repositories';
import { TransactionType } from '@main/domain/banking/types';
import type { ListTransactionsQuery, Paginated, TransactionDto } from '@shared/types/dto';
import { transactionToDto } from './presenters';

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 500;
export const MAX_TRANSACTION_EXPORT_ROWS = 100_000;

type TransactionExportQuery = Omit<ListTransactionsQuery, 'cursor' | 'limit'>;

export class ListTransactionsUseCase {
  constructor(private readonly transactions: TransactionRepository) {}

  async execute(query: ListTransactionsQuery): Promise<Paginated<TransactionDto>> {
    const limit = Math.min(MAX_LIMIT, Math.max(1, query.limit ?? DEFAULT_LIMIT));
    const criteria = this.toCriteria(query, limit);
    const page = await this.transactions.list(criteria);
    return {
      items: page.items.map(transactionToDto),
      nextCursor: page.nextCursor,
      summary: page.summary
    };
  }

  async executeForExport(query: TransactionExportQuery): Promise<{ items: TransactionDto[]; truncated: boolean; maxRows: number }> {
    const page = await this.transactions.listForExport(this.toCriteria(query, MAX_LIMIT), MAX_TRANSACTION_EXPORT_ROWS);
    return {
      items: page.items.map(transactionToDto),
      truncated: page.truncated,
      maxRows: MAX_TRANSACTION_EXPORT_ROWS
    };
  }

  private toCriteria(query: ListTransactionsQuery, limit: number): TransactionListCriteria {
    return {
      accountId: query.accountId,
      cursor: 'cursor' in query ? query.cursor ?? undefined : undefined,
      from: query.from ? new Date(query.from) : undefined,
      to: query.to ? new Date(query.to) : undefined,
      type: query.type as TransactionType | undefined,
      categoryId: query.categoryId,
      search: query.search,
      limit,
      sortKey: query.sortKey,
      sortDir: query.sortDir,
      filters: query.filters
    };
  }
}
