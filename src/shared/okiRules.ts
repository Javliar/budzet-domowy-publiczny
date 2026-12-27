/**
 * OKI: grupy aktywów i parametry roku (ustawa o osobistych kontach inwestycyjnych, Dz.U. 2026 poz. 1098).
 * - art. 25: stawka = 19% stopy referencyjnej NBP z 31 października poprzedniego roku, najmniej 0,1%, w dół do 0,01%;
 * - art. 26 ust. 1: kwota wolna tylko dla wskazanych aktywów (grupy SAVINGS i QUALIFIED), reszta bez zwolnienia;
 * - art. 43 i 44: w 2027 r. stawka 0,85%; kwoty wolne rosną ze wskaźnikiem cen dopiero od 2030 r.
 */
import { z } from 'zod';
import { okiRateBps } from './accountTaxRules';
import type { InstrumentTypeDto } from './types/dto';

export const OKI_ASSET_GROUPS_KEY = 'oki_asset_groups_v1';
export const OKI_YEAR_PARAMS_KEY = 'oki_year_params_v1';
export const OKI_EXEMPTION_INDEXED_FROM = 2030;
const MIN_RATE_BPS = 10;

export const okiAssetGroup = z.enum(['SAVINGS', 'QUALIFIED', 'EXCLUDED']);
/** SAVINGS: art. 26 ust. 1 pkt 1; QUALIFIED: pkt 2; EXCLUDED: bez zwolnienia. */
export type OkiAssetGroup = z.infer<typeof okiAssetGroup>;
/** UNKNOWN: aplikacja nie umie rozstrzygnąć, decyduje dokument funduszu lub emisji. */
export type OkiGroup = OkiAssetGroup | 'UNKNOWN';
export type OkiGroupAmounts = Record<OkiGroup, bigint>;
export const okiAssetGroups = z.record(z.string().min(1).max(160), okiAssetGroup);
export type OkiAssetGroups = z.infer<typeof okiAssetGroups>;

const minor = z.string().regex(/^\d{1,15}$/);
export const okiYearParams = z.object({
  /** Stawka z obwieszczenia w Monitorze Polskim (w setnych procenta). */
  officialRateBps: z.number().int().min(MIN_RATE_BPS).max(1000).nullable().default(null),
  /** Stopa referencyjna NBP z 31 października poprzedniego roku (w setnych procenta). */
  referenceRateBps: z.number().int().min(0).max(5000).nullable().default(null),
  exemptionMinor: minor.nullable().default(null),
  savingsExemptionMinor: minor.nullable().default(null)
}).refine(p => p.exemptionMinor === null || p.savingsExemptionMinor === null || BigInt(p.savingsExemptionMinor) <= BigInt(p.exemptionMinor), 'Kwota wolna dla aktywów oszczędnościowych nie może być wyższa od łącznej.');
export type OkiYearParams = z.infer<typeof okiYearParams>;
export const okiYearParamsMap = z.record(z.string().regex(/^\d{4}$/), okiYearParams);

/** Art. 25 ust. 1. Liczby całkowite, bo zaokrąglenie „w dół” na ułamkach dziesiętnych gubi 0,01%. */
export const okiRateFromReference = (referenceRateBps: number): number => Math.max(MIN_RATE_BPS, Math.floor(referenceRateBps * 19 / 100));

export type OkiRate = { rateBps: number | null; source: 'ACT' | 'OFFICIAL' | 'REFERENCE' | 'UNKNOWN'; warning: string | null };
export function okiRateForYear(year: number, params: OkiYearParams | null): OkiRate {
  const act = okiRateBps(year);
  if (act !== null) return { rateBps: act, source: 'ACT', warning: null };
  const computed = params?.referenceRateBps == null ? null : okiRateFromReference(params.referenceRateBps);
  if (params?.officialRateBps != null) {
    const differs = computed !== null && computed !== params.officialRateBps;
    return { rateBps: params.officialRateBps, source: 'OFFICIAL', warning: differs ? 'Wpisana stawka nie zgadza się ze stopą NBP. Sprawdź obie liczby w Monitorze Polskim i na stronie NBP.' : null };
  }
  if (computed !== null) return { rateBps: computed, source: 'REFERENCE', warning: 'Stawka wyliczona ze stopy NBP. Potwierdź ją w obwieszczeniu z Monitora Polskiego (do 30 listopada).' };
  return { rateBps: null, source: 'UNKNOWN', warning: `Stawki na ${year} r. jeszcze nie znamy: zależy od stopy referencyjnej NBP z 31 października ${year - 1} r. Podatku nie liczymy, dopóki jej nie wpiszesz.` };
}

