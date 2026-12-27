import { describe, expect, it } from 'vitest';
import type { AccountDto, CategoryDto } from '@shared/contracts';
import { encodeColumnFilter } from '../../ui/tableTools';
import { emptyTransactionFilters } from '../../lib/tableDefaults';
import { buildTransactionServerFilters, transactionFilterOptionsWithDictionaries } from './transactionServerFilters';

const accounts = [{ id: 'a1', name: 'ING' }, { id: 'a2', name: 'mBank' }] as AccountDto[];
const categories = [{ id: 'c1', name: 'Zdrowie' }] as CategoryDto[];
const enc = (values: string[] = [], search = '', from = '', to = '') => encodeColumnFilter({ values, search, from, to });

describe('buildTransactionServerFilters', () => {
  it('puste filtry nie wysyłają niczego', () => {
    expect(buildTransactionServerFilters(emptyTransactionFilters(), accounts, categories)).toEqual([]);
  });

  it('zamienia nazwy kont i kategorii na identyfikatory, „Brak” na __NULL__', () => {
    const filters = { ...emptyTransactionFilters(), account: enc(['mBank']), category: enc(['Zdrowie', 'Brak']) };
    expect(buildTransactionServerFilters(filters, accounts, categories)).toEqual([
      { field: 'account', values: ['a2'] },
      { field: 'category', values: ['c1', '__NULL__'] }
    ]);
  });

  it('wyszukiwanie po fragmencie nazwy konta', () => {
    const filters = { ...emptyTransactionFilters(), account: enc([], 'in') };
    expect(buildTransactionServerFilters(filters, accounts, categories)).toEqual([{ field: 'account', values: ['a1'] }]);
  });

  it('zakres dat przekazuje od/do', () => {
    const filters = { ...emptyTransactionFilters(), date: enc([], '', '2026-01-01', '2026-01-31') };
    expect(buildTransactionServerFilters(filters, accounts, categories)).toEqual([{ field: 'date', from: '2026-01-01', to: '2026-01-31' }]);
  });
});

describe('transactionFilterOptionsWithDictionaries', () => {
  it('po wyczyszczeniu filtra lista kategorii ma wszystkie kategorie, nie tylko te z bieżącej strony', () => {
    const fromRows = { account: ['Konto demo'], category: ['Jedzenie'], type: ['Wydatek'], title: ['Sklep demo'] };
    const out = transactionFilterOptionsWithDictionaries(fromRows, [{ name: 'Konto demo' }, { name: 'Oszczędności demo' }], [{ name: 'Jedzenie' }, { name: 'Transport' }, { name: 'Ćwiczenia' }]);
    expect(out.category).toEqual(['Brak', 'Ćwiczenia', 'Jedzenie', 'Transport']);
    expect(out.account).toEqual(['Konto demo', 'Oszczędności demo']);
    expect(out.type).toContain('Wydatek');
    expect(out.type.length).toBeGreaterThan(1);
    expect(out.title).toEqual(['Sklep demo']);
  });
});
