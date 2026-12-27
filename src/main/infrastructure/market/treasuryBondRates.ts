import * as XLSX from 'xlsx';
import { fetchMarketResponse } from './limitedFetch';

/**
 * Oprocentowanie obligacji oszczędnościowych w kolejnych okresach, z pliku Ministerstwa Finansów na dane.gov.pl
 * (zbiór 805). Strona obligacjeskarbowe.pl ładuje tabele skryptem, więc nie da się ich odczytać z jej kodu.
 */
const RESOURCES_URL = 'https://api.dane.gov.pl/1.4/datasets/805/resources?per_page=20&sort=-created';
const FILE_HOST = 'api.dane.gov.pl';
const SHEETS = ['OTS', 'ROR', 'DOR', 'TOS', 'COI', 'EDO'];
const SUCCESS_TTL_MS = 6 * 3_600_000;
const FAILURE_TTL_MS = 10 * 60_000;

export type PublishedBondRates = ReadonlyMap<string, number[]>;

export function parsePublishedBondRates(data: Uint8Array): PublishedBondRates {
  const workbook = XLSX.read(data, { type: 'array', sheets: SHEETS, cellFormula: false, cellHTML: false });
  const out = new Map<string, number[]>();
  for (const name of SHEETS) {
    const sheet = workbook.Sheets[name];
    if (!sheet) continue;
    const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, raw: true, defval: null });
    const header = rows.find((row) => String(row[0]).trim() === 'Seria');
    if (!header) continue;
    const from = header.findIndex((cell) => String(cell).trim() === 'Oprocentowanie');
    const to = header.findIndex((cell, index) => index > from && String(cell).startsWith('Odsetki'));
    if (from < 0 || to < 0) continue;
    for (const row of rows) {
      const series = String(row[0] ?? '').trim().toUpperCase();
      if (!new RegExp(`^${name}\\d{4}$`).test(series)) continue;
      const rates = knownRates(row.slice(from, to));
      if (rates.length > 0) out.set(series, rates);
    }
  }
  return out;
}

/** Stawki od pierwszego okresu do pierwszej pustej lub błędnej komórki, żeby okresy się nie przesunęły. */
function knownRates(cells: unknown[]): number[] {
  const end = cells.findIndex((cell) => typeof cell !== 'number' || !Number.isFinite(cell) || cell < 0 || cell > 0.3);
  return (end < 0 ? cells : cells.slice(0, end)).map((cell) => Math.round(Number(cell) * 10_000));
}

export function newestBondFileUrl(payload: unknown): string | null {
  const items = (payload as { data?: Array<{ attributes?: { format?: unknown; file_url?: unknown } }> } | null)?.data;
  if (!Array.isArray(items)) return null;
  for (const item of items) {
    const url = item?.attributes?.file_url;
    if (typeof url !== 'string' || !/^xlsx?$/i.test(String(item.attributes?.format))) continue;
    try {
      const parsed = new URL(url);
      if (parsed.protocol === 'https:' && parsed.hostname === FILE_HOST) return parsed.toString();
    } catch { /* błędny adres pomijamy, szukamy dalej */ }
  }
  return null;
}

async function download(): Promise<PublishedBondRates> {
  const list = await fetchMarketResponse(RESOURCES_URL);
  if (!list.ok) throw new Error(`dane.gov.pl: HTTP ${list.status}`);
  const url = newestBondFileUrl(await list.json());
  if (!url) throw new Error('dane.gov.pl: brak pliku z obligacjami');
  const file = await fetchMarketResponse(url);
  if (!file.ok) throw new Error(`dane.gov.pl: HTTP ${file.status}`);
  return parsePublishedBondRates(new Uint8Array(await file.arrayBuffer()));
}

let cached: { at: number; rates: Promise<PublishedBondRates>; failed: boolean } | null = null;

/** Pusta mapa oznacza brak danych (np. praca bez internetu); wtedy zostają stawki zapisane wcześniej. */
export function publishedBondRates(now = Date.now()): Promise<PublishedBondRates> {
  if (cached && now - cached.at < (cached.failed ? FAILURE_TTL_MS : SUCCESS_TTL_MS)) return cached.rates;
  const entry: NonNullable<typeof cached> = { at: now, failed: false, rates: Promise.resolve(new Map()) };
  entry.rates = download().catch((): PublishedBondRates => { entry.failed = true; return new Map(); })
    .then((rates) => { if (rates.size === 0) entry.failed = true; return rates; });
  cached = entry;
  return entry.rates;
}
