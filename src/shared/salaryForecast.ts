import { z } from 'zod';
import { hasTaxRules, taxRuleYearsText, type TaxRuleYear } from './taxYears';
/**
 * Prognoza PIT z miesięcznej pensji brutto (umowa o pracę) — przybliżenie tego, co pracodawca pokaże w PIT-11.
 * Wylicza przychód, koszty, składki społeczne pracownika i zaliczki miesiąc po miesiącu.
 *
 * Założenia (pokazywane użytkownikowi):
 * - składki społeczne pracownika 13,71% brutto (emerytalna 9,76 + rentowa 1,5 + chorobowa 2,45), bez rocznego limitu
 *   podstawy — powyżej progu przeglądu pokazujemy ostrzeżenie zamiast zgadywać kwotę limitu;
 * - koszty uzyskania 250 zł miesięcznie (300 zł przy dojazdach z innej miejscowości), naliczane za miesiąc, nie od kwoty;
 * - zaliczka = 12% (32% ponad próg narastająco) od podstawy zaokrąglonej do złotych, minus 300 zł przy PIT-2,
 *   zaokrąglona do złotych; składka zdrowotna nie obniża zaliczki;
 * - premia to zwykły przychód ze stosunku pracy w miesiącu wypłaty (ta sama skala, bez dodatkowych kosztów);
 * - PPK: wpłata pracodawcy (podstawowa 1,5% + ewentualna dodatkowa) jest przychodem ze stosunku pracy — zwiększa
 *   przychód i podstawę zaliczki, ale nie podstawę składek społecznych pracownika;
 * - ulga dla młodych: przychód z miesięcy przed miesiącem 26. urodzin jest zwolniony do rocznego limitu
 *   (wypłatę z miesiąca urodzin traktujemy jako wypłaconą po urodzinach), bez zaliczki od części zwolnionej.
 * Kwoty w groszach (bigint jako string), stawki z rocznego pakietu reguł.
 */
export const SALARY_FORECAST_RULES_2026 = {
  year: 2026,
  thresholdMinor: 12000000n, lowerRateBps: 1200n, upperRateBps: 3200n, monthlyReductionMinor: 30000n,
  youthLimitMinor: 8552800n,
  employeeSocialBps: 1371n,
  standardMonthlyCostsMinor: 25000n, elevatedMonthlyCostsMinor: 30000n,
  /** Nie limit ZUS — próg, od którego ostrzegamy, że roczny limit podstawy składek może obniżyć składki. */
  socialCapReviewMinor: 25000000n,
  /** Zlecenie: koszty 20% przychodu po składkach, zaliczka zawsze 12% (bez progresji u płatnika). */
  mandateCostsBps: 2000n, mandatePensionBps: 1126n
} as const;
/** Stawki i progi jak w 2026; roczny limit podstawy składek na 2027 to 300 990 zł (M.P. 2026 poz. 1098). */
export const SALARY_FORECAST_RULES_2027 = { ...SALARY_FORECAST_RULES_2026, year: 2027, socialCapReviewMinor: 30099000n } as const;
const BY_YEAR: Record<TaxRuleYear, typeof SALARY_FORECAST_RULES_2026 | typeof SALARY_FORECAST_RULES_2027> = { 2026: SALARY_FORECAST_RULES_2026, 2027: SALARY_FORECAST_RULES_2027 };
export const salaryForecastRules = (year: number) => hasTaxRules(year) ? BY_YEAR[year] : null;

export type SalaryForecastInput = {
  year: number;
  /** Brutto w groszach dla miesięcy 1–12; null = brak pensji w tym miesiącu. */
  monthlyGrossMinor: Array<string | null>;
  bonuses: Array<{ amountMinor: string; month: number }>;
  pit2: boolean;
  elevatedCosts: boolean;
  birthDate: string | null;
  youthMode: 'AUTO' | 'DISABLED';
  /** Wpłata pracodawcy na PPK w punktach bazowych wynagrodzenia (150 = 1,5%); 0 lub brak = brak PPK. */
  ppkEmployerBps?: number;
  /** Wpłata pracownika na PPK (bps, zwykle 200 = 2%) — obniża tylko kwotę na rękę. */
  ppkEmployeeBps?: number;
  /** Rodzaj umowy: o pracę (domyślnie) albo zlecenie. */
  contract?: 'EMPLOYMENT' | 'MANDATE';
  /**
   * Składki przy zleceniu: PENSION — emerytalna i rentowa (11,26%), PENSION_SICK — z dobrowolną chorobową (13,71%),
   * HEALTH_ONLY — tylko zdrowotna (zbieg z umową o pracę co najmniej z minimalną pensją), NONE — bez składek (student do 26 lat).
   */
  mandateSocial?: 'PENSION' | 'PENSION_SICK' | 'HEALTH_ONLY' | 'NONE';
};
export type SalaryForecastPart = { part: 'ALL' | 'BEFORE_26' | 'AFTER_26'; date: string; revenueMinor: string; costsMinor: string; socialMinor: string; advancesMinor: string; months: number };
export type SalaryForecastResult = {
  parts: SalaryForecastPart[];
  totals: { revenueMinor: string; costsMinor: string; socialMinor: string; advancesMinor: string; exemptMinor: string };
  /** Przy częściowym zwolnieniu kalkulator wymaga kosztów i składek przypadających na przychód opodatkowany. */
  annualOverride: { eligibleCostsMinor: string; deductibleSocialMinor: string } | null;
  monthly: Array<{ month: number; grossMinor: string; exemptMinor: string; socialMinor: string; costsMinor: string; baseMinor: string; advanceMinor: string; healthMinor: string; netMinor: string }>;
  warnings: string[];
};

