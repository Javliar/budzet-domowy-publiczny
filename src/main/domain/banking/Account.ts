import { CurrencyCode, isValidCurrencyCode } from '../shared/Currency';
import { DomainError, err, ok, Result } from '../shared/Result';
import { AccountType } from './types';

export interface AccountProps {
  id: string;
  name: string;
  institution: string;
  type: AccountType;
  currency: CurrencyCode;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
  deletedAt: Date | null;
}

/**
 * Account — rachunek bankowy / inwestycyjny / obligacyjny.
 * Salda NIE są trzymane w pamięci (skala 500k+ transakcji) — liczy je repozytorium/use-case.
 */
export class Account {
  private constructor(private props: AccountProps) {}

  static create(input: {
    id: string;
    name: string;
    institution: string;
    type: AccountType;
    currency: CurrencyCode;
  }): Result<Account> {
    if (input.name.trim().length === 0) {
      return err(new DomainError('ACCOUNT_NAME_REQUIRED', 'Nazwa rachunku jest wymagana'));
    }
    if (!isValidCurrencyCode(input.currency)) {
      return err(new DomainError('ACCOUNT_CURRENCY_INVALID', `Nieprawidłowa waluta: ${input.currency}`));
    }
    const now = new Date();
    return ok(
      new Account({
        id: input.id,
        name: input.name.trim(),
        institution: input.institution,
        type: input.type,
        currency: input.currency.toUpperCase(),
        isActive: true,
        createdAt: now,
        updatedAt: now,
        deletedAt: null
      })
    );
  }

  /** Odtworzenie z warstwy trwalej (bez walidacji tworzenia). */
  static reconstitute(props: AccountProps): Account {
    return new Account(props);
  }

  rename(name: string): Result<void> {
    if (name.trim().length === 0) {
      return err(new DomainError('ACCOUNT_NAME_REQUIRED', 'Nazwa rachunku jest wymagana'));
    }
    this.props = { ...this.props, name: name.trim(), updatedAt: new Date() };
    return ok(undefined);
  }

  deactivate(): void {
    this.props = { ...this.props, isActive: false, updatedAt: new Date() };
  }

  get id(): string {
    return this.props.id;
  }
  get currency(): CurrencyCode {
    return this.props.currency;
  }
  get type(): AccountType {
    return this.props.type;
  }
  snapshot(): Readonly<AccountProps> {
    return this.props;
  }
}
