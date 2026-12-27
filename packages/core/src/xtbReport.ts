/**
 * Odczyt raportu XTB. Moduł nie czyta plików i nie zapisuje danych: dostaje tabele
 * (arkusze) i zwraca pełne rekordy w postaci nadającej się do JSON-a. Kwoty rozliczenia są w groszach waluty
 * rachunku (tekst), ceny w walucie instrumentu — podatki liczymy z kwot rozliczenia, nigdy z ceny po „@”.
 */

export interface XtbTable {
  columns: string[];
  rows: Array<Record<string, string>>;
}

export type XtbCashKind =
  | 'STOCK_PURCHASE' | 'STOCK_SELL' | 'DIVIDEND' | 'WITHHOLDING_TAX' | 'DEPOSIT' | 'WITHDRAWAL'
  | 'FREE_FUNDS_INTEREST' | 'FREE_FUNDS_INTEREST_TAX' | 'IKE_DEPOSIT' | 'IKZE_DEPOSIT' | 'OTHER';

export interface XtbCashRecord {
  /** Numer wiersza w arkuszu (nagłówek = 1), do komunikatów. */
  row: number;
  type: XtbCashKind;
  rawType: string;
  ticker: string;
  instrumentName: string;
  category: string;
  /** Czas UTC (ISO). */
  time: string;
  amountMinor: string;
  /** Waluta z kolumny raportu; zwykle jej nie ma i obowiązuje waluta rachunku. */
  currency: string | null;
  comment: string;
  product: string;
}

export interface XtbClosedRecord {
  row: number;
  positionId: string | null;
  ticker: string;
  instrumentName: string;
  category: string;
  rawType: string;
  side: 'BUY' | 'SELL';
  volume: string;
  openPrice: string | null;
  closePrice: string | null;
  openTime: string;
  closeTime: string;
  purchaseValueMinor: string | null;
  saleValueMinor: string | null;
  profitLossMinor: string | null;
  grossProfitMinor: string | null;
  commissionMinor: string | null;
  stopLossMinor: string | null;
  takeProfitMinor: string | null;
  marginMinor: string | null;
  swapMinor: string | null;
  rolloverMinor: string | null;
  openConversionRate: string;
  closeConversionRate: string;
  closeOrigin: string;
  currency: string | null;
  comment: string;
  product: string;
}

export interface XtbParsed<T> { records: T[]; errors: string[] }
export interface XtbRange { from: string; toExclusive: string }

const CASH_SHEETS = ['cash operations', 'operacje gotowkowe'];
const CLOSED_SHEETS = ['closed positions', 'zamkniete pozycje', 'zamkniete zlecenia'];
const OPEN_SHEETS = ['open positions', 'otwarte pozycje'];

const CASH_TYPES: Record<string, XtbCashKind> = {
  'stock purchase': 'STOCK_PURCHASE',
  'stock sell': 'STOCK_SELL',
  'stock sale': 'STOCK_SELL',
  divident: 'DIVIDEND',
  dividend: 'DIVIDEND',
  'withholding tax': 'WITHHOLDING_TAX',
  deposit: 'DEPOSIT',
  withdrawal: 'WITHDRAWAL',
  'free funds interest': 'FREE_FUNDS_INTEREST',
  'free funds interest tax': 'FREE_FUNDS_INTEREST_TAX',
  'ike deposit': 'IKE_DEPOSIT',
  'ikze deposit': 'IKZE_DEPOSIT'
};

// „ł” nie rozkłada się w NFD — bez zamiany „Wpłata”/„Wypłata” traciłyby literę.
const words = (value: string): string => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ł/g, 'l').replace(/Ł/g, 'L')
  .toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const compact = (value: string): string => words(value).replace(/ /g, '');

/** Komórka po nazwie kolumny: najpierw dokładna nazwa, potem nazwa zawierająca alias (dłuższy niż 3 znaki). */
export function xtbCell(row: Record<string, string>, aliases: string[]): string {
  const wanted = aliases.map(compact);
  const keys = Object.keys(row);
  const exact = keys.find((key) => wanted.includes(compact(key)));
  if (exact !== undefined) return row[exact] ?? '';
  const partial = keys.find((key) => wanted.some((alias) => alias.length > 3 && compact(key).includes(alias)));
  return partial === undefined ? '' : row[partial] ?? '';
}

function sheet<T extends XtbTable>(tables: Record<string, T>, aliases: string[]): T | null {
  return Object.entries(tables).find(([name]) => aliases.some((alias) => words(name).includes(alias)))?.[1] ?? null;
}

