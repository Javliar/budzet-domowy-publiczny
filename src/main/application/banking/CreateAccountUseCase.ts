import { Account } from '@main/domain/banking/Account';
import { AccountRepository } from '@main/domain/ports/repositories';
import { ok, Result } from '@main/domain/shared/Result';
import type { AccountDto, CreateAccountInput } from '@shared/types/dto';
import { accountToDto } from './presenters';

export class CreateAccountUseCase {
  constructor(
    private readonly accounts: AccountRepository,
    private readonly generateId: () => string
  ) {}

  async execute(input: CreateAccountInput): Promise<Result<AccountDto>> {
    const created = Account.create({
      id: this.generateId(),
      name: input.name,
      institution: input.institution,
      type: input.type,
      currency: input.currency
    });
    if (!created.ok) return created;
    await this.accounts.save(created.value);
    return ok(accountToDto(created.value));
  }
}
