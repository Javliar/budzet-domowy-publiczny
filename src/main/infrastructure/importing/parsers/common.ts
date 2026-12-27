import type { ImportColumnMappingDto, TransactionTypeDto } from '@shared/types/dto';
import type { BankStatementParser, ParsedImportRow, RawTable } from '@main/application/importing/types';

export interface ParserConfig {
  institution: BankStatementParser['institution'];
  name: string;
  aliases: Partial<Record<keyof ImportColumnMappingDto, string[]>>;
}

const SKIPPED_STATES: Record<string, string> = {
  pending: 'transakcja jeszcze nierozliczona — zaimportuj plik ponownie później',
  reverted: 'transakcja cofnięta',
  declined: 'transakcja odrzucona',
  failed: 'transakcja nieudana',
  oczekujaca: 'transakcja jeszcze nierozliczona — zaimportuj plik ponownie później',
  cofnieta: 'transakcja cofnięta',
  odrzucona: 'transakcja odrzucona'
};

/**
 * Układ Revoluta: kolumny stanu i opłaty obok siebie (State + Fee, po polsku Stan + Opłata). Rozpoznawany po nagłówkach,
 * niezależnie od wybranego w aplikacji banku — interfejs zawsze podaje bank konta, często domyślny PKO.
 */
export function revolutColumns(columns: string[]): { state: string; fee: string } | null {
  const exact = (names: string[]) => columns.find((column) => names.includes(normalizeHeader(column))) ?? null;
  const state = exact(['state', 'stan']);
  const fee = exact(['fee', 'oplata']);
  return state && fee ? { state, fee } : null;
}

export class GenericBankParser implements BankStatementParser {
  readonly institution: BankStatementParser['institution'];
  readonly name: string;

  constructor(private readonly config: ParserConfig) {
    this.institution = config.institution;
    this.name = config.name;
  }

  detect(table: RawTable): number {
    const mapping = this.inferMapping(table.columns);
    if (!mapping) return 0;
    let score = 0;
    if (mapping.operationDate) score += 30;
    if (mapping.bookingDate) score += 15;
    if (mapping.description) score += 30;
    if (mapping.counterpartyName) score += 15;
    if (mapping.operationType) score += 15;
    if (mapping.amount) score += 35;
    if (mapping.currency) score += 10;
    // Układ Revoluta rozstrzyga remis z ogólnymi parserami (gdy bank nie jest wybrany).
    if (this.institution === 'REVOLUT' && revolutColumns(table.columns)) score += 20;
    return score;
  }

  inferMapping(columns: string[]): ImportColumnMappingDto | null {
    const find = (key: keyof ImportColumnMappingDto) => findColumn(columns, this.config.aliases[key] ?? []);
    const mapping: ImportColumnMappingDto = {
      operationDate: find('operationDate') ?? '',
      bookingDate: find('bookingDate'),
      description: find('description') ?? '',
      counterpartyName: find('counterpartyName'),
      transactionTitle: find('transactionTitle'),
      operationType: find('operationType'),
      amount: find('amount'),
      debit: find('debit'),
      credit: find('credit'),
      currency: find('currency'),
      type: find('type'),
      category: find('category')
    };
    // Kolumna waluty nigdy nie jest kolumną kwoty (np. „Waluta” pasowała do aliasu „kwota transakcji waluta rachunku”).
    for (const key of ['amount', 'debit', 'credit'] as const) if (mapping[key] && mapping[key] === mapping.currency) mapping[key] = null;
    if (!mapping.operationDate || !mapping.description || (!mapping.amount && !mapping.debit && !mapping.credit)) {
      return null;
    }
    return mapping;
  }