/** Plik CSV ma jedną tabelę — jej rodzaj rozpoznajemy po kolumnach. */
export function xtbCsvKind(table: XtbTable): 'CASH' | 'CLOSED' | null {
  const columns = table.columns.map(compact);
  const has = (...aliases: string[]) => aliases.some((alias) => columns.some((column) => column.includes(compact(alias))));
  if (has('amount', 'kwota') && has('type', 'typ') && has('time', 'data', 'date')) return 'CASH';
  if (has('close price', 'cena zamkniecia', 'profit loss', 'zysk strata', 'position id', 'id pozycji')) return 'CLOSED';
  return null;
}

export function xtbTables<T extends XtbTable>(tables: Record<string, T>): { cash: T | null; closed: T | null; open: T | null } {
  const csvKind = tables.CSV ? xtbCsvKind(tables.CSV) : null;
  return {
    cash: sheet(tables, CASH_SHEETS) ?? (csvKind === 'CASH' ? tables.CSV! : null),
    closed: sheet(tables, CLOSED_SHEETS) ?? (csvKind === 'CLOSED' ? tables.CSV! : null),
    open: sheet(tables, OPEN_SHEETS)
  };
}

/** Liczba z raportu jako tekst z kropką („1 234,56”, „1,234.56”, „(12.5)”, „-7 PLN”); null = pusto albo nie liczba. */
export function xtbDecimal(value: string): string | null {
  const raw = value.replace(/[\s\u00a0]/g, '').replace(/^(?:[A-Z]{3}|zł|[$€£])|(?:[A-Z]{3}|zł|[$€£])$/gi, '');
  if (!raw) return null;
  const negative = raw.startsWith('-') || /^\(.*\)$/.test(raw);
  const digits = raw.replace(/^\(|\)$/g, '').replace(/^[+-]/, '');
  if (!/^[\d.,]*\d[\d.,]*$/.test(digits)) return null;
  const separators = digits.match(/[.,]/g) ?? [];
  // Ten sam znak kilka razy (1,234,567) to separator tysięcy, a nie przecinek dziesiętny.
  const thousandsOnly = separators.length > 1 && new Set(separators).size === 1;
  const at = thousandsOnly ? -1 : Math.max(digits.lastIndexOf('.'), digits.lastIndexOf(','));
  const whole = (at < 0 ? digits : digits.slice(0, at)).replace(/[.,]/g, '') || '0';
  const fraction = at < 0 ? '' : digits.slice(at + 1);
  return `${negative ? '-' : ''}${whole}${fraction ? `.${fraction}` : ''}`;
}

/** Tekst dziesiętny → grosze; dalsze miejsca obcinamy, tak jak dotąd robił Budżet (od tego zależy rozpoznanie duplikatów). */
export function xtbMinor(decimal: string): bigint {
  const negative = decimal.startsWith('-');
  const [whole = '0', fraction = ''] = decimal.replace(/^-/, '').split('.');
  const minor = BigInt(whole || '0') * 100n + BigInt(`${fraction}00`.slice(0, 2));
  return negative ? -minor : minor;
}

const minorCell = (row: Record<string, string>, aliases: string[]): string | null => {
  const decimal = xtbDecimal(xtbCell(row, aliases));
  return decimal === null ? null : xtbMinor(decimal).toString();
};

/**
 * Data z raportu jako UTC (ISO). Raport XTB podaje UTC, także w kolumnie „Time” bez dopisku.
 * Czytamy: 2026-01-05 10:00:00, 05.01.2026 10:00:00, 1/5/26 10:00 (zapis SheetJS) i liczbę dni Excela.
 * Nieczytelna data to błąd — nie zgadujemy i nie bierzemy strefy komputera.
 */
