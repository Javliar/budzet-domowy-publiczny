// Symulacje kredytu na bazie silnika harmonogramu: porównanie wariantów nadpłaty, nadpłata potrzebna
// do spłaty w zadanym terminie i rata przy innym oprocentowaniu. Nic tu nie jest zapisywane.
import { loanSchedule, type LoanEventInput, type LoanInput, type LoanSchedule, type OverpaymentMode, type ScheduleRow } from './loanSchedule';

export type OverpaymentPlan = {
  oneOffMinor: number;
  oneOffDate: string;
  monthlyMinor: number;
  monthlyFrom: string;
  monthlyUntil?: string | null;
  feeBps?: number;
  feeFixedMinor?: number;
};

export type VariantResult = {
  mode: OverpaymentMode | null;
  endDate: string | null;
  months: number;
  monthsSaved: number;
  interestMinor: number;
  overpaidMinor: number;
  /** Opłaty za nadpłaty dodane w symulacji (bez opłat z zapisanych nadpłat). */
  extraFeesMinor: number;
  savedGrossMinor: number;
  savedNetMinor: number;
  /** Pierwsza zwykła rata po pierwszej nadpłacie z planu (dla obecnego planu: najbliższa rata). */
  paymentAfterMinor: number | null;
};

/** Zdarzenia nadpłat z planu dla wybranego sposobu rozliczenia. */
export function planEvents(plan: OverpaymentPlan, mode: OverpaymentMode, withFees = true): LoanEventInput[] {
  const fee = withFees ? { feeBps: plan.feeBps || undefined, feeFixedMinor: plan.feeFixedMinor || undefined } : {};
  const events: LoanEventInput[] = [];
  if (plan.oneOffMinor > 0) events.push({ type: 'OVERPAYMENT', date: plan.oneOffDate, amountMinor: plan.oneOffMinor, mode, ...fee });
  if (plan.monthlyMinor > 0) events.push({ type: 'OVERPAYMENT', date: plan.monthlyFrom, amountMinor: plan.monthlyMinor, mode, repeatMonthly: true, untilDate: plan.monthlyUntil || null, ...fee });
  return events;
}

const nextRegular = (rows: ScheduleRow[], after: string) => rows.find((r) => r.date > after && !r.holiday) ?? null;

function firstPlanDate(plan: OverpaymentPlan): string | null {
  const dates = [plan.oneOffMinor > 0 ? plan.oneOffDate : null, plan.monthlyMinor > 0 ? plan.monthlyFrom : null].filter((d): d is string => !!d);
  return dates.sort()[0] ?? null;
}

/** Obecny plan (z zapisanymi nadpłatami) i oba sposoby rozliczenia dodatkowej nadpłaty obok siebie. */
export function compareOverpaymentVariants(input: LoanInput, plan: OverpaymentPlan, today: string): { current: VariantResult; variants: VariantResult[] } | null {
  const first = firstPlanDate(plan);
  if (!first) return null;
  const current = loanSchedule(input);
  const describe = (s: LoanSchedule, mode: OverpaymentMode | null): VariantResult => {
    const savedGross = current.totals.interestMinor - s.totals.interestMinor;
    const extraFees = s.totals.feesMinor - current.totals.feesMinor;
    // Rata „po nadpłacie”: pierwsza zwykła rata po racie, z którą rozliczono pierwszą nadpłatę z planu.
    const settledOn = s.rows.find((r) => r.date >= first)?.date ?? first;
    const after = mode ? nextRegular(s.rows, settledOn) : nextRegular(s.rows, today);
    return {
      mode, endDate: s.totals.endDate, months: s.totals.months, monthsSaved: current.totals.months - s.totals.months,
      interestMinor: s.totals.interestMinor, overpaidMinor: s.totals.overpaidMinor - current.totals.overpaidMinor,
      extraFeesMinor: extraFees, savedGrossMinor: savedGross, savedNetMinor: savedGross - extraFees,
      paymentAfterMinor: after?.paymentMinor ?? null
    };
  };
  const variants = (['REDUCE_TERM', 'REDUCE_INSTALLMENT'] as const).map((mode) => describe(loanSchedule({ ...input, events: [...input.events, ...planEvents(plan, mode)] }), mode));
  return { current: describe(current, null), variants };
}