  parse(table: RawTable, mapping?: ImportColumnMappingDto | null): ParsedImportRow[] {
    const found = mapping ?? this.inferMapping(table.columns);
    if (!found) return [];
    const revolut = revolutColumns(table.columns);
    // Revolut: kolumna „Type” (TRANSFER, CARD_PAYMENT…) nie mówi, czy to przychód, wydatek czy przelew własny — typ ze znaku kwoty.
    const m = revolut && found.type ? { ...found, type: null } : found;
    return table.rows.flatMap((row, index) => {
      const parsed = normalizeParsedImportRow(row, parseRow(row, index + 2, m));
      const skipped = revolut ? SKIPPED_STATES[normalizeHeader(readOptional(row, revolut.state))] : undefined;
      if (skipped) parsed.errors.push(`Pominięto: ${skipped}`);
      // Opłata jako osobna transakcja: główny wiersz ma tę samą kwotę i ten sam skrót co w starszych importach (bez duplikatów),
      // a saldo się zgadza. Opłata dodatnia = pobrana (wydatek), ujemna = zwrot opłaty.
      const fee = revolut ? parseAmountMinor(row[revolut.fee]) : null;
      if (!fee) return [parsed];
      const feeRow: ParsedImportRow = {
        ...parsed,
        description: `Opłata: ${parsed.description ?? ''}`.trim(),
        rawDescription: `Opłata: ${parsed.rawDescription ?? parsed.description ?? ''}`.trim(),
        amountMinor: -fee,
        type: -fee < 0n ? 'EXPENSE' : 'INCOME',
        categoryName: null,
        errors: [...parsed.errors]
      };
      return [parsed, feeRow];
    });
  }
}

function normalizeParsedImportRow(rawRow: Record<string, string>, parsed: ParsedImportRow): ParsedImportRow {
  const rowText = Object.values(rawRow).filter(Boolean).join(' ');
  const title = extractLabeledValue(rowText, 'Tytuł') || extractLabeledValue(rowText, 'Tytul');
  const counterparty = parsed.counterpartyName || extractPkoLocation(rowText);
  return {
    ...parsed,
    description: title || parsed.description,
    transactionTitle: title || parsed.transactionTitle,
    counterpartyName: counterparty || parsed.counterpartyName
  };
}

function extractLabeledValue(value: string, label: string): string {
  const pattern = new RegExp(`${label}\\s*:\\s*(.+?)(?:\\s+[A-ZŁŚŻŹĆŃÓĘĄ][\\wąćęłńóśźż ]+\\s*:|$)`, 'i');
  const match = value.match(pattern);
  return normalizeWhitespace(match?.[1] ?? '');
}

function extractPkoLocation(value: string): string {
  const address = extractLabeledValue(value, 'Adres');
  const city = extractLabeledValue(value, 'Miasto');
  return normalizeWhitespace([address, city].filter(Boolean).join(', '));
}

export function parseRow(row: Record<string, string>, rowNumber: number, mapping: ImportColumnMappingDto): ParsedImportRow {
  const errors: string[] = [];
  const mappedDescription = normalizeWhitespace(readOptional(row, mapping.description));
  const operationDate = parseDate(readOptional(row, mapping.operationDate));
  const bookingDate = parseDate(readOptional(row, mapping.bookingDate)) ?? operationDate;
  const counterpartyName = normalizeWhitespace(readOptional(row, mapping.counterpartyName));
  const transactionTitle = normalizeWhitespace(readOptional(row, mapping.transactionTitle));
  const operationType = normalizeWhitespace(readOptional(row, mapping.operationType));
  const description = mappedDescription || [counterpartyName, transactionTitle, operationType].filter(Boolean).join(' - ');
  const rawDescription = mappedDescription || description;
  const currency = (readOptional(row, mapping.currency) || 'PLN').toUpperCase().slice(0, 3);
  const amountMinor = resolveAmountMinor(row, mapping);
  const type = resolveType(amountMinor, readOptional(row, mapping.type));
  const categoryName = normalizeWhitespace(readOptional(row, mapping.category));

  if (!operationDate) errors.push('Brak albo nieprawidłowa data operacji');
  if (!bookingDate) errors.push('Brak albo nieprawidłowa data księgowania');
  if (!description) errors.push('Brak opisu transakcji');
  if (amountMinor === null) errors.push('Brak albo nieprawidłowa kwota');
  if (!/^[A-Z]{3}$/.test(currency)) errors.push(`Nieprawidłowa waluta: ${currency}`);

  return {
    rowNumber,
    operationDate,
    bookingDate,
    description: description || null,
    rawDescription: rawDescription || null,
    counterpartyName: counterpartyName || null,
    transactionTitle: transactionTitle || null,
    operationType: operationType || null,
    amountMinor,
    currency,
    type,
    categoryName: categoryName || null,
    errors
  };
}