export function xtbTime(value: string): string {
  const text = value.trim();
  const clock = '(?:,?[ T](\\d{1,2}):(\\d{2})(?::(\\d{2}))?(?:\\.\\d+)?)?';
  const build = (y: number, mo: number, d: number, m: RegExpMatchArray): string | null => {
    const [h, mi, s] = [Number(m[4] ?? 0), Number(m[5] ?? 0), Number(m[6] ?? 0)];
    const date = new Date(Date.UTC(y, mo - 1, d, h, mi, s));
    const valid = date.getUTCFullYear() === y && date.getUTCMonth() === mo - 1 && date.getUTCDate() === d && h < 24 && mi < 60 && s < 60;
    return valid ? date.toISOString() : null;
  };
  let result: string | null = null;
  let match = text.match(new RegExp(`^(\\d{4})-(\\d{1,2})-(\\d{1,2})${clock}(Z|[+-]\\d{2}:?\\d{2})?$`));
  if (match?.[7]) {
    const date = new Date(text.replace(' ', 'T'));
    result = Number.isFinite(date.getTime()) ? date.toISOString() : null;
  } else if (match) result = build(Number(match[1]), Number(match[2]), Number(match[3]), match);
  else if ((match = text.match(new RegExp(`^(\\d{1,2})[.-](\\d{1,2})[.-](\\d{4})${clock}$`)))) result = build(Number(match[3]), Number(match[2]), Number(match[1]), match);
  else if ((match = text.match(new RegExp(`^(\\d{1,2})/(\\d{1,2})/(\\d{2}|\\d{4})${clock}$`)))) {
    const year = Number(match[3]);
    result = build(year < 100 ? 2000 + year : year, Number(match[1]), Number(match[2]), match);
  } else if (/^\d{5}(\.\d+)?$/.test(text)) result = new Date(Math.round((Number(text) - 25569) * 86400) * 1000).toISOString();
  if (!result) throw new Error(`nieczytelna data „${text.slice(0, 40)}”`);
  return result;
}

/**
 * Wypłata (zwrot) z IKE/IKZE po opisie, np. „IKE return partial”, „Zwrot IKE”. Potrzebna i nazwa rachunku,
 * i słowo o wypłacie: samo „zwrot” bywa zwrotem prowizji.
 */
export function isPensionReturnText(text: string | null | undefined): boolean {
  if (!text) return false;
  const t = text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ł/g, 'l').replace(/Ł/g, 'L').toLowerCase();
  const pension = /(^|[^a-z])ikz?e([^a-z]|$)/.test(t);
  const payout = /(return|zwrot|wyplat|withdraw|payout)/.test(t);
  const commission = /(commission|prowizj|fee|oplat|tax|podat|interest|odset)/.test(t);
  return pension && payout && !commission;
}

/**
 * Typ operacji gotówkowej. XTB pisze m.in. „Stock sale” i „DIVIDENT”. Odsetki sprawdzamy przed ogólnym
 * „podatkiem”, żeby „Podatek od odsetek” nie stał się podatkiem u źródła.
 */
export function xtbCashKind(raw: string): XtbCashKind {
  const text = words(raw);
  const direct = CASH_TYPES[text];
  if (direct) return direct;
  const has = (...parts: string[]) => parts.some((part) => text.includes(part));
  const tax = has('tax', 'podatek');
  if (has('interest', 'odset')) return tax ? 'FREE_FUNDS_INTEREST_TAX' : 'FREE_FUNDS_INTEREST';
  if (has('dywid', 'divid')) return tax ? 'WITHHOLDING_TAX' : 'DIVIDEND';
  if (tax) return 'WITHHOLDING_TAX';
  if (has('commission', 'prowizj', 'fee', 'oplat')) return 'OTHER';
  if (isPensionReturnText(raw)) return 'WITHDRAWAL';
  if (has('deposit', 'wplata')) return 'DEPOSIT';
  if (has('withdraw', 'wyplata')) return 'WITHDRAWAL';
  if (has('purchase', 'buy', 'zakup', 'kupno')) return 'STOCK_PURCHASE';
  if (has('sell', 'sale', 'sprzedaz')) return 'STOCK_SELL';
  return 'OTHER';
}

/** Osobny wiersz prowizji (jeśli broker go podaje); bez niego prowizja jest już w kwocie operacji. */
export function isXtbCommission(raw: string): boolean {
  const text = words(raw);
  return text.includes('commission') || text.includes('prowizj');
}

/** Ilość i cena z komentarza „OPEN BUY 4/10 @ 200.50”. Cena jest w walucie instrumentu. */
export function xtbTradeComment(comment: string): { quantity: string; price: string } | null {
  const match = comment.replace(/,/g, '.').match(/(?:OPEN|CLOSE)?\s*(?:BUY|SELL)?\s*([0-9]+(?:\.[0-9]+)?)(?:\s*\/\s*[0-9]+(?:\.[0-9]+)?)?\s*@\s*([0-9]+(?:\.[0-9]+)?)/i);
  return match && Number(match[1]) > 0 ? { quantity: match[1]!, price: match[2]! } : null;
}

