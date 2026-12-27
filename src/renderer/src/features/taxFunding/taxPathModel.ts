// Logika prostej ścieżki PIT (makiety Podatki B + C): stan kroków, lista zadań, podział PIT-11 przy 26. urodzinach.
// Tylko interpretacja danych z istniejących tras (overview, taxReport, journey) — bez nowych obliczeń podatku.
import { warsawToday } from '@shared/warsawToday';

export type PitStep = 1 | 2 | 3 | 4 | 5;
export const PIT_STEPS: Array<{ step: PitStep; title: string; short: string }> = [
  { step: 1, title: 'Kto się rozlicza', short: 'Osoby' },
  { step: 2, title: 'Zarobki z PIT-11', short: 'Zarobki' },
  { step: 3, title: 'Ulgi i IKZE', short: 'Ulgi' },
  { step: 4, title: 'Sprawdź i potwierdź', short: 'Potwierdź' },
  { step: 5, title: 'Wynik', short: 'Wynik' }
];
export const PIT11_NOTE_PREFIX = 'PIT-11';

type Person = { id: string; name: string; birthDate: string | null; taxResidence: string; role: string };
type Income = { id: string; personId: string; sourceType: string; receivedOn: string; evidence: string; note: string | null };
type Settings = { personId: string; noIncome: boolean; incomeComplete: boolean; scopeConfirmed: boolean; ikzeMinor: string; ikzeConfirmed: boolean; qualifiedMandateConfirmed: boolean; youthMode: string };
type ReportPerson = { personId: string; name: string; errors: string[]; taxMinor: string | null; refundMinor: string | null; form: string };
type Issue = { code: string; section: string; message: string };

/** Dzień 26. urodzin — ta sama reguła co pitEngine (29.02 → ostatni dzień lutego). */
export function birthday26(birthDate: string | null): string | null {
  if (!birthDate || !/^\d{4}-\d{2}-\d{2}$/.test(birthDate)) return null;
  const [y, m, d] = birthDate.split('-').map(Number);
  const lastDay = new Date(Date.UTC(y! + 26, m!, 0)).getUTCDate();
  return `${y! + 26}-${String(m).padStart(2, '0')}-${String(Math.min(d!, lastDay)).padStart(2, '0')}`;
}

/**
 * Jak zapisać kwoty z PIT-11. Kalkulator liczy ulgę dla młodych po dacie wpisu, więc:
 * - 26. urodziny w trakcie roku (i ulga włączona) → dwa wpisy: do dnia urodzin i po nich;
 * - w pozostałych przypadkach jeden wpis z datą 31 grudnia (cały rok po tej samej stronie granicy).
 */
export function pit11Plan(birthDate: string | null, year: number, youthMode: string = 'AUTO'): { split: false; date: string } | { split: true; beforeDate: string; afterDate: string } {
  const end = `${year}-12-31`;
  const b = birthday26(birthDate);
  if (youthMode !== 'DISABLED' && b && b >= `${year}-01-01` && b < end) return { split: true, beforeDate: b, afterDate: end };
  return { split: false, date: end };
}

/**
 * Daty wpisów PIT-11. Wpis „z dokumentu” nie może mieć daty z przyszłości (walidacja incomeInput),
 * więc w trwającym roku używamy dzisiejszej daty, zachowując stronę granicy 26. urodzin.
 * Część, która wypadłaby w przyszłości, zapisujemy jako prognozę.
 */
export function pit11Entries(birthDate: string | null, year: number, youthMode = 'AUTO', today = warsawToday()): Array<{ part: 'ALL' | 'BEFORE_26' | 'AFTER_26'; date: string; future: boolean }> {
  const start = `${year}-01-01`, end = `${year}-12-31`;
  const ongoing = today >= start && today < end;
  const plan = pit11Plan(birthDate, year, youthMode);
  if (!plan.split) { const date = ongoing ? today : end; return [{ part: 'ALL', date, future: date > today }]; }
  const before = ongoing && today < plan.beforeDate ? today : plan.beforeDate;
  const after = !ongoing ? end : today > plan.beforeDate ? today : end;
  return [{ part: 'BEFORE_26', date: before, future: before > today }, { part: 'AFTER_26', date: after, future: after > today }];
}

export const isPit11Entry = (income: Pick<Income, 'note'>) => (income.note ?? '').startsWith(PIT11_NOTE_PREFIX);
export const pit11Payer = (income: Pick<Income, 'note'>) => (income.note ?? '').replace(/^PIT-11:?\s*/, '').replace(/\s*·\s*(do dnia 26\. urodzin|po 26\. urodzinach)$/, '') || 'Płatnik';