const max0 = (n: bigint) => (n > 0n ? n : 0n);
const roundZloty = (minor: bigint) => (max0(minor) + 50n) / 100n * 100n;
const pct = (amount: bigint, bps: bigint) => (amount * bps + 5000n) / 10000n;

function monthOfBirthday26(birthDate: string | null, year: number): number | 'BEFORE_YEAR' | 'AFTER_YEAR' | null {
  if (!birthDate || !/^\d{4}-\d{2}-\d{2}$/.test(birthDate)) return null;
  const y = Number(birthDate.slice(0, 4)) + 26, m = Number(birthDate.slice(5, 7));
  // 26. urodziny 31 grudnia: cały rok mieści się przed dniem urodzin (jak w pitEngine: data wpisu ≤ dzień urodzin).
  if (y === year && birthDate.slice(5) === '12-31') return 'AFTER_YEAR';
  return y < year ? 'BEFORE_YEAR' : y > year ? 'AFTER_YEAR' : m;
}

export function forecastFromSalary(input: SalaryForecastInput): SalaryForecastResult {
  const R = salaryForecastRules(input.year);
  if (!R) throw new Error(`Prognoza z pensji ma reguły tylko za ${taxRuleYearsText}.`);
  if (input.monthlyGrossMinor.length !== 12) throw new Error('Podaj pensję dla 12 miesięcy (puste = brak pensji).');
  const warnings: string[] = [];
  const b26 = monthOfBirthday26(input.birthDate, input.year);
  const youthOn = input.youthMode === 'AUTO' && b26 !== null && b26 !== 'BEFORE_YEAR';
  const exemptMonth = (m: number) => youthOn && (b26 === 'AFTER_YEAR' || (typeof b26 === 'number' && m < b26));
  const monthlyCosts = input.elevatedCosts ? R.elevatedMonthlyCostsMinor : R.standardMonthlyCostsMinor;
  const mandate = input.contract === 'MANDATE';
  const mandateSocial = input.mandateSocial ?? 'PENSION';
  const socialBps = !mandate ? R.employeeSocialBps : mandateSocial === 'PENSION_SICK' ? R.employeeSocialBps : mandateSocial === 'PENSION' ? R.mandatePensionBps : 0n;
  const healthApplies = !mandate || mandateSocial !== 'NONE';
  let youthLeft = R.youthLimitMinor, cumulativeBase = 0n;
  const monthly: SalaryForecastResult['monthly'] = [];
  const acc = { BEFORE_26: { rev: 0n, costs: 0n, social: 0n, adv: 0n, months: 0 }, AFTER_26: { rev: 0n, costs: 0n, social: 0n, adv: 0n, months: 0 } };
  let exemptTotal = 0n, taxableCosts = 0n, taxableSocial = 0n;
  for (let m = 1; m <= 12; m++) {
    const salary = input.monthlyGrossMinor[m - 1];
    const bonus = input.bonuses.filter((b) => b.month === m).reduce((n, b) => n + BigInt(b.amountMinor), 0n);
    const pay = (salary === null || salary === undefined ? 0n : BigInt(salary)) + bonus;
    if (pay < 0n) throw new Error('Kwoty nie mogą być ujemne.');
    const ppkBps = mandate ? 0n : BigInt(Math.max(0, Math.min(400, Math.round(input.ppkEmployerBps ?? 0))));
    const ppk = pct(pay, ppkBps);
    // Przychód = wynagrodzenie + wpłata pracodawcy na PPK; składki społeczne liczone od samego wynagrodzenia.
    const gross = pay + ppk;
    const employed = salary !== null && salary !== undefined;
    if (gross === 0n && !employed) continue;
    const social = pct(pay, socialBps);
    const exempt = exemptMonth(m) ? (gross < youthLeft ? gross : youthLeft) : 0n;
    youthLeft -= exempt; exemptTotal += exempt;
    const taxable = gross - exempt;
    // Składki i koszty przypadające na część opodatkowaną (proporcjonalnie przy przekroczeniu limitu w miesiącu).
    const taxableSocialPart = gross === 0n ? 0n : social * taxable / gross;
    const costs = taxable <= 0n ? 0n : mandate ? pct(max0(taxable - taxableSocialPart), R.mandateCostsBps) : employed ? monthlyCosts : 0n;
    const entryCosts = mandate ? pct(max0(gross - social), R.mandateCostsBps) : employed ? monthlyCosts : 0n;
    const base = roundZloty(taxable - taxableSocialPart - costs);
    const lowerRoom = mandate ? base : max0(R.thresholdMinor - cumulativeBase);
    const atLower = base < lowerRoom ? base : lowerRoom;
    const atUpper = base - atLower;
    cumulativeBase += base;
    const taxBefore = pct(atLower, R.lowerRateBps) + pct(atUpper, R.upperRateBps);
    const advance = taxable === 0n ? 0n : roundZloty(max0(taxBefore - (input.pit2 ? R.monthlyReductionMinor : 0n)));
    const bucket = exemptMonth(m) ? acc.BEFORE_26 : acc.AFTER_26;
    bucket.rev += gross; bucket.costs += entryCosts; bucket.social += social; bucket.adv += advance; bucket.months += employed ? 1 : 0;
    taxableCosts += costs; taxableSocial += taxableSocialPart;
    // Na rękę: wynagrodzenie − składki społeczne − zdrowotna 9% − zaliczka − wpłata pracownika na PPK (szacunek).
    const health = healthApplies ? pct(max0(pay - social), 900n) : 0n;
    const ppkOwn = mandate ? 0n : pct(pay, BigInt(Math.max(0, Math.min(400, Math.round(input.ppkEmployeeBps ?? 0)))));
    monthly.push({ month: m, grossMinor: String(gross), exemptMinor: String(exempt), socialMinor: String(social), costsMinor: String(costs), baseMinor: String(base), advanceMinor: String(advance), healthMinor: String(health), netMinor: String(pay - social - health - advance - ppkOwn) });
  }
  const revenue = acc.BEFORE_26.rev + acc.AFTER_26.rev;
  if (revenue === 0n) throw new Error('Podaj pensję brutto co najmniej dla jednego miesiąca.');
  if (revenue > R.socialCapReviewMinor) warnings.push('Przy tak wysokich zarobkach roczny limit podstawy składek emerytalnej i rentowej może obniżyć składki w ostatnich miesiącach. Prognoza tego nie uwzględnia — sprawdź paski wypłat.');
  if (!input.pit2) warnings.push('Bez PIT-2 pracodawca nie odejmuje 300 zł od miesięcznej zaliczki — zwykle daje to zwrot w rozliczeniu rocznym.');
  if (cumulativeBase > R.thresholdMinor) warnings.push(mandate ? 'Roczna podstawa przekracza 120 000 zł — zleceniodawca pobiera zaliczki po 12%, nadwyżkę ponad próg (32%) dopłacisz w zeznaniu.' : 'Roczna podstawa przekracza próg 120 000 zł — część zaliczek liczona jest po 32%.');
  const end = `${input.year}-12-31`;
  const split = acc.BEFORE_26.rev > 0n && acc.AFTER_26.rev > 0n;
  const toPart = (part: SalaryForecastPart['part'], a: typeof acc.BEFORE_26, date: string): SalaryForecastPart => ({ part, date, revenueMinor: String(a.rev), costsMinor: String(a.costs), socialMinor: String(a.social), advancesMinor: String(a.adv), months: a.months });
  let parts: SalaryForecastPart[];
  // Ostatni dzień miesiąca przed miesiącem 26. urodzin — data ≤ dnia urodzin, więc kalkulator stosuje zwolnienie.
  const lastBefore = typeof b26 === 'number' ? new Date(Date.UTC(input.year, b26 - 1, 0)).toISOString().slice(0, 10) : end;
  if (split && typeof b26 === 'number') {
    parts = [toPart('BEFORE_26', acc.BEFORE_26, lastBefore), toPart('AFTER_26', acc.AFTER_26, end)];
  } else if (typeof b26 === 'number' && acc.BEFORE_26.rev > 0n) {
    parts = [toPart('BEFORE_26', acc.BEFORE_26, lastBefore)];
  } else {
    const all = { rev: revenue, costs: acc.BEFORE_26.costs + acc.AFTER_26.costs, social: acc.BEFORE_26.social + acc.AFTER_26.social, adv: acc.BEFORE_26.adv + acc.AFTER_26.adv, months: acc.BEFORE_26.months + acc.AFTER_26.months };
    // Cały rok przed 26. urodzinami: data 31.12 i tak mieści się przed dniem urodzin (urodziny po tym roku).
    parts = [toPart('ALL', all, end)];
  }
  const partial = exemptTotal > 0n && exemptTotal < revenue;
  return {
    parts,
    totals: { revenueMinor: String(revenue), costsMinor: String(acc.BEFORE_26.costs + acc.AFTER_26.costs), socialMinor: String(acc.BEFORE_26.social + acc.AFTER_26.social), advancesMinor: String(acc.BEFORE_26.adv + acc.AFTER_26.adv), exemptMinor: String(exemptTotal) },
    annualOverride: partial ? { eligibleCostsMinor: String(taxableCosts), deductibleSocialMinor: String(taxableSocial) } : null,
    monthly, warnings
  };
}

