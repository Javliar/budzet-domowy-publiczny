// Przegląd roku podatkowego (widok domyślny Podatków): oś terminów roku, sezon rozliczeń i przejście z listy braków
// do właściwego kroku rozliczenia. Czyste funkcje — testowane bez interfejsu.
import { shiftToWorkday } from '@shared/taxDeadlines';
import type { TodoItem } from '../taxFunding/taxPathModel';

export type TimelinePoint = { date: string; label: string; detail: string; past: boolean };

const lastDayOfFebruary = (y: number) => `${y}-02-${new Date(Date.UTC(y, 2, 0)).getUTCDate()}`;

/** Terminy, które dotyczą rozliczenia za `year` (daty RRRR-MM-DD, `today` w czasie polskim). */
export function taxYearTimeline(year: number, today: string): TimelinePoint[] {
  const points = [
    { date: `${year}-12-31`, label: 'Koniec roku', detail: 'ostatni dzień wpłat IKE/IKZE; ostatnia sesja na sprzedaż zależy od rynku i brokera' },
    { date: `${year + 1}-02-15`, label: 'Twój e-PIT', detail: 'zeznanie gotowe w e-Urzędzie Skarbowym' },
    { date: shiftToWorkday(lastDayOfFebruary(year + 1)), label: 'PIT-11 i PIT-8C', detail: 'najpóźniej od pracodawców i brokera' },
    { date: shiftToWorkday(`${year + 1}-04-30`), label: 'Złożenie zeznania', detail: 'i zapłata ewentualnej dopłaty' }
  ];
  return points.map((p) => ({ ...p, past: p.date < today }));
}

/** Czy trwa sezon rozliczenia za `year` (od 1 stycznia do terminu zeznania) — wtedy przycisk rozliczenia jest główny. */
export function isSettlementSeason(year: number, today: string): boolean {
  return today >= `${year + 1}-01-01` && today <= shiftToWorkday(`${year + 1}-04-30`);
}

/** Rok, który pokazujemy domyślnie: do terminu zeznania — rok poprzedni (trwa jego rozliczenie), potem bieżący. */
export function defaultTaxYear(today: string): number {
  const year = Number(today.slice(0, 4));
  return today <= shiftToWorkday(`${year}-04-30`) ? year - 1 : year;
}

/** Krok doradcy (1–6), w którym poprawia się dany brak z listy. */
export function advisorStepFor(item: Pick<TodoItem, 'area' | 'step'>): 1 | 2 | 3 | 5 | 6 {
  if (item.area === 'INVEST') return 5;
  if (item.area !== 'PIT') return 6;
  if (item.step === 1) return 1;
  if (item.step === 2) return 2;
  return 3;
}