/** Do którego kroku prowadzi komunikat kalkulatora. */
export function stepForMessage(message: string): PitStep {
  const m = message.toLowerCase();
  if (m.includes('urodzenia') || m.includes('rezydencj')) return 1;
  if (m.includes('brak wpisów') || m.includes('brak przychodów') || m.includes('sprzeczne z deklaracją')) return 2;
  if (m.includes('ikze') || m.includes('zleceni') || m.includes('młodych') || m.includes('koszty i składki') || m.includes('kosztów') || m.includes('odliczenia od dochodu')) return 3;
  return 4;
}

export function stepForIssue(section: string): PitStep | 'INVEST' | 'FUNDING' {
  if (section === 'HOUSEHOLD') return 1;
  if (section === 'INCOMES') return 2;
  if (section === 'ACCOUNTS' || section === 'ADVANCED') return 'INVEST';
  if (section === 'SCENARIOS') return 'FUNDING';
  return 4;
}

export function pitStepStatus(input: { people: Person[]; incomes: Income[]; settings: Settings[]; report: ReportPerson[] }): Record<PitStep, boolean> {
  const adults = input.people.filter((p) => p.role !== 'CHILD');
  const settingsOf = (id: string) => input.settings.find((s) => s.personId === id);
  const step1 = adults.length > 0 && adults.every((p) => !!p.birthDate && p.taxResidence === 'PL');
  const step2 = adults.length > 0 && adults.every((p) => input.incomes.some((i) => i.personId === p.id) || !!settingsOf(p.id)?.noIncome);
  const errorsAt = (step: PitStep) => input.report.some((r) => r.errors.some((e) => stepForMessage(e) === step));
  const step3 = step2 && !errorsAt(3);
  const step4 = step3 && !errorsAt(4);
  const step5 = adults.length > 0 && input.report.length > 0 && input.report.every((r) => r.taxMinor !== null);
  return { 1: step1, 2: step2, 3: step3, 4: step4 || step5, 5: step5 };
}

export type TodoItem = { key: string; area: 'PIT' | 'INVEST' | 'FUNDING'; step: PitStep | null; form: string; what: string; why: string };
export function buildTodo(input: { report: ReportPerson[]; issues: Issue[]; forecastCount: number }): TodoItem[] {
  const items: TodoItem[] = [];
  const seen = new Set<string>();
  const push = (item: TodoItem) => { if (seen.has(item.what + item.why)) return; seen.add(item.what + item.why); items.push(item); };
  for (const person of input.report) for (const error of person.errors) {
    const step = stepForMessage(error);
    push({ key: `${person.personId}:${error}`, area: 'PIT', step, form: person.form, what: `${person.name} — ${stepTitle(step).toLowerCase()}`, why: error });
  }
  for (const issue of input.issues) {
    const target = stepForIssue(issue.section);
    if (typeof target === 'number') push({ key: `issue:${issue.code}:${issue.message}`, area: 'PIT', step: target, form: 'PIT', what: stepTitle(target), why: issue.message });
    else push({ key: `issue:${issue.code}:${issue.message}`, area: target, step: null, form: target === 'INVEST' ? 'PIT-38' : 'Cel', what: target === 'INVEST' ? 'Rachunki i inwestycje' : 'Finansowanie celu', why: issue.message });
  }
  if (input.forecastCount > 0) push({ key: 'forecasts', area: 'PIT', step: 2, form: 'PIT', what: 'Zamień prognozy na kwoty z dokumentu', why: `${input.forecastCount} ${input.forecastCount === 1 ? 'wpis jest prognozą' : 'wpisy są prognozami'} — wynik jest wstępny, dopóki nie wpiszesz kwot z PIT-11.` });
  // Najpierw rzeczy blokujące wcześniejsze kroki — mają największy wpływ na wynik.
  return items.sort((a, b) => (a.step ?? 9) - (b.step ?? 9));
}

export const stepTitle = (step: PitStep) => PIT_STEPS.find((s) => s.step === step)!.title;

/** Nazwa pracodawcy z notatki prognozy z pensji („Prognoza z pensji: Firma · po 26. urodzinach”). */
export const salaryForecastEmployer = (note: string | null) => (note ?? '').replace(/^Prognoza z pensji:?\s*/, '').replace(/\s*·\s*(do dnia 26\. urodzin|po 26\. urodzinach)$/, '') || 'Pracodawca';