/**
 * Gdy użytkownik nie wskazał grupy. Akcje: liczy się waluta kapitału zakładowego spółki, a nie giełda, dlatego
 * najpierw patrzymy na kraj z ISIN (np. zagraniczna spółka notowana w Warszawie nie ma kwoty wolnej).
 */
export function defaultOkiGroup(asset: { type?: InstrumentTypeDto; ticker: string; isin?: string | null; accountType: string }): OkiGroup {
  if (asset.type === 'CRYPTO') return 'EXCLUDED';
  if (asset.type === 'STOCK') return (asset.isin ? /^PL/i.test(asset.isin) : /\.(PL|WA|WSE)$/i.test(asset.ticker)) ? 'QUALIFIED' : 'EXCLUDED';
  return isSavingsAccount(asset.accountType) ? 'SAVINGS' : 'UNKNOWN';
}

/** Konto oszczędnościowe (lokata) albo obligacyjne (oszczędnościowe obligacje skarbowe). */
export const isSavingsAccount = (accountType: string): boolean => accountType === 'SAVINGS' || accountType === 'BOND';
export const okiCashKey = (currency: string) => `cash:${currency}`;
/** Gotówka w złotych na rachunku pieniężnym: pkt 2 lit. h, a przy obligacjach skarbowych i lokacie: pkt 1. Waluta obca bez zwolnienia. */
export const okiCashGroup = (currency: string, accountType: string): OkiAssetGroup =>
  currency !== 'PLN' ? 'EXCLUDED' : isSavingsAccount(accountType) ? 'SAVINGS' : 'QUALIFIED';

export const emptyOkiAmounts = (): OkiGroupAmounts => ({ SAVINGS: 0n, QUALIFIED: 0n, EXCLUDED: 0n, UNKNOWN: 0n });

/** Dzieli kwotę w proporcji `weights`; reszta z zaokrągleń trafia do największej grupy, żeby suma się zgadzała. */
export function splitByGroups(total: bigint, weights: OkiGroupAmounts): OkiGroupAmounts {
  const groups = Object.keys(weights) as OkiGroup[];
  const sum = groups.reduce((n, g) => n + weights[g], 0n);
  if (sum <= 0n) return { ...emptyOkiAmounts(), UNKNOWN: total };
  const out = emptyOkiAmounts();
  for (const g of groups) out[g] = total * weights[g] / sum;
  const largest = groups.reduce((a, b) => (weights[b] > weights[a] ? b : a));
  out[largest] += total - groups.reduce((n, g) => n + out[g], 0n);
  return out;
}

/**
 * Wpłaty doliczane do sumy wycen (art. 23 ust. 2 i 4): tylko z dni, w których była też wypłata,
 * i tylko do jej wysokości. Dzień z samymi wpłatami nic nie dodaje, bo pieniądze są już w wycenie na koniec dnia.
 */
export function okiSameDayDeposits(ops: Array<{ day: string; amountMinor: bigint }>): bigint {
  const days = new Map<string, { in: bigint; out: bigint }>();
  for (const o of ops) {
    const d = days.get(o.day) ?? { in: 0n, out: 0n };
    if (o.amountMinor >= 0n) d.in += o.amountMinor; else d.out -= o.amountMinor;
    days.set(o.day, d);
  }
  return [...days.values()].reduce((n, d) => n + (d.in < d.out ? d.in : d.out), 0n);
}
