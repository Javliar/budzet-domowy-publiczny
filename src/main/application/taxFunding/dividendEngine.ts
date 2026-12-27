import { max0, roundPln } from './capitalEngine';

/**
 * Dywidendy i odsetki z raportów gotówkowych XTB w PIT-38 (szacunek).
 * - Dywidenda zagraniczna: podatek w Polsce = 19% przychodu minus podatek pobrany za granicą (nie mniej niż 0),
 *   przychód i podatek przeliczone kursem NBP z ostatniego dnia roboczego przed dniem wypłaty.
 * - Dywidenda z polskiej spółki (ticker .PL): podatek pobiera płatnik — tylko informacja, nie wchodzi do kwoty.
 * - Odsetki od wolnych środków: podatek pobiera broker (polski płatnik) — tylko informacja.
 * Rachunek w PLN: broker przelicza wypłatę sam — przyjmujemy kwotę w PLN i oznaczamy przybliżenie kursu.
 */
export type CashOperationForTax = { id: string; accountId: string; type: string; ticker: string | null; time: Date; amountMinor: bigint; currency: string };
export type DividendRate = (currency: string, paidOn: string) => { rate: number; date: string } | null;

export type DividendLine = { date: string; ticker: string; accountId: string; currency: string; grossPlnMinor: string; withheldPlnMinor: string; taxDueMinor: string; rateDate: string | null; approximated: boolean };

/** Dzień wypłaty w czasie polskim (jak data transakcji w PIT-38), nie w UTC. */
export const warsawDay = (d: Date) => d.toLocaleDateString('sv-SE', { timeZone: 'Europe/Warsaw' });
const day = warsawDay;
const toPln = (minor: bigint, rate: number) => (minor * BigInt(Math.round(rate * 1e8)) + 50000000n) / 100000000n;

export function calculateDividends(input: { year: number; accountIds: Set<string>; operations: CashOperationForTax[]; rate: DividendRate }) {
  const ops = input.operations.filter(o => input.accountIds.has(o.accountId) && day(o.time).startsWith(String(input.year)));
  const warnings: string[] = [], errors: string[] = [];
  const isDomestic = (ticker: string | null) => !!ticker && /\.PL$/i.test(ticker.trim());
  // Podatek u źródła łączymy z dywidendą tego samego instrumentu z tego samego dnia i rachunku.
  const key = (o: CashOperationForTax) => `${o.accountId}|${(o.ticker ?? '').toUpperCase()}|${day(o.time)}`;
  const withheld = new Map<string, bigint>();
  for (const o of ops.filter(o => o.type === 'WITHHOLDING_TAX')) withheld.set(key(o), (withheld.get(key(o)) ?? 0n) + (o.amountMinor < 0n ? -o.amountMinor : o.amountMinor));
  const lines: DividendLine[] = [];
  const domestic = { grossMinor: 0n, withheldMinor: 0n, count: 0 };
  let approximated = false;
  for (const o of ops.filter(o => o.type === 'DIVIDEND')) {
    const tax = withheld.get(key(o)) ?? 0n; withheld.delete(key(o));
    if (o.amountMinor <= 0n) { warnings.push(`${o.ticker ?? 'Dywidenda'} ${day(o.time)}: ujemna lub zerowa wypłata (korekta brokera?) — sprawdź ręcznie.`); continue; }
    if (isDomestic(o.ticker)) { domestic.grossMinor += o.amountMinor; domestic.withheldMinor += tax; domestic.count++; continue; }
    let gross = o.amountMinor, wht = tax, rateDate: string | null = null, approx = false;
    if (o.currency !== 'PLN') {
      const r = input.rate(o.currency, day(o.time));
      if (!r) { errors.push(`${o.ticker ?? 'Dywidenda'} ${day(o.time)}: brak kursu NBP z dnia poprzedzającego wypłatę.`); continue; }
      gross = toPln(o.amountMinor, r.rate); wht = toPln(tax, r.rate); rateDate = r.date;
    } else { approx = true; approximated = true; }
    const due = max0(gross * 19n / 100n - wht);
    lines.push({ date: day(o.time), ticker: o.ticker ?? '', accountId: o.accountId, currency: o.currency, grossPlnMinor: String(gross), withheldPlnMinor: String(wht), taxDueMinor: String(due), rateDate, approximated: approx });
  }
  for (const [k] of withheld) warnings.push(`Podatek u źródła bez dywidendy z tego dnia (${k.split('|').slice(1).join(' ')}) — sprawdź raport brokera.`);
  if (approximated) warnings.push('Dywidendy wypłacone na rachunek w PLN są w kwotach przeliczonych przez brokera, nie kursem NBP z dnia poprzedzającego wypłatę. Różnica jest zwykle niewielka — porównaj z PIT-8C lub zestawieniem brokera.');
  const interest = { grossMinor: 0n, taxMinor: 0n };
  for (const o of ops) {
    if (o.type === 'FREE_FUNDS_INTEREST') interest.grossMinor += o.amountMinor;
    if (o.type === 'FREE_FUNDS_INTEREST_TAX') interest.taxMinor += o.amountMinor < 0n ? -o.amountMinor : o.amountMinor;
  }
  const grossTotal = lines.reduce((n, l) => n + BigInt(l.grossPlnMinor), 0n);
  const withheldTotal = lines.reduce((n, l) => n + BigInt(l.withheldPlnMinor), 0n);
  const dueTotal = roundPln(lines.reduce((n, l) => n + BigInt(l.taxDueMinor), 0n));
  return {
    lines, errors, warnings,
    totals: { grossMinor: String(grossTotal), withheldMinor: String(withheldTotal), taxDueMinor: errors.length ? null : String(dueTotal) },
    domestic: { grossMinor: String(domestic.grossMinor), withheldMinor: String(domestic.withheldMinor), count: domestic.count },
    interest: { grossMinor: String(interest.grossMinor), taxMinor: String(interest.taxMinor) }
  };
}