const EXCHANGES: Record<string, { exchange: string; suffix: string }> = {
  PL: { exchange: 'GPW', suffix: '.WA' },
  US: { exchange: 'USA', suffix: '' },
  DE: { exchange: 'XETRA', suffix: '.DE' },
  NL: { exchange: 'Euronext Amsterdam', suffix: '.AS' },
  FR: { exchange: 'Euronext Paris', suffix: '.PA' },
  UK: { exchange: 'London Stock Exchange', suffix: '.L' },
  ES: { exchange: 'Bolsa de Madrid', suffix: '.MC' },
  IT: { exchange: 'Borsa Italiana', suffix: '.MI' },
  DK: { exchange: 'Nasdaq Copenhagen', suffix: '.CO' },
  CH: { exchange: 'SIX Swiss Exchange', suffix: '.SW' },
  SE: { exchange: 'Nasdaq Stockholm', suffix: '.ST' },
  NO: { exchange: 'Oslo Børs', suffix: '.OL' },
  FI: { exchange: 'Nasdaq Helsinki', suffix: '.HE' },
  BE: { exchange: 'Euronext Brussels', suffix: '.BR' },
  PT: { exchange: 'Euronext Lisbon', suffix: '.LS' },
  AT: { exchange: 'Wiener Börse', suffix: '.VI' },
  CZ: { exchange: 'Prague Stock Exchange', suffix: '.PR' }
};

/** Ticker XTB → symbol Yahoo. Nieznana końcówka zostaje bez zmian (exchange = końcówka, niska pewność). */
export function xtbInstrument(brokerTicker: string): { ticker: string; exchange: string | null; providerSymbol: string; confidence: number } {
  const cleaned = brokerTicker.trim().toUpperCase();
  const [base, suffix] = cleaned.split('.');
  if (!suffix) return { ticker: cleaned, exchange: null, providerSymbol: cleaned, confidence: 60 };
  const known = Object.hasOwn(EXCHANGES, suffix) ? EXCHANGES[suffix] : undefined;
  if (!known) return { ticker: base || cleaned, exchange: suffix, providerSymbol: cleaned, confidence: 45 };
  return { ticker: base || cleaned, exchange: known.exchange, providerSymbol: `${base || cleaned}${known.suffix}`, confidence: 80 };
}

/** Numer rachunku z nazwy eksportu XTB („PLN_12345678_2006-01-01_2026-12-09.xlsx”). */
export function xtbAccountNumber(fileName: string): string | null {
  const base = fileName.split(/[\\/]/).pop() ?? '';
  return /^[A-Z]{3,4}_(\d{6,12})_/i.exec(base)?.[1] ?? null;
}

export function xtbFileCurrency(fileName: string): string | null {
  return fileName.toUpperCase().match(/(^|[^A-Z])(PLN|USD|EUR|GBP)([^A-Z]|$)/)?.[2] ?? null;
}

/** Okres raportu: z nazwy pliku (całe dni), a bez niej od pierwszej do ostatniej operacji. */
export function xtbReportRange(fileName: string, times: string[]): XtbRange | null {
  const [first, last] = fileName.match(/\d{4}-\d{2}-\d{2}/g) ?? [];
  if (first && last) {
    const from = Date.parse(`${first}T00:00:00.000Z`);
    const to = Date.parse(`${last}T00:00:00.000Z`);
    if (Number.isFinite(from) && Number.isFinite(to) && to >= from) return { from: new Date(from).toISOString(), toExclusive: new Date(to + 86_400_000).toISOString() };
  }
  if (!times.length) return null;
  const sorted = [...times].sort();
  return { from: sorted[0]!, toExclusive: new Date(Date.parse(sorted[sorted.length - 1]!) + 1).toISOString() };
}

function parseRows<T>(table: XtbTable, label: string, parse: (row: Record<string, string>, rowNumber: number) => T | null): XtbParsed<T> {
  const output: XtbParsed<T> = { records: [], errors: [] };
  table.rows.forEach((row, index) => {
    try {
      const record = parse(row, index + 2);
      if (record) output.records.push(record);
    } catch (error) {
      output.errors.push(`${label} wiersz ${index + 2}: ${error instanceof Error ? error.message : 'błąd odczytu'}`);
    }
  });
  return output;
}

const text = (row: Record<string, string>, ...aliases: string[]): string => xtbCell(row, aliases).trim();
const currencyCell = (row: Record<string, string>): string | null => text(row, 'Currency', 'Waluta').toUpperCase() || null;

