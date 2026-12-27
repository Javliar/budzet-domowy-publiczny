import { Account } from '../banking/Account';
import { Category } from '../banking/Category';
import { Transaction } from '../banking/Transaction';
import { TransactionType } from '../banking/types';

/** Kryteria listowania transakcji (paginacja kursorowa po (bookingDate, id)). */
export interface TransactionListCriteria {
  accountId?: string;
  from?: Date;
  to?: Date;
  type?: TransactionType;
  categoryId?: string;
  search?: string;
  limit: number;
  cursor?: string | null;
  sortKey?: 'date' | 'account' | 'title' | 'counterparty' | 'operationType' | 'type' | 'category' | 'amount';
  sortDir?: 'asc' | 'desc';
  filters?: Array<{
    field: 'date' | 'account' | 'title' | 'counterparty' | 'operationType' | 'type' | 'category' | 'amount';
    values?: string[];
    search?: string;
    from?: string;
    to?: string;
  }>;
}

export interface TransactionPage {
  items: Transaction[];
  nextCursor: string | null;
  summary: {
    totalCount: number;
    amountByCurrency: Array<{ currency: string; amountMinor: string; count: number }>;
  };
}

export interface TransactionExportPage {
  items: Transaction[];
  truncated: boolean;
}

export interface AccountRepository {
  findById(id: string): Promise<Account | null>;
  findAll(): Promise<Account[]>;
  save(account: Account): Promise<void>;
}

export interface CategoryRepository {
  findById(id: string): Promise<Category | null>;
  findAll(): Promise<Category[]>;
  save(category: Category): Promise<void>;
}

export interface TransactionRepository {
  findById(id: string): Promise<Transaction | null>;
  list(criteria: TransactionListCriteria): Promise<TransactionPage>;
  /** Zwraca rekordy do eksportu bez kosztownego liczenia podsumowania dla każdej strony. */
  listForExport(criteria: TransactionListCriteria, maxRows: number): Promise<TransactionExportPage>;
  /** Zwraca true, jesli transakcja o tym dedupHash juz istnieje w danym koncie. */
  existsByDedupHash(accountId: string, dedupHash: string): Promise<boolean>;
  save(transaction: Transaction): Promise<void>;
  saveMany(transactions: Transaction[]): Promise<void>;
}
