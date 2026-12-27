import { Transaction } from '@main/domain/banking/Transaction';
import { AccountRepository, TransactionRepository } from '@main/domain/ports/repositories';
import { Money } from '@main/domain/shared/Money';
import { DomainError, err, ok, Result } from '@main/domain/shared/Result';
import type { CreateTransactionInput, TransactionDto } from '@shared/types/dto';
import { transactionToDto } from './presenters';

export class CreateTransactionUseCase {
  constructor(
    private readonly accounts: AccountRepository,
    private readonly transactions: TransactionRepository,
    private readonly generateId: () => string
  ) {}

  async execute(input: CreateTransactionInput): Promise<Result<TransactionDto>> {
    const account = await this.accounts.findById(input.accountId);
    if (!account) {
      return err(new DomainError('ACCOUNT_NOT_FOUND', `Nie znaleziono rachunku: ${input.accountId}`));
    }

    let amount: Money;
    try {
      amount = Money.ofMinor(input.amountMinor, input.currency);
    } catch (e) {
      return err(new DomainError('AMOUNT_INVALID', (e as Error).message));
    }

    const created = Transaction.create({
      id: this.generateId(),
      accountId: input.accountId,
      operationDate: new Date(input.operationDate),
      bookingDate: new Date(input.bookingDate),
      description: input.description,
      // Ręcznie dodana transakcja zachowuje wszystko, co wpisał użytkownik (wcześniej kategoria i kontrahent przepadały).
      counterpartyName: input.counterpartyName ?? null,
      transactionTitle: input.transactionTitle ?? null,
      operationType: input.operationType ?? null,
      categoryId: input.categoryId || null,
      note: input.note ?? null,
      amount,
      type: input.type,
    });
    if (!created.ok) return created;

    const duplicate = await this.transactions.existsByDedupHash(input.accountId, created.value.dedupHash);
    if (duplicate) {
      return err(new DomainError('TX_DUPLICATE', 'Transakcja wyglada na duplikat (ten sam hash deduplikacji).'));
    }

    await this.transactions.save(created.value);
    return ok(transactionToDto(created.value));
  }
}
