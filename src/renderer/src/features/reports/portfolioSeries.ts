export type AccountSeriesRow = {
  period: string;
  currency?: string;
  accountValueMinor: string;
  netDepositsMinor: string;
  profitLossMinor: string;
  pln?: { accountValueMinor: string; netDepositsMinor: string; profitLossMinor: string } | null;
};

export type PeriodTotals = { period: string; accountValueMinor: bigint; netDepositsMinor: bigint; profitLossMinor: bigint };

/**
 * Sumuje serie wielu rachunków w okresach (dzień/tydzień/miesiąc/rok) w PLN.
 * Kwota w PLN pochodzi z pola `pln`; bez przeliczenia liczy się tylko seria w PLN, inne waluty dają 0.
 * Wynik posortowany rosnąco po okresie.
 */
export function sumAccountSeriesByPeriod(rows: readonly AccountSeriesRow[]): PeriodTotals[] {
  const grouped = new Map<string, { accountValueMinor: bigint; netDepositsMinor: bigint; profitLossMinor: bigint }>();
  rows.forEach((row) => {
    const current = grouped.get(row.period) ?? { accountValueMinor: 0n, netDepositsMinor: 0n, profitLossMinor: 0n };
    current.accountValueMinor += BigInt(row.pln?.accountValueMinor ?? (row.currency === 'PLN' ? row.accountValueMinor : '0'));
    current.netDepositsMinor += BigInt(row.pln?.netDepositsMinor ?? (row.currency === 'PLN' ? row.netDepositsMinor : '0'));
    current.profitLossMinor += BigInt(row.pln?.profitLossMinor ?? (row.currency === 'PLN' ? row.profitLossMinor : '0'));
    grouped.set(row.period, current);
  });
  return Array.from(grouped.entries()).sort(([a], [b]) => a.localeCompare(b)).map(([period, values]) => ({ period, ...values }));
}
