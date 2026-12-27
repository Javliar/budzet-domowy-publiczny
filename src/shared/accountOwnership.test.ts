import { describe, expect, it } from 'vitest';
import {
  ACCOUNT_OWNER_NONE,
  accountOwnerRelationWhere,
  accountsForOwner,
  accountTypeHasTaxTreatment,
  applyAccountTypeChoice,
  applyTaxTreatmentChoice,
  effectiveOwnerFilter,
  inferredTaxTreatment,
  isTaxTreatmentAllowed,
  taxTreatmentForNewAccount
} from './accountOwnership';

// Dane demonstracyjne: dwie fikcyjne osoby i trzy konta.
const accounts: Array<{ id: string; name: string; ownerId?: string | null }> = [
  { id: 'demo-ror', name: 'Konto demo', ownerId: 'osoba-demo-a' },
  { id: 'demo-ike', name: 'IKE demo', ownerId: 'osoba-demo-b' },
  { id: 'demo-gotowka', name: 'Gotówka demo', ownerId: null }
];

describe('rodzaj podatkowy przy dodawaniu konta', () => {
  it('karta kredytowa nie ma rodzaju podatkowego, pozostałe typy tak', () => {
    expect(accountTypeHasTaxTreatment('CREDIT_CARD')).toBe(false);
    for (const type of ['CHECKING', 'SAVINGS', 'CASH', 'INVESTMENT', 'BOND'] as const) expect(accountTypeHasTaxTreatment(type)).toBe(true);
  });

  it('IKE/IKZE/PPK/OKI tylko na kontach oszczędnościowych, inwestycyjnych i obligacyjnych', () => {
    expect(isTaxTreatmentAllowed('SAVINGS', 'IKE')).toBe(true);
    expect(isTaxTreatmentAllowed('BOND', 'IKZE')).toBe(true);
    expect(isTaxTreatmentAllowed('INVESTMENT', 'OKI')).toBe(true);
    expect(isTaxTreatmentAllowed('CHECKING', 'PPK')).toBe(false);
    expect(isTaxTreatmentAllowed('CASH', 'IKE')).toBe(false);
    expect(isTaxTreatmentAllowed('CHECKING', 'STANDARD')).toBe(true);
  });

  it('wybór IKE na koncie płatniczym zmienia typ na oszczędnościowe', () => {
    expect(applyTaxTreatmentChoice({ type: 'CHECKING' as const, taxTreatment: 'STANDARD' as const }, 'IKE')).toEqual({ type: 'SAVINGS', taxTreatment: 'IKE' });
    expect(applyTaxTreatmentChoice({ type: 'INVESTMENT' as const, taxTreatment: 'STANDARD' as const }, 'IKZE')).toEqual({ type: 'INVESTMENT', taxTreatment: 'IKZE' });
  });

  it('zmiana typu na płatnicze lub kartę cofa IKE do zwykłego rachunku', () => {
    expect(applyAccountTypeChoice({ type: 'SAVINGS' as const, taxTreatment: 'IKE' as const }, 'CHECKING')).toEqual({ type: 'CHECKING', taxTreatment: 'STANDARD' });
    expect(applyAccountTypeChoice({ type: 'SAVINGS' as const, taxTreatment: 'PPK' as const }, 'BOND')).toEqual({ type: 'BOND', taxTreatment: 'PPK' });
  });

  it('do serwera idzie rodzaj tylko dla kont oszczędnościowych, inwestycyjnych i obligacyjnych', () => {
    expect(taxTreatmentForNewAccount('SAVINGS', 'IKE')).toBe('IKE');
    expect(taxTreatmentForNewAccount('BOND', 'PPK')).toBe('PPK');
    expect(taxTreatmentForNewAccount('INVESTMENT', 'STANDARD')).toBe('STANDARD');
    expect(taxTreatmentForNewAccount('SAVINGS', 'STANDARD')).toBeUndefined();
    expect(taxTreatmentForNewAccount('CHECKING', 'STANDARD')).toBeUndefined();
    expect(taxTreatmentForNewAccount('CREDIT_CARD', 'STANDARD')).toBeUndefined();
  });

  it('metadane tworzone dla samego właściciela zachowują IKE/IKZE z rachunku maklerskiego', () => {
    expect(inferredTaxTreatment('IKE')).toBe('IKE');
    expect(inferredTaxTreatment('IKZE')).toBe('IKZE');
    expect(inferredTaxTreatment('STANDARD_PLN')).toBe('UNKNOWN');
    expect(inferredTaxTreatment('STANDARD_USD')).toBe('UNKNOWN');
    expect(inferredTaxTreatment(null)).toBe('UNKNOWN');
  });
});

describe('filtr właściciela kont', () => {
  it('pusty filtr zwraca wszystkie konta', () => {
    expect(accountsForOwner(accounts, '').map((a) => a.id)).toEqual(['demo-ror', 'demo-ike', 'demo-gotowka']);
    expect(accountsForOwner(accounts, null)).toHaveLength(3);
  });

  it('filtr osoby zwraca tylko jej konta', () => {
    expect(accountsForOwner(accounts, 'osoba-demo-b').map((a) => a.id)).toEqual(['demo-ike']);
    expect(accountsForOwner(accounts, 'osoba-nieznana')).toEqual([]);
  });

  it('„bez właściciela” zwraca konta bez przypisanej osoby', () => {
    expect(accountsForOwner([...accounts, { id: 'demo-bez-pola', name: 'Stare konto' }], ACCOUNT_OWNER_NONE).map((a) => a.id)).toEqual(['demo-gotowka', 'demo-bez-pola']);
  });

  it('osoba usunięta w Podatkach przestaje filtrować raporty', () => {
    const owners = [{ id: 'osoba-demo-a' }];
    expect(effectiveOwnerFilter('osoba-demo-a', owners)).toBe('osoba-demo-a');
    expect(effectiveOwnerFilter('osoba-demo-b', owners)).toBe('');
    expect(effectiveOwnerFilter('osoba-demo-b', [])).toBe('');
    expect(effectiveOwnerFilter(ACCOUNT_OWNER_NONE, [])).toBe(ACCOUNT_OWNER_NONE);
    expect(effectiveOwnerFilter('osoba-demo-b', undefined)).toBe('osoba-demo-b');
    expect(effectiveOwnerFilter('', owners)).toBe('');
  });

  it('buduje warunek Prisma dla relacji konta transakcji', () => {
    expect(accountOwnerRelationWhere('')).toBeNull();
    expect(accountOwnerRelationWhere(undefined)).toBeNull();
    expect(accountOwnerRelationWhere('osoba-demo-a')).toEqual({ taxMetadata: { is: { ownerId: 'osoba-demo-a' } } });
    expect(accountOwnerRelationWhere(ACCOUNT_OWNER_NONE)).toEqual({ OR: [{ taxMetadata: { is: null } }, { taxMetadata: { is: { ownerId: null } } }] });
  });
});
