import type { MoneyDto } from '@shared/types/dto';

export type SavingsClassRow = { classKey: string; name: string; value: MoneyDto; contribution?: MoneyDto; unrealized?: MoneyDto };

/**
 * Wynik klas aktywów. `profit` to wartość minus wpłaty, więc w portfelu zawiera też sprzedane pozycje, dywidendy i opłaty;
 * `unrealized` to sam wynik otwartych pozycji, taki jak w Portfelu. Bez osobnej kwoty (obligacje, lokaty) oba są równe.
 */
export function withSavingsResults(rows: readonly SavingsClassRow[]) {
  const total = rows.reduce((sum, item) => sum + BigInt(item.value.amountMinor), 0n);
  return rows.map((item) => {
    const contribution = item.contribution ?? item.value;
    const profit = { amountMinor: (BigInt(item.value.amountMinor) - BigInt(contribution.amountMinor)).toString(), currency: item.value.currency };
    return {
      ...item,
      contribution,
      profit,
      unrealized: item.unrealized ?? profit,
      sharePct: total === 0n ? 0 : Number(BigInt(item.value.amountMinor)) / Number(total) * 100
    };
  });
}
