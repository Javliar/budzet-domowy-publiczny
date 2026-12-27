// Automatyczne uzupełnianie importu brokera, gdy plik nie ma tickera albo operacji kupno/sprzedaż.
// Kolejność dla każdego pola: wartość z pliku → reguła konta → znak kwoty (operacja) → stała wartość → dopasowanie instrumentu (ticker).

export type TradeSide = 'BUY' | 'SELL';
export type BrokerAutofillRule = { contains: string; column?: string | null; ticker?: string | null; side?: TradeSide | null };
export type BrokerSideSign = { column: string; negativeIs: TradeSide };
export type SideValue = { value: string; side: TradeSide };

/**
 * Słownik wartości kolumny operacji ustawiony przez użytkownika, np. „+” = kupno, „-” = sprzedaż, „K” = kupno.
 * „+” i „-” pasują też do liczb dodatnich i ujemnych. Najpierw dokładne dopasowanie tekstu.
 */
export function sideFromValues(raw: unknown, values: SideValue[] | null | undefined): TradeSide | null {
  if (!values?.length) return null;
  const text = normalizeText(raw);
  if (!text) return null;
  const exact = values.find((v) => normalizeText(v.value) === text);
  if (exact) return exact.side;
  const n = signedNumber(raw);
  const sign = n !== null && n !== 0 ? (n < 0 ? '-' : '+') : text.startsWith('-') ? '-' : text.startsWith('+') ? '+' : null;
  return sign ? values.find((v) => v.value.trim() === sign)?.side ?? null : null;
}

export type AutofillInstrument = { ticker: string; name: string; isin?: string | null };

export const normalizeText = (value: unknown): string => String(value ?? '')
  .normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ł/g, 'l').replace(/Ł/g, 'L')
  .toLowerCase().replace(/\s+/g, ' ').trim();

/** Pierwsza reguła, której tekst występuje we wskazanej kolumnie (albo w dowolnej, gdy kolumny nie podano) i która ustawia dane pole. */
export function ruleFor(row: Record<string, unknown>, rules: BrokerAutofillRule[] | null | undefined, field: 'ticker' | 'side'): { value: string; rule: BrokerAutofillRule } | null {
  for (const rule of rules ?? []) {
    const needle = normalizeText(rule.contains);
    const value = field === 'ticker' ? String(rule.ticker ?? '').trim().toUpperCase() : rule.side ?? '';
    if (!needle || !value) continue;
    const cells = rule.column ? [row[rule.column]] : Object.values(row);
    if (cells.some((cell) => normalizeText(cell).includes(needle))) return { value, rule };
  }
  return null;
}

/** Liczba ze znakiem z tekstu kwoty („-1 234,50”, „(120.00)”, „1 234,50-”). */
export function signedNumber(value: unknown): number | null {
  let text = String(value ?? '').replace(/[\s  ]/g, '').replace(/[A-Za-zł$€£]+$/i, '');
  if (!text) return null;
  let negative = false;
  if (/^\(.*\)$/.test(text)) { negative = true; text = text.slice(1, -1); }
  if (text.endsWith('-')) { negative = true; text = text.slice(0, -1); }
  if (text.startsWith('-')) { negative = !negative; text = text.slice(1); }
  if (text.startsWith('+')) text = text.slice(1);
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(text)) text = text.replace(/\./g, '').replace(',', '.');
  else text = text.replace(/,(?=\d{3}(\D|$))/g, '').replace(',', '.');
  if (!/^\d+(\.\d+)?$/.test(text)) return null;
  const n = Number(text);
  return negative ? -n : n;
}

/** Operacja ze znaku kolumny: np. ujemna kwota (pieniądze wychodzą) = kupno. Zero lub brak liczby — brak decyzji. */
export function sideFromSign(row: Record<string, unknown>, sign: BrokerSideSign | null | undefined): TradeSide | null {
  if (!sign?.column) return null;
  const n = signedNumber(row[sign.column]);
  if (n === null || n === 0) return null;
  const other: TradeSide = sign.negativeIs === 'BUY' ? 'SELL' : 'BUY';
  return n < 0 ? sign.negativeIs : other;
}

/**
 * Ticker z instrumentów znanych aplikacji: najpierw ISIN, potem dokładna nazwa, potem ticker jako osobne słowo w nazwie.
 * Zwraca wynik tylko przy jednoznacznym dopasowaniu.
 */
export function matchInstrument(name: string | null | undefined, isin: string | null | undefined, instruments: AutofillInstrument[]): { ticker: string; how: string } | null {
  const unique = (list: AutofillInstrument[]) => { const tickers = [...new Set(list.map((i) => i.ticker.toUpperCase()))]; return tickers.length === 1 ? tickers[0]! : null; };
  const code = String(isin ?? '').trim().toUpperCase();
  if (/^[A-Z]{2}[A-Z0-9]{9}\d$/.test(code)) { const t = unique(instruments.filter((i) => String(i.isin ?? '').toUpperCase() === code)); if (t) return { ticker: t, how: `ISIN ${code}` }; }
  const n = normalizeText(name);
  if (!n) return null;
  const exact = unique(instruments.filter((i) => normalizeText(i.name) === n));
  if (exact) return { ticker: exact, how: 'nazwa instrumentu' };
  const words = new Set(n.split(/[^a-z0-9.]+/).filter(Boolean));
  const byTicker = unique(instruments.filter((i) => i.ticker.length >= 2 && words.has(normalizeText(i.ticker))));
  if (byTicker) return { ticker: byTicker, how: 'ticker w nazwie' };
  const contained = unique(instruments.filter((i) => normalizeText(i.name).length >= 4 && (n.includes(normalizeText(i.name)) || normalizeText(i.name).includes(n))));
  return contained ? { ticker: contained, how: 'nazwa instrumentu' } : null;
}