export function findColumn(columns: string[], aliases: string[]): string | null {
  const normalizedAliases = aliases.map(normalizeHeader);
  for (const column of columns) {
    const normalizedColumn = normalizeHeader(column);
    if (normalizedAliases.includes(normalizedColumn)) return column;
  }
  // Dopasowanie częściowe tylko po całych słowach: „Kwota w PLN” pasuje do „kwota”, ale „Waluta” nie pasuje
  // do „kwota transakcji waluta rachunku”, a „Informacje” nie pasują do „ma”.
  for (const column of columns) {
    const normalizedColumn = ` ${normalizeHeader(column)} `;
    if (normalizedColumn.trim() && normalizedAliases.some((alias) => alias && normalizedColumn.includes(` ${alias} `))) return column;
  }
  return null;
}

export function normalizeHeader(value: string): string {
  return value
    .toLowerCase()
    .replace(/ł/g, 'l') // „ł” nie rozkłada się w NFD — bez tego „Tytuł” dawał „tytu”
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function readOptional(row: Record<string, string>, column?: string | null): string {
  return column ? String(row[column] ?? '') : '';
}

function normalizeWhitespace(value?: string | null): string {
  return String(value ?? '').replace(/\s*\?{2,}\s*/g, ' ').replace(/\s+/g, ' ').trim();
}

/**
 * Kwota w groszach: z kolumny kwoty, a gdy jej brak — z kolumn obciążeń/uznań (obciążenie zawsze ujemne, uznanie dodatnie,
 * niezależnie od znaku w pliku). Wcześniej grosze były zamieniane na tekst i parsowane drugi raz jak złote (×100).
 */
function resolveAmountMinor(row: Record<string, string>, mapping: ImportColumnMappingDto): bigint | null {
  const direct = readOptional(row, mapping.amount);
  if (direct.trim()) return parseAmountMinor(direct);
  const abs = (value: bigint) => (value < 0n ? -value : value);
  const credit = mapping.credit ? parseAmountMinor(row[mapping.credit]) : null;
  const debit = mapping.debit ? parseAmountMinor(row[mapping.debit]) : null;
  if (credit !== null && credit !== 0n) return abs(credit);
  if (debit !== null && debit !== 0n) return -abs(debit);
  return credit ?? debit;
}

export function parseAmountMinor(value?: string | null): bigint | null {
  if (!value) return null;
  let raw = String(value)
    .replace(/\u00a0/g, ' ')
    .replace(/PLN|EUR|USD|GBP|CHF|CZK|NOK|SEK|DKK/gi, '')
    .replace(/\s+/g, '')
    .trim();
  if (!raw) return null;
  const negative = raw.startsWith('-') || /^\(.*\)$/.test(raw);
  raw = raw.replace(/[()+]/g, '').replace(/^-/, '');
  const lastComma = raw.lastIndexOf(',');
  const lastDot = raw.lastIndexOf('.');
  const decimalIndex = Math.max(lastComma, lastDot);
  let major = raw;
  let minor = '';
  if (decimalIndex >= 0) {
    major = raw.slice(0, decimalIndex);
    minor = raw.slice(decimalIndex + 1);
  }
  major = major.replace(/[,.]/g, '') || '0';
  minor = (minor + '00').slice(0, 2);
  if (!/^\d+$/.test(major) || !/^\d{2}$/.test(minor)) return null;
  const result = BigInt(major) * 100n + BigInt(minor);
  return negative ? -result : result;
}

export function parseDate(value?: string | null): Date | null {
  const raw = normalizeWhitespace(value);
  if (!raw) return null;
  const iso = raw.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (iso) return makeDate(Number(iso[1]), Number(iso[2]), Number(iso[3]));
  const pl = raw.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/);
  if (pl) return makeDate(Number(pl[3]), Number(pl[2]), Number(pl[1]));
  const parsed = new Date(raw);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function makeDate(year: number, month: number, day: number): Date | null {
  const date = new Date(Date.UTC(year, month - 1, day));
  return Number.isNaN(date.getTime()) ? null : date;
}

function resolveType(amount: bigint | null, rawType: string): TransactionTypeDto | null {
  const t = normalizeHeader(rawType);
  if (t.includes('transfer') || t.includes('przelew wlasny')) return 'TRANSFER';
  if (t.includes('korekta') || t.includes('correction')) return 'CORRECTION';
  if (amount === null) return null;
  return amount < 0n ? 'EXPENSE' : 'INCOME';
}