/**
 * Najmniejsza stała nadpłata co miesiąc (od `plan.monthlyFrom`, ze skróceniem okresu, w pełnych złotych),
 * przy której kredyt skończy się najpóźniej w miesiącu `targetMonth` (RRRR-MM). Jednorazowa nadpłata z planu
 * jest uwzględniona, prowizje nie. `null`, gdy cel jest nieosiągalny (np. termin przed pierwszą nadpłatą).
 */
export function requiredMonthlyOverpayment(input: LoanInput, plan: OverpaymentPlan, targetMonth: string): { amountMinor: number; endDate: string | null; interestSavedMinor: number } | null {
  const base = [...input.events, ...planEvents({ ...plan, monthlyMinor: 0 }, 'REDUCE_TERM', false)];
  const run = (amount: number) => loanSchedule({ ...input, events: amount > 0 ? [...base, { type: 'OVERPAYMENT', date: plan.monthlyFrom, amountMinor: amount, mode: 'REDUCE_TERM', repeatMonthly: true }] : base });
  const ok = (s: LoanSchedule) => s.totals.endDate !== null && s.totals.endDate.slice(0, 7) <= targetMonth && s.warnings.every((w) => !w.startsWith('Harmonogram przekracza'));
  const current = loanSchedule(input);
  const result = (amount: number) => { const s = run(amount); return { amountMinor: amount, endDate: s.totals.endDate, interestSavedMinor: current.totals.interestMinor - s.totals.interestMinor }; };
  if (ok(run(0))) return result(0);
  let hi = Math.max(100, Math.ceil(input.principalMinor / 100) * 100);
  if (!ok(run(hi))) return null;
  let lo = 0; // lo: za mało, hi: wystarcza (oba w pełnych złotych)
  while (hi - lo > 100) {
    const mid = Math.floor((lo + hi) / 200) * 100;
    if (mid <= lo || mid >= hi) break;
    if (ok(run(mid))) hi = mid; else lo = mid;
  }
  return result(hi);
}

export type RateStressRow = { deltaBps: number; rateBps: number; paymentMinor: number; monthlyChangeMinor: number; yearlyChangeMinor: number; interestMinor: number; interestChangeMinor: number };

/**
 * Rata od najbliższej raty przy oprocentowaniu zmienionym o podane punkty bazowe (jak kalkulator UOKiK).
 * Zmiana działa od najbliższej raty do kolejnej zapisanej zmiany oprocentowania.
 */
export function rateStress(input: LoanInput, today: string, deltasBps: number[] = [-200, -100, 0, 100, 200, 300]): RateStressRow[] | null {
  const base = loanSchedule(input);
  const next = nextRegular(base.rows, today);
  if (!next) return null;
  const baseInterest = base.totals.interestMinor;
  const seen = new Set<number>();
  const rows: RateStressRow[] = [];
  for (const delta of deltasBps) {
    const rateBps = Math.max(0, next.annualRateBps + delta);
    if (seen.has(rateBps)) continue;
    seen.add(rateBps);
    const s = delta === 0 ? base : loanSchedule({ ...input, events: [...input.events, { type: 'RATE_CHANGE', date: next.date, annualRateBps: rateBps }] });
    const row = s.rows.find((r) => r.date >= next.date && !r.holiday);
    if (!row) continue;
    const change = row.paymentMinor - next.paymentMinor;
    rows.push({ deltaBps: rateBps - next.annualRateBps, rateBps, paymentMinor: row.paymentMinor, monthlyChangeMinor: change, yearlyChangeMinor: change * 12, interestMinor: s.totals.interestMinor, interestChangeMinor: s.totals.interestMinor - baseInterest });
  }
  return rows;
}
