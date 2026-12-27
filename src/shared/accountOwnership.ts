/**
 * Rodzaj podatkowy i właściciel konta — wspólne reguły dla Ustawień (dodawanie/edycja konta)
 * i raportów (filtr po właścicielu). Właściciel to osoba z gospodarstwa z modułu podatków
 * (TaxPerson); zapis trzyma TaxAccountMetadata.ownerId, więc nie potrzeba nowej kolumny.
 */

export type AccountTaxTreatment = 'STANDARD' | 'IKE' | 'IKZE' | 'PPK' | 'OKI';
export type AccountTypeForTax = 'CHECKING' | 'SAVINGS' | 'CASH' | 'CREDIT_CARD' | 'INVESTMENT' | 'BOND';

/** Wartość filtra „Bez właściciela” (konta bez przypisanej osoby). Pusty filtr = wszyscy. */
export const ACCOUNT_OWNER_NONE = '__NONE__';

/** Typy kont, które mogą być IKE, IKZE, PPK albo OKI. */
export const TAX_WRAPPER_ACCOUNT_TYPES: readonly AccountTypeForTax[] = ['INVESTMENT', 'BOND', 'SAVINGS'];

export const ACCOUNT_TAX_TREATMENTS: readonly AccountTaxTreatment[] = ['STANDARD', 'IKE', 'IKZE', 'PPK', 'OKI'];

/** Czy dla typu konta w ogóle pytamy o rodzaj podatkowy (karta kredytowa — nie). */
export function accountTypeHasTaxTreatment(type: AccountTypeForTax): boolean {
  return type !== 'CREDIT_CARD';
}

/** IKE/IKZE/PPK/OKI tylko na kontach oszczędnościowych, inwestycyjnych i obligacyjnych. */
export function isTaxTreatmentAllowed(type: AccountTypeForTax, treatment: AccountTaxTreatment): boolean {
  if (treatment === 'STANDARD') return true;
  return TAX_WRAPPER_ACCOUNT_TYPES.includes(type);
}

/**
 * Wybór rodzaju podatkowego w formularzu: IKE/IKZE/PPK/OKI na koncie płatniczym lub gotówce
 * zmienia typ na oszczędnościowe (tak samo działa okno edycji konta).
 */
export function applyTaxTreatmentChoice<T extends { type: AccountTypeForTax; taxTreatment: AccountTaxTreatment }>(draft: T, treatment: AccountTaxTreatment): T {
  return { ...draft, taxTreatment: treatment, ...(!isTaxTreatmentAllowed(draft.type, treatment) ? { type: 'SAVINGS' as const } : {}) };
}

/** Zmiana typu konta w formularzu: typ, który nie może być IKE/IKZE/PPK/OKI, wraca do zwykłego rachunku. */
export function applyAccountTypeChoice<T extends { type: AccountTypeForTax; taxTreatment: AccountTaxTreatment }>(draft: T, type: AccountTypeForTax): T {
  return { ...draft, type, ...(!isTaxTreatmentAllowed(type, draft.taxTreatment) ? { taxTreatment: 'STANDARD' as const } : {}) };
}

/**
 * Rodzaj podatkowy wysyłany przy tworzeniu konta. Konta płatnicze, gotówka i karty bez wyboru
 * (jak dotąd) — moduł podatków pokaże je jako „do weryfikacji”, dopóki ktoś ich nie oznaczy.
 */
export function taxTreatmentForNewAccount(type: AccountTypeForTax, treatment: AccountTaxTreatment): AccountTaxTreatment | undefined {
  if (type === 'INVESTMENT') return treatment;
  // Oszczędnościowe i obligacyjne jako „zwykły rachunek” zostają do weryfikacji w module podatków (jak dotąd).
  return TAX_WRAPPER_ACCOUNT_TYPES.includes(type) && treatment !== 'STANDARD' ? treatment : undefined;
}

/**
 * Filtr właściciela, który naprawdę idzie do zapytania: osoba usunięta w Podatkach przestaje filtrować
 * (inaczej raport i Pulpit pokazywałyby zera). Dopóki lista się ładuje, filtr zostaje bez zmian.
 */
export function effectiveOwnerFilter(ownerFilter: string, owners: ReadonlyArray<{ id: string }> | undefined): string {
  if (!ownerFilter || ownerFilter === ACCOUNT_OWNER_NONE || owners === undefined) return ownerFilter;
  return owners.some((owner) => owner.id === ownerFilter) ? ownerFilter : '';
}

/** Konta pasujące do filtra właściciela ('' = wszystkie, ACCOUNT_OWNER_NONE = bez właściciela). */
export function accountsForOwner<T extends { ownerId?: string | null }>(accounts: readonly T[], ownerFilter: string | null | undefined): T[] {
  if (!ownerFilter) return [...accounts];
  if (ownerFilter === ACCOUNT_OWNER_NONE) return accounts.filter((account) => !account.ownerId);
  return accounts.filter((account) => account.ownerId === ownerFilter);
}

/** Warunek Prisma na relację `account` transakcji dla filtra właściciela; null = bez filtra. */
export function accountOwnerRelationWhere(ownerFilter: string | null | undefined): Record<string, unknown> | null {
  if (!ownerFilter) return null;
  if (ownerFilter === ACCOUNT_OWNER_NONE) return { OR: [{ taxMetadata: { is: null } }, { taxMetadata: { is: { ownerId: null } } }] };
  return { taxMetadata: { is: { ownerId: ownerFilter } } };
}

/**
 * Rodzaj podatkowy zapisywany, gdy metadane powstają tylko z powodu przypisania właściciela —
 * z dotychczasowego oznaczenia rachunku maklerskiego, żeby nie zgubić IKE/IKZE. Zwykły rachunek
 * zostaje „do weryfikacji” (UNKNOWN), tak jak bez metadanych — samo przypisanie osoby go nie zatwierdza.
 */
export function inferredTaxTreatment(brokerAccountKind: string | null | undefined): AccountTaxTreatment | 'UNKNOWN' {
  if (brokerAccountKind === 'IKE' || brokerAccountKind === 'IKZE') return brokerAccountKind;
  return 'UNKNOWN';
}
