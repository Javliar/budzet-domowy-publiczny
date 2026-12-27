// Terminy podatkowe osoby prywatnej do Planera: zeznanie roczne (PIT-36/37/38/39), PIT-8C od brokera,
// wpłaty na IKE/IKZE w roku i zeznanie OKI. Terminy firmowe (VAT, ZUS przedsiębiorcy) pomijamy.
// Ordynacja podatkowa: gdy ostatni dzień terminu wypada w sobotę lub dzień wolny od pracy, termin
// przesuwa się na najbliższy dzień roboczy.
import { okiDeclarationWindow } from './accountTaxRules';

export type DeadlineState = 'OPEN' | 'SOON' | 'LATER';
export type TaxDeadline = { id: 'PIT_ANNUAL' | 'PIT_8C' | 'IKE_IKZE' | 'OKI'; title: string; detail: string; from: string | null; to: string; state: DeadlineState; daysLeft: number };

import { daysBetween, shiftToWorkday } from './workdays';
export { polishHolidays, shiftToWorkday } from './workdays';

/** Termin zeznania i zapłaty podatku za dany rok (30 kwietnia albo najbliższy dzień roboczy). */
export const annualReturnDeadline = (taxYear: number): string => shiftToWorkday(`${taxYear + 1}-04-30`);

export function annualReturnDeadlineLabel(taxYear: number): string {
  return new Date(`${annualReturnDeadline(taxYear)}T12:00:00Z`).toLocaleDateString('pl-PL', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
}

/** Rok zamknięty: po 31 grudnia nie da się już nic wpłacić ani sprzedać „za ten rok”. */
export const isYearClosed = (year: number, today: string): boolean => today > `${year}-12-31`;

const stateOf = (today: string, from: string, to: string, soonDays: number): { state: DeadlineState; daysLeft: number } =>
  today >= from ? { state: 'OPEN', daysLeft: daysBetween(today, to) } : { state: daysBetween(today, from) <= soonDays ? 'SOON' : 'LATER', daysLeft: daysBetween(today, from) };

/**
 * Najbliższe wystąpienie każdego terminu, posortowane po dacie. `soonDays` — od ilu dni przed startem
 * (albo przed końcem terminu bez okna) pokazujemy go jako „wkrótce”.
 */
export function taxDeadlines(today: string, has: { ike?: boolean; ikze?: boolean; oki?: boolean; broker?: boolean; okiClosedOn?: string; brokerClosedOn?: string }, soonDays = 30): TaxDeadline[] {
  const year = Number(today.slice(0, 4));
  const list: TaxDeadline[] = [];
  // Zeznanie roczne za poprzedni rok: 15.02–30.04 (Twój e-PIT od 15.02); po terminie — kolejny rok.
  let pitYear = year;
  if (today > shiftToWorkday(`${pitYear}-04-30`)) pitYear += 1;
  const pitTo = shiftToWorkday(`${pitYear}-04-30`), pitFrom = `${pitYear}-02-15`;
  list.push({ id: 'PIT_ANNUAL', title: `Zeznanie roczne PIT za ${pitYear - 1} r.`, detail: 'PIT-37/36 (praca), PIT-38 (giełda), PIT-39 (sprzedaż nieruchomości). Twój e-PIT od 15 lutego; zapłata ewentualnej dopłaty w tym samym terminie.', from: pitFrom, to: pitTo, ...stateOf(today, pitFrom, pitTo, soonDays) });
  // Konto zamknięte (data ostatniego zamknięcia) liczy się, gdy istniało jeszcze w roku, którego dotyczy termin.
  const openIn = (closedOn: string | undefined, taxYear: number) => !!closedOn && closedOn >= `${taxYear}-01-01`;
  {
    let y = year;
    const end = (yy: number) => shiftToWorkday(`${yy}-02-${new Date(Date.UTC(yy, 2, 0)).getUTCDate()}`);
    if (today > end(y)) y += 1;
    const to = end(y);
    if (has.broker || openIn(has.brokerClosedOn, y - 1)) list.push({ id: 'PIT_8C', title: `PIT-8C od brokera za ${y - 1} r.`, detail: 'Broker przesyła informację do końca lutego — porównaj ją z wyliczeniem PIT-38 w aplikacji.', from: `${y}-01-01`, to, ...stateOf(today, `${y}-01-01`, to, soonDays) });
  }
  if (has.ike || has.ikze) {
    const to = `${year}-12-31`;
    const which = has.ike && has.ikze ? 'IKE i IKZE' : has.ike ? 'IKE' : 'IKZE';
    list.push({ id: 'IKE_IKZE', title: `Wpłaty na ${which} w limicie ${year} r.`, detail: `Wpłata liczy się do limitu roku, w którym dotrze na rachunek — broker może mieć wcześniejszą godzinę graniczną.${has.ikze ? ' Wpłata na IKZE obniża podatek za ten rok.' : ''}`, from: null, to, state: daysBetween(today, to) <= soonDays ? 'SOON' : 'LATER', daysLeft: daysBetween(today, to) });
  }
  const w = okiDeclarationWindow(today, soonDays);
  if (has.oki || openIn(has.okiClosedOn, w.taxYear)) {
    list.push({ id: 'OKI', title: `Zeznanie i podatek OKI za ${w.taxYear} r.`, detail: 'Instytucja przekazuje informację o średniej wartości aktywów do końca lutego. Szacunek podatku: Podatki → konta.', from: w.from, to: w.to, state: w.state, daysLeft: w.daysLeft });
  }
  return list.sort((a, b) => (a.state === 'OPEN' ? 0 : 1) - (b.state === 'OPEN' ? 0 : 1) || (a.from ?? a.to).localeCompare(b.from ?? b.to));
}
