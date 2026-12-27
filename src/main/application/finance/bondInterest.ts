import type { BondTypeDto } from '@shared/contracts';

/**
 * Okresy odsetkowe obligacji oszczędnościowych według listów emisyjnych (tabela „Oferta” na obligacjeskarbowe.pl):
 * ROR i DOR wypłacają odsetki co miesiąc, COI co rok, OTS po 3 miesiącach; TOS i EDO doliczają je co rok do kapitału.
 */
type BondTerms = { periods: number; monthsPerPeriod: number; paysOut: boolean };
const BOND_TERMS: Record<BondTypeDto, BondTerms> = {
  OTS: { periods: 1, monthsPerPeriod: 3, paysOut: true },
  ROR: { periods: 12, monthsPerPeriod: 1, paysOut: true },
  DOR: { periods: 24, monthsPerPeriod: 1, paysOut: true },
  TOS: { periods: 3, monthsPerPeriod: 12, paysOut: false },
  COI: { periods: 4, monthsPerPeriod: 12, paysOut: true },
  EDO: { periods: 10, monthsPerPeriod: 12, paysOut: false }
};
export const bondTerms = (type: string): BondTerms => BOND_TERMS[type as BondTypeDto] ?? { periods: 1, monthsPerPeriod: 12, paysOut: true };

export type BondPeriod = { periodIndex: number; startDate: Date; endDate: Date; rateBps: number; isProjected: boolean };

const dayNumber = (date: Date): number => Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86_400_000);

/** Zakup 31. dnia miesiąca kończy okres ostatniego dnia krótszego miesiąca, a nie na początku następnego. */
export function addBondMonths(date: Date, months: number): Date {
  const out = new Date(date);
  out.setDate(1);
  out.setMonth(out.getMonth() + months);
  out.setDate(Math.min(date.getDate(), new Date(out.getFullYear(), out.getMonth() + 1, 0).getDate()));
  return out;
}

/** Okresy bez ogłoszonej stawki dostają ostatnią znaną (jako prognozę), żeby naliczanie nie stanęło na 0%. */
export function buildBondPeriods(type: string, purchaseDate: Date, ratesBps: number[]): BondPeriod[] {
  const { periods, monthsPerPeriod } = bondTerms(type);
  if (ratesBps.length === 0) return [];
  return Array.from({ length: periods }, (_, periodIndex) => ({
    periodIndex,
    startDate: addBondMonths(purchaseDate, periodIndex * monthsPerPeriod),
    endDate: addBondMonths(purchaseDate, (periodIndex + 1) * monthsPerPeriod),
    rateBps: ratesBps[periodIndex] ?? ratesBps[ratesBps.length - 1]!,
    isProjected: periodIndex >= ratesBps.length
  }));
}

export function bondPeriodIndexAt(type: string, purchaseDate: Date, at: Date): number {
  const { periods, monthsPerPeriod } = bondTerms(type);
  let index = 0;
  while (index < periods - 1 && dayNumber(addBondMonths(purchaseDate, (index + 1) * monthsPerPeriod)) <= dayNumber(at)) index++;
  return index;
}

export type BondValuation = { currentValue: bigint; projectedRedemptionValue: bigint; currentRateBps: number; paidInterest: bigint };

/**
 * Obligacja z wypłatą odsetek: jej wartość to nominał i odsetki bieżącego okresu. Wcześniejsze odsetki są już
 * na koncie właściciela, więc doliczanie ich tutaj zawyżałoby majątek.
 */
export function payoutBondValuation(type: string, nominal: bigint, purchaseDate: Date, valuationDate: Date, ratesBps: number[]): BondValuation {
  const { monthsPerPeriod } = bondTerms(type);
  const rateAt = (index: number): number => ratesBps[index] ?? ratesBps[ratesBps.length - 1] ?? 0;
  const interest = (index: number): bigint => nominal * BigInt(rateAt(index)) * BigInt(monthsPerPeriod) / 120_000n;
  const index = bondPeriodIndexAt(type, purchaseDate, valuationDate);
  const start = dayNumber(addBondMonths(purchaseDate, index * monthsPerPeriod));
  const length = Math.max(1, dayNumber(addBondMonths(purchaseDate, (index + 1) * monthsPerPeriod)) - start);
  const elapsed = Math.min(length, Math.max(0, dayNumber(valuationDate) - start));
  let paidInterest = 0n;
  for (let earlier = 0; earlier < index; earlier++) paidInterest += interest(earlier);
  return {
    currentValue: nominal + interest(index) * BigInt(elapsed) / BigInt(length),
    projectedRedemptionValue: nominal + interest(index),
    currentRateBps: rateAt(index),
    paidInterest
  };
}
