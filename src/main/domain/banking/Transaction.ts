import { Money } from '../shared/Money';
import { DomainError, err, ok, Result } from '../shared/Result';
import { TransactionType } from './types';

export interface TransactionProps {
  id: string;
  accountId: string;
  operationDate: Date;
  bookingDate: Date;
  description: string;
  rawDescription: string | null;
  counterpartyName: string | null;
  transactionTitle: string | null;
  operationType: string | null;
  amount: Money;
  amountBase: Money | null;
  type: TransactionType;
  categoryId: string | null;
  counterAccountId: string | null;
  isInternalTransfer: boolean;
  transferGroupId: string | null;
  note: string | null;
  importBatchId: string | null;
  dedupHash: string;
  createdAt: Date;
  updatedAt: Date;
  deletedAt: Date | null;
}

/**
 * Transaction — pojedyncza operacja finansowa.
 * Niezmienniki: typ EXPENSE => kwota <= 0; typ INCOME => kwota >= 0; opis niepusty.
 * dedupHash sluzy do wykrywania duplikatow przy imporcie (unikalny w obrebie konta).
 */
export class Transaction {
  private constructor(private props: TransactionProps) {}

  static create(input: {
    id: string;
    accountId: string;
    operationDate: Date;
    bookingDate: Date;
    description: string;
    rawDescription?: string | null;
    counterpartyName?: string | null;
    transactionTitle?: string | null;
    operationType?: string | null;
    amount: Money;
    amountBase?: Money | null;
    type: TransactionType;
    categoryId?: string | null;
    note?: string | null;
    importBatchId?: string | null;
    deduplicationKey?: string | null;
  }): Result<Transaction> {
    if (!(input.operationDate instanceof Date) || !Number.isFinite(input.operationDate.getTime())
      || !(input.bookingDate instanceof Date) || !Number.isFinite(input.bookingDate.getTime())) {
      return err(new DomainError('TX_DATE_INVALID', 'Podaj prawidłową datę transakcji i datę księgowania.'));
    }
    const description = input.description.trim();
    if (description.length === 0) {
      return err(new DomainError('TX_DESCRIPTION_REQUIRED', 'Opis transakcji jest wymagany'));
    }
    if (input.type === 'EXPENSE' && input.amount.isPositive()) {
      return err(new DomainError('TX_EXPENSE_SIGN', 'Wydatek musi mieć kwotę ujemną lub zerową'));
    }
    if (input.type === 'INCOME' && input.amount.isNegative()) {
      return err(new DomainError('TX_INCOME_SIGN', 'Przychód musi mieć kwotę dodatnią lub zerową'));
    }

    const now = new Date();
    const dedupHash = Transaction.computeDedupHash({
      accountId: input.accountId,
      bookingDate: input.bookingDate,
      amount: input.amount,
      description,
      deduplicationKey: input.deduplicationKey ?? null
    });

    return ok(
      new Transaction({
        id: input.id,
        accountId: input.accountId,
        operationDate: input.operationDate,
        bookingDate: input.bookingDate,
        description,
        rawDescription: input.rawDescription ?? null,
        counterpartyName: input.counterpartyName?.trim() || null,
        transactionTitle: input.transactionTitle?.trim() || null,
        operationType: input.operationType?.trim() || null,
        amount: input.amount,
        amountBase: input.amountBase ?? null,
        type: input.type,
        categoryId: input.categoryId ?? null,
        counterAccountId: null,
        isInternalTransfer: false,
        transferGroupId: null,
        note: input.note ?? null,
        importBatchId: input.importBatchId ?? null,
        dedupHash,
        createdAt: now,
        updatedAt: now,
        deletedAt: null
      })
    );
  }

  static reconstitute(props: TransactionProps): Transaction {
    return new Transaction(props);
  }

  categorize(categoryId: string): void {
    this.props = { ...this.props, categoryId, updatedAt: new Date() };
  }

  /** Oznacza obie strony transferu jako wewnetrzny (laczy wspolnym transferGroupId). */
  markAsInternalTransfer(counterAccountId: string, transferGroupId: string): void {
    this.props = {
      ...this.props,
      type: 'TRANSFER',
      isInternalTransfer: true,
      counterAccountId,
      transferGroupId,
      updatedAt: new Date()
    };
  }

  softDelete(): void {
    this.props = { ...this.props, deletedAt: new Date(), updatedAt: new Date() };
  }

  get id(): string {
    return this.props.id;
  }
  get amount(): Money {
    return this.props.amount;
  }
  get dedupHash(): string {
    return this.props.dedupHash;
  }
  snapshot(): Readonly<TransactionProps> {
    return this.props;
  }

  /**
   * Deterministyczny hash deduplikacji (FNV-1a, 64-bit).
   * Bez zaleznosci od node:crypto, dzieki czemu domena pozostaje czysta i latwa do testowania.
   */
  static computeDedupHash(input: {
    accountId: string;
    bookingDate: Date;
    amount: Money;
    description: string;
    deduplicationKey?: string | null;
  }): string {
    const normalizedDesc = input.description.trim().toLowerCase().replace(/\s+/g, ' ');
    const dateKey = input.bookingDate.toISOString().slice(0, 10);
    const extraKey = input.deduplicationKey ? `|${input.deduplicationKey}` : '';
    const raw = `${input.accountId}|${dateKey}|${input.amount.amountMinor.toString()}|${input.amount.currency}|${normalizedDesc}${extraKey}`;
    return Transaction.fnv1a64(raw);
  }

  private static fnv1a64(str: string): string {
    let hash = 0xcbf29ce484222325n;
    const prime = 0x100000001b3n;
    const mask = 0xffffffffffffffffn;
    for (let i = 0; i < str.length; i++) {
      hash ^= BigInt(str.charCodeAt(i));
      hash = (hash * prime) & mask;
    }
    return hash.toString(16).padStart(16, '0');
  }
}
