// Pomocnicze formatowanie i przycinanie serii używane przez wykresy. Przeniesione z App.tsx bez zmian.

export const QUANTITY_SCALE = 1_000_000n;
export const monthLabel = (month: string): string => {
  const match = month.match(/^(\d{4})-(\d{2})$/);
  const year = match?.[1];
  const monthNumber = match?.[2];
  return year && monthNumber ? `${monthNumber}'${year.slice(2)}` : month;
};
export const trimLeadingInactiveMonthlySeries = <T extends { month: string; incomeMinor?: string; expenseMinor?: string; cashflowMinor?: string; netWorthMinor?: string }>(rows: T[]): T[] => {
  const hasActivity = (row: T): boolean => BigInt(row.incomeMinor ?? '0') !== 0n || BigInt(row.expenseMinor ?? '0') !== 0n || BigInt(row.cashflowMinor ?? '0') !== 0n;
  const firstActivityIndex = rows.findIndex(hasActivity);
  const firstValueChangeIndex = rows.findIndex((row, index) => index > 0 && row.netWorthMinor !== undefined && row.netWorthMinor !== rows[index - 1]?.netWorthMinor);
  const candidateIndexes = [firstActivityIndex, firstValueChangeIndex].filter((index) => index >= 0);
  if (candidateIndexes.length > 0) return rows.slice(Math.min(...candidateIndexes));
  let lastNonZeroIndex = -1;
  for (let index = rows.length - 1; index >= 0; index--) {
    const row = rows[index]!;
    if (BigInt(row.netWorthMinor ?? row.incomeMinor ?? row.expenseMinor ?? row.cashflowMinor ?? '0') !== 0n) {
      lastNonZeroIndex = index;
      break;
    }
  }
  return lastNonZeroIndex >= 0 ? rows.slice(lastNonZeroIndex) : [];
};
export const quantityToScaled = (value: string): bigint => {
  const raw = value.trim().replace(',', '.');
  const sign = raw.startsWith('-') ? -1n : 1n;
  const normalized = raw.replace(/^[+-]/, '');
  const [wholeRaw, fractionRaw = ''] = normalized.split('.');
  const whole = wholeRaw ? BigInt(wholeRaw) : 0n;
  const fraction = (fractionRaw + '000000').slice(0, 6);
  return sign * (whole * QUANTITY_SCALE + BigInt(fraction || '0'));
};
export const formatChartMoney = (value: number, currency = 'PLN'): string => new Intl.NumberFormat('pl-PL', {
  style: 'currency',
  currency,
  minimumFractionDigits: Math.abs(value) >= 1000 ? 0 : 2,
  maximumFractionDigits: Math.abs(value) >= 1000 ? 0 : 2
}).format(value);

/** Kwota w groszach (napis) jako wartość na osi wykresu w złotych. */
export const minorToChartValue = (value?: string | null): number => Number(BigInt(value ?? '0')) / 100;
