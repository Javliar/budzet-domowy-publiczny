import { Account } from '@main/domain/banking/Account';
import { Transaction } from '@main/domain/banking/Transaction';
import { Money } from '@main/domain/shared/Money';
import type { AccountDto, MoneyDto, TransactionDto } from '@shared/types/dto';

export function moneyToDto(money: Money): MoneyDto {
  return { amountMinor: money.amountMinor.toString(), currency: money.currency };
}

export function transactionToDto(tx: Transaction): TransactionDto {
  const s = tx.snapshot();
  return {
    id: s.id,
    accountId: s.accountId,
    operationDate: s.operationDate.toISOString(),
    bookingDate: s.bookingDate.toISOString(),
    description: s.description,
    rawDescription: s.rawDescription,
    counterpartyName: s.counterpartyName,
    transactionTitle: s.transactionTitle,
    operationType: s.operationType,
    amount: moneyToDto(s.amount),
    amountBase: s.amountBase ? moneyToDto(s.amountBase) : null,
    type: s.type,
    categoryId: s.categoryId,
    counterAccountId: s.counterAccountId,
    isInternalTransfer: s.isInternalTransfer,
    transferGroupId: s.transferGroupId,
    note: s.note,
    createdAt: s.createdAt.toISOString()
  };
}

export function accountToDto(account: Account): AccountDto {
  const s = account.snapshot();
  return {
    id: s.id,
    name: s.name,
    institution: s.institution,
    type: s.type,
    currency: s.currency,
    isActive: s.isActive,
    brokerAccountKind: null,
    defaultImportInstitution: null,
    creditLimit: null,
    visibility: 'BOTH',
    createdAt: s.createdAt.toISOString(),
    updatedAt: s.updatedAt.toISOString()
  };
}