/** Wszystkie operacje gotówkowe, także wpłaty, dywidendy, podatki i wiersze nierozpoznane. */
export function parseXtbCash(table: XtbTable): XtbParsed<XtbCashRecord> {
  return parseRows(table, 'Cash Operations', (row, rowNumber) => {
    const rawType = text(row, 'Type', 'Typ');
    if (!rawType || words(rawType) === 'total') return null;
    const amountMinor = minorCell(row, ['Amount', 'Kwota']);
    if (amountMinor === null) throw new Error('nieczytelna kwota operacji');
    return {
      row: rowNumber,
      type: xtbCashKind(rawType),
      rawType,
      ticker: text(row, 'Ticker', 'Symbol').toUpperCase(),
      instrumentName: text(row, 'Instrument', 'Nazwa'),
      category: text(row, 'Category', 'Kategoria'),
      time: xtbTime(xtbCell(row, ['Time', 'Data', 'Date'])),
      amountMinor,
      currency: currencyCell(row),
      comment: text(row, 'Comment', 'Komentarz'),
      product: text(row, 'Product', 'Produkt')
    };
  });
}

export function parseXtbClosed(table: XtbTable): XtbParsed<XtbClosedRecord> {
  return parseRows(table, 'Closed Positions', (row, rowNumber) => {
    const ticker = text(row, 'Ticker', 'Symbol').toUpperCase();
    if (!ticker || words(ticker) === 'total') return null;
    const volume = xtbDecimal(xtbCell(row, ['Volume', 'Wolumen', 'Ilość']));
    if (volume === null || Number(volume) === 0) throw new Error('nieczytelna ilość zamkniętej pozycji');
    const rawType = text(row, 'Type', 'Typ');
    return {
      row: rowNumber,
      positionId: text(row, 'Position ID', 'ID pozycji') || text(row, 'ID', 'Identyfikator') || text(row, 'Position', 'Pozycja') || null,
      ticker,
      instrumentName: text(row, 'Instrument', 'Nazwa') || ticker,
      category: text(row, 'Category', 'Kategoria'),
      rawType,
      side: /SELL|SHORT/i.test(rawType) ? 'SELL' : 'BUY',
      volume,
      openPrice: xtbDecimal(xtbCell(row, ['Open Price', 'Cena otwarcia'])),
      closePrice: xtbDecimal(xtbCell(row, ['Close Price', 'Cena zamknięcia'])),
      openTime: xtbTime(xtbCell(row, ['Open Time (UTC)', 'Open Time', 'Czas otwarcia'])),
      closeTime: xtbTime(xtbCell(row, ['Close Time (UTC)', 'Close Time', 'Czas zamknięcia'])),
      purchaseValueMinor: minorCell(row, ['Purchase Value', 'Wartość zakupu']),
      saleValueMinor: minorCell(row, ['Sale Value', 'Wartość sprzedaży']),
      profitLossMinor: minorCell(row, ['Profit/Loss', 'Zysk/Strata']),
      grossProfitMinor: minorCell(row, ['Gross Profit', 'Zysk brutto']),
      commissionMinor: minorCell(row, ['Commission', 'Prowizja']),
      stopLossMinor: minorCell(row, ['Stop Loss']),
      takeProfitMinor: minorCell(row, ['Take Profit']),
      marginMinor: minorCell(row, ['Margin']),
      swapMinor: minorCell(row, ['Swap']),
      rolloverMinor: minorCell(row, ['Rollover']),
      openConversionRate: text(row, 'Open Conversion Rate'),
      closeConversionRate: text(row, 'Close Conversion Rate'),
      closeOrigin: text(row, 'Close Origin'),
      currency: currencyCell(row),
      comment: text(row, 'Comment', 'Komentarz'),
      product: text(row, 'Product', 'Produkt')
    };
  });
}

/**
 * Tożsamość operacji do wykrywania duplikatów (skrót liczy aplikacja, bo core nie ma dostępu do kryptografii).
 * Zmiana tego zapisu zdublowałaby operacje zapisane wcześniej w Budżecie.
 */
export function xtbCashIdentity(record: Omit<XtbCashRecord, 'row' | 'type' | 'category' | 'currency'>, currency: string): string {
  return JSON.stringify([record.rawType, record.ticker, record.instrumentName, record.time, record.amountMinor, currency, record.comment, record.product]
    .map((value) => value.trim().replace(/\s+/g, ' ').toUpperCase()));
}

/** Tożsamość zamkniętego lotu: jeden numer pozycji może wystąpić przy wielu częściowych sprzedażach, więc sam nie wystarcza. */
export function xtbClosedIdentity(record: XtbClosedRecord): string {
  return JSON.stringify([record.positionId ?? '', record.ticker, record.side, record.volume, record.openPrice, record.closePrice, record.openTime, record.closeTime,
    record.purchaseValueMinor, record.saleValueMinor, record.profitLossMinor, record.commissionMinor]);
}