/** Pomoc dla formularza: pensja od miesiąca startu, opcjonalna zmiana od wskazanego miesiąca. */
export function salarySchedule(input: { startMonth: number; endMonth: number; grossMinor: string; changeFromMonth?: number | null; changedGrossMinor?: string | null }): Array<string | null> {
  const out: Array<string | null> = [];
  for (let m = 1; m <= 12; m++) {
    if (m < input.startMonth || m > input.endMonth) { out.push(null); continue; }
    out.push(input.changeFromMonth && input.changedGrossMinor && m >= input.changeFromMonth ? input.changedGrossMinor : input.grossMinor);
  }
  return out;
}

const minorOrNull = z.string().regex(/^\d{1,12}$/).nullable();
/** Zapis prognozy z pensji: kwoty brutto i premie dla każdego miesiąca, do późniejszej poprawy. */
export const salaryForecastSave = z.object({
  year: z.number().int().min(2000).max(2100),
  personId: z.string().uuid(),
  id: z.string().uuid().optional(),
  employer: z.string().trim().min(1, 'Podaj nazwę pracodawcy.').max(120),
  monthlyGrossMinor: z.array(minorOrNull).length(12),
  bonusMinor: z.array(minorOrNull).length(12),
  pit2: z.boolean(),
  elevatedCosts: z.boolean(),
  ppkEmployerBps: z.number().int().min(0).max(400),
  ppkEmployeeBps: z.number().int().min(0).max(400),
  contract: z.enum(['EMPLOYMENT', 'MANDATE']).default('EMPLOYMENT'),
  mandateSocial: z.enum(['PENSION', 'PENSION_SICK', 'HEALTH_ONLY', 'NONE']).default('PENSION'),
  /** Wpisy przychodu, które ta prognoza zastępuje (np. starsza prognoza bez zapisanych miesięcy). */
  replaceIncomeIds: z.array(z.string().uuid()).max(20).optional()
});
export type SalaryForecastSave = z.infer<typeof salaryForecastSave>;
export type StoredSalaryForecast = Omit<SalaryForecastSave, 'replaceIncomeIds' | 'year'> & { id: string; incomeIds: string[]; updatedAt: string };

