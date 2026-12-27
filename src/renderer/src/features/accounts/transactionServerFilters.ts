// Zamiana filtrów kolumn tabeli transakcji (nazwy kont/kategorii, etykiety typów) na filtry serwera (identyfikatory).
import type { AccountDto, CategoryDto } from '@shared/contracts';
import type { TransactionFilterKey } from '../tables/columns';
import { parseColumnFilter, type ColumnFilterState } from '../../ui/tableTools';
import { TRANSACTION_TYPE_LABELS, type TransactionServerFilter } from '../../ui/domainLabels';

export function buildTransactionServerFilters(filters: Record<TransactionFilterKey, string>, accounts: AccountDto[], categories: CategoryDto[]): TransactionServerFilter[] {
  const accountIdByName = new Map(accounts.map((account) => [account.name, account.id]));
  const categoryIdByName = new Map(categories.map((category) => [category.name, category.id]));
  const typeByLabel = new Map(Object.entries(TRANSACTION_TYPE_LABELS).map(([value, label]) => [label, value]));
  const output: TransactionServerFilter[] = [];
  for (const [field, encoded] of Object.entries(filters)) {
    const parsed = parseColumnFilter(encoded);
    if (parsed.values.length === 0 && !parsed.search && !parsed.from && !parsed.to) continue;
    if (field === 'date') {
      output.push({ field: 'date', from: parsed.from, to: parsed.to });
      continue;
    }
    if (field === 'account') {
      const values = resolveNamedFilterValues(parsed, accountIdByName, accounts.map((account) => account.name));
      if (values.length > 0) output.push({ field: 'account', values });
      continue;
    }
    if (field === 'category') {
      const values = resolveNamedFilterValues(parsed, categoryIdByName, categories.map((category) => category.name), 'Brak', '__NULL__');
      if (values.length > 0) output.push({ field: 'category', values });
      continue;
    }
    if (field === 'type') {
      const values = parsed.values.map((value) => typeByLabel.get(value)).filter((value): value is string => Boolean(value));
      const searched = parsed.search ? Array.from(typeByLabel.entries()).filter(([label]) => label.toLowerCase().includes(parsed.search.toLowerCase())).map(([, value]) => value) : [];
      const merged = Array.from(new Set([...values, ...searched]));
      if (merged.length > 0) output.push({ field: 'type', values: merged });
      continue;
    }
    output.push({ field: field as TransactionFilterKey, values: parsed.values, search: parsed.search, from: parsed.from, to: parsed.to });
  }
  return output;
}

function resolveNamedFilterValues(filter: ColumnFilterState, nameToId: Map<string, string>, allNames: string[], emptyLabel?: string, emptyValue?: string): string[] {
  const exact = filter.values.flatMap((value) => {
    if (emptyLabel && value === emptyLabel && emptyValue) return [emptyValue];
    const id = nameToId.get(value);
    return id ? [id] : [];
  });
  const searched = filter.search
    ? allNames.filter((name) => name.toLowerCase().includes(filter.search.toLowerCase())).map((name) => nameToId.get(name)).filter((value): value is string => Boolean(value))
    : [];
  return Array.from(new Set([...exact, ...searched]));
}


/**
 * Lista wartości w filtrze kolumny tabeli transakcji. Tabela wczytuje tylko jedną stronę wierszy (często już
 * przefiltrowaną), więc konta, kategorie i typy bierzemy z pełnych słowników, a nie z widocznych wierszy — inaczej
 * po wyczyszczeniu filtra lista kategorii pokazywała tylko te z bieżącej strony.
 */
export function transactionFilterOptionsWithDictionaries<K extends string>(fromRows: Record<K, string[]>, accounts: Array<{ name: string }>, categories: Array<{ name: string }>): Record<K, string[]> {
  const merge = (current: string[] | undefined, extra: string[]) => Array.from(new Set([...(current ?? []), ...extra].filter(Boolean))).sort((a, b) => a.localeCompare(b, 'pl', { numeric: true }));
  const out = { ...fromRows } as Record<string, string[]>;
  out.account = merge(out.account, accounts.map((a) => a.name));
  out.category = merge(out.category, [...categories.map((c) => c.name), 'Brak']);
  out.type = merge(out.type, Object.values(TRANSACTION_TYPE_LABELS));
  return out as Record<K, string[]>;
}
