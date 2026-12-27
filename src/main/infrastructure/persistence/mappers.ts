import { Account, AccountProps } from '@main/domain/banking/Account';
import { Category, CategoryProps } from '@main/domain/banking/Category';
import { Transaction, TransactionProps } from '@main/domain/banking/Transaction';
import { AccountType, CategoryKind, TransactionType } from '@main/domain/banking/types';
import { Money } from '@main/domain/shared/Money';
import type { Account as AccountRow, Category as CategoryRow, Transaction as TransactionRow } from './generated';

export function accountToDomain(row: AccountRow): Account {
  const props: AccountProps = {
    id: row.id,
    name: row.name,
    institution: row.institution,
    type: row.type as AccountType,
    currency: row.currency,
    isActive: row.isActive,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    deletedAt: row.deletedAt
  };
  return Account.reconstitute(props);
}

export function categoryToDomain(row: CategoryRow): Category {
  const props: CategoryProps = {
    id: row.id,
    name: row.name,
    kind: row.kind as CategoryKind,
    parentId: row.parentId,
    color: row.color,
    icon: row.icon,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt
  };
  return Category.reconstitute(props);
}

export function transactionToDomain(row: TransactionRow): Transaction {
  const props: TransactionProps = {
    id: row.id,
    accountId: row.accountId,
    operationDate: row.operationDate,
    bookingDate: row.bookingDate,
    description: row.description,
    rawDescription: row.rawDescription,
    counterpartyName: row.counterpartyName,
    transactionTitle: row.transactionTitle,
    operationType: row.operationType,
    amount: Money.ofMinor(row.amountMinor, row.currency),
    amountBase: row.amountBaseMinor !== null ? Money.ofMinor(row.amountBaseMinor, 'PLN') : null,
    type: row.type as TransactionType,
    categoryId: row.categoryId,
    counterAccountId: row.counterAccountId,
    isInternalTransfer: row.isInternalTransfer,
    transferGroupId: row.transferGroupId,
    note: row.note,
    importBatchId: row.importBatchId,
    dedupHash: row.dedupHash,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    deletedAt: row.deletedAt
  };
  return Transaction.reconstitute(props);
}
