/** Typy domenowe kontekstu bankowego (wartosci spojne z enumami Prisma). */
export const ACCOUNT_TYPES = ['CHECKING', 'SAVINGS', 'CASH', 'CREDIT_CARD', 'INVESTMENT', 'BOND'] as const;
export type AccountType = (typeof ACCOUNT_TYPES)[number];

export const TRANSACTION_TYPES = ['INCOME', 'EXPENSE', 'TRANSFER', 'CORRECTION'] as const;
export type TransactionType = (typeof TRANSACTION_TYPES)[number];

export const CATEGORY_KINDS = ['INCOME', 'EXPENSE', 'TRANSFER'] as const;
export type CategoryKind = (typeof CATEGORY_KINDS)[number];

export const RULE_FIELDS = ['DESCRIPTION', 'COUNTERPARTY', 'OPERATION_TYPE', 'AMOUNT'] as const;
export type RuleField = (typeof RULE_FIELDS)[number];

export const MATCH_TYPES = ['CONTAINS', 'STARTS_WITH', 'EQUALS', 'REGEX'] as const;
export type MatchType = (typeof MATCH_TYPES)[number];
