// Podsumowanie raportu transakcji: wybór miesięcy z filtra i liczby z kafli (przychody, wydatki, oszczędności).
// Przeniesione z App.tsx bez zmian obliczeń.

export type ReportMonthRow = { month: string; incomeMinor?: string; expenseMinor?: string; cashflowMinor?: string };

/** Wartość bezwzględna kwoty w groszach zapisanej jako napis (brak wartości = 0). */
export function absMinorString(value?: string | null): string {
  const minor = BigInt(value ?? '0');
  return (minor < 0n ? -minor : minor).toString();
}

/** Zostawia miesiące (RRRR-MM) pasujące do wybranego roku i miesiąca; 'ALL' nie filtruje. */
export function filterMonthlyRowsByPeriod<T extends { month: string }>(rows: readonly T[], year: number | 'ALL', month: number | 'ALL'): T[] {
  return rows.filter((row) => {
    const [yearRaw, monthRaw] = row.month.split('-');
    if (year !== 'ALL' && Number(yearRaw) !== year) return false;
    if (month !== 'ALL' && Number(monthRaw) !== month) return false;
    return true;
  });
}

/** Kafle raportu liczone z ostatniego miesiąca w zakresie. Stopa oszczędności = oszczędności / przychody (0 przy braku przychodów). */
export function summarizeLatestMonth<T extends ReportMonthRow>(rows: readonly T[]) {
  const currentMonth = rows[rows.length - 1] ?? null;
  const incomeMinor = currentMonth?.incomeMinor ?? '0';
  const expenseMinor = absMinorString(currentMonth?.expenseMinor);
  const savingsMinor = currentMonth?.cashflowMinor ?? '0';
  const income = BigInt(incomeMinor);
  const savingsRatePct = income === 0n ? 0 : Number(BigInt(savingsMinor)) / Number(income) * 100;
  return { currentMonth, incomeMinor, expenseMinor, savingsMinor, savingsRatePct };
}

/**
 * Zmiana względem poprzedniego miesiąca dla ostatniego miesiąca z ruchem (przychód, wydatek lub saldo ≠ 0).
 * Zmiany przychodów i wydatków w %, zmiana stopy oszczędności w punktach procentowych; null, gdy brak porównania.
 */
export function compareLatestActiveMonth(rows: readonly { month: string; incomeMinor: string; expenseMinor: string; cashflowMinor: string }[]) {
  const series = rows;
  if (series.length === 0) return null;
  let idx = series.length - 1;
  for (let i = series.length - 1; i >= 0; i--) {
    const row = series[i];
    if (row && (row.incomeMinor !== '0' || row.expenseMinor !== '0' || row.cashflowMinor !== '0')) { idx = i; break; }
  }
  const current = series[idx];
  if (!current) return null;
  const previous = idx > 0 ? series[idx - 1] : null;
  const pctDelta = (cur: bigint, prev: bigint | null): number | null => (prev === null || prev === 0n ? null : (Number(cur - prev) / Math.abs(Number(prev))) * 100);
  const rateOf = (income: bigint, savings: bigint): number => (income === 0n ? 0 : (Number(savings) / Number(income)) * 100);
  const incomeCur = BigInt(current.incomeMinor);
  const incomePrev = previous ? BigInt(previous.incomeMinor) : null;
  const expenseCur = BigInt(absMinorString(current.expenseMinor));
  const expensePrev = previous ? BigInt(absMinorString(previous.expenseMinor)) : null;
  const savingsCur = BigInt(current.cashflowMinor);
  const savingsPrev = previous ? BigInt(previous.cashflowMinor) : null;
  return {
    incomeDeltaPct: pctDelta(incomeCur, incomePrev),
    expenseDeltaPct: pctDelta(expenseCur, expensePrev),
    savingsRateDeltaPct: previous && incomePrev !== null && savingsPrev !== null ? rateOf(incomeCur, savingsCur) - rateOf(incomePrev, savingsPrev) : null
  };
}