/**
 * Brutto z kwot netto, które wpłynęły na konto (odwrotność prognozy): dla każdego miesiąca szukamy brutto,
 * przy którym wynagrodzenie na rękę równa się wpływowi — z uwzględnieniem narastającej podstawy i ulgi dla młodych.
 * Wynik to szacunek (do porównania z PIT-11), z dokładnością do 1 grosza na miesiąc.
 */
export function grossFromNet(input: Omit<SalaryForecastInput, 'monthlyGrossMinor' | 'bonuses'> & { monthlyNetMinor: Array<string | null> }): Array<string | null> {
  if (input.monthlyNetMinor.length !== 12) throw new Error('Podaj kwoty netto dla 12 miesięcy (puste = brak wypłaty).');
  const gross: Array<string | null> = Array(12).fill(null);
  for (let m = 0; m < 12; m++) {
    const target = input.monthlyNetMinor[m];
    if (!target || BigInt(target) <= 0n) continue;
    const want = BigInt(target);
    let lo = want, hi = want * 3n;
    const netAt = (g: bigint) => {
      const months = gross.map((v, i) => (i === m ? String(g) : i < m ? v : null));
      const r = forecastFromSalary({ ...input, monthlyGrossMinor: months, bonuses: [] });
      return BigInt(r.monthly.find((x) => x.month === m + 1)?.netMinor ?? '0');
    };
    for (let i = 0; i < 60 && lo < hi; i++) {
      const mid = (lo + hi) / 2n;
      if (netAt(mid) < want) lo = mid + 1n; else hi = mid;
    }
    gross[m] = String(lo);
  }
  return gross;
}
