// Czyste pomocniki ekranu kredytów: parsowanie pól formularza i podsumowania roczne harmonogramu.
import type { ScheduleRow } from '@shared/loanSchedule';

/** „350 000,50” / „350000.5” → grosze; null przy błędnym wpisie. */
export function parseAmountMinor(text: string): number | null {
  const clean = text.replace(/[\s ]/g, '').replace(/zł|pln/gi, '').replace(',', '.');
  if (!/^\d+(\.\d{0,2})?$/.test(clean)) return null;
  const [whole, frac = ''] = clean.split('.');
  return Number(whole) * 100 + Number((frac + '00').slice(0, 2));
}

/** „7,25” → 725 punktów bazowych; null przy błędnym wpisie. */
export function parseRateBps(text: string): number | null {
  const clean = text.replace(/[\s%]/g, '').replace(',', '.');
  if (!/^\d+(\.\d{0,4})?$/.test(clean)) return null;
  return Math.round(Number(clean) * 100);
}

export const bpsToText = (bps: number) => (bps / 100).toLocaleString('pl-PL', { maximumFractionDigits: 2 });
export const minorToText = (minor: number) => (minor / 100).toLocaleString('pl-PL', { minimumFractionDigits: 0, maximumFractionDigits: 2 }).replace(/ /g, ' ');

export function pln(minor: number, currency = 'PLN'): string {
  return new Intl.NumberFormat('pl-PL', { style: 'currency', currency, maximumFractionDigits: 2 }).format(minor / 100);
}

export function monthsLabel(months: number): string {
  const y = Math.floor(months / 12), m = months % 12;
  const years = y === 0 ? '' : y === 1 ? '1 rok' : y % 10 >= 2 && y % 10 <= 4 && (y % 100 < 10 || y % 100 >= 20) ? `${y} lata` : `${y} lat`;
  const mons = m === 0 ? '' : m === 1 ? '1 mies.' : `${m} mies.`;
  return [years, mons].filter(Boolean).join(' ') || '0 mies.';
}

export type YearSummary = { year: number; paymentMinor: number; interestMinor: number; principalMinor: number; overpaymentMinor: number; endBalanceMinor: number; rows: number };

/** Sumy roczne harmonogramu (do wykresu i tabeli lat). */
export function yearlySummary(rows: ScheduleRow[]): YearSummary[] {
  const map = new Map<number, YearSummary>();
  for (const r of rows) {
    const year = Number(r.date.slice(0, 4));
    const y = map.get(year) ?? { year, paymentMinor: 0, interestMinor: 0, principalMinor: 0, overpaymentMinor: 0, endBalanceMinor: 0, rows: 0 };
    y.paymentMinor += r.paymentMinor; y.interestMinor += r.interestMinor; y.principalMinor += r.principalMinor; y.overpaymentMinor += r.overpaymentMinor;
    y.endBalanceMinor = r.balanceMinor; y.rows += 1;
    map.set(year, y);
  }
  return [...map.values()].sort((a, b) => a.year - b.year);
}
