// Skala PIT obowiązująca w 2026 i 2027 (PIT-36/37) bez zależności od Node — do wizualizacji progów w interfejsie.
// Wartości muszą być zgodne z PIT_2026 i PIT_2027 w main/application/taxFunding/taxRules.ts (pilnuje test).
export const PIT_SCALE_2026 = { thresholdMinor: 12000000n, reductionMinor: 360000n, lowerRateBps: 1200n, upperRateBps: 3200n } as const;
/** Dochód, do którego podatek wynosi 0 (kwota zmniejszająca / stawka niższa) — 30 000 zł. */
export const PIT_FREE_AMOUNT_MINOR = PIT_SCALE_2026.reductionMinor * 10000n / PIT_SCALE_2026.lowerRateBps;

const max0 = (n: bigint) => (n > 0n ? n : 0n);
const roundZloty = (minor: bigint) => (minor + 50n) / 100n * 100n;

export function scaleTax(baseMinor: bigint): bigint {
  const s = PIT_SCALE_2026, base = roundZloty(max0(baseMinor));
  const lower = base < s.thresholdMinor ? base : s.thresholdMinor;
  return max0(lower * s.lowerRateBps / 10000n + max0(base - s.thresholdMinor) * s.upperRateBps / 10000n - s.reductionMinor);
}
/** Podatek wspólny małżonków: 2 × podatek od połowy łącznej podstawy. */
export function jointScaleTax(pairBaseMinor: bigint): bigint {
  const half = (max0(pairBaseMinor) + 100n) / 200n * 100n;
  return roundZloty(scaleTax(half) * 2n);
}
/** Stawka krańcowa dla danej podstawy (0, 12 lub 32 %). */
export function marginalRate(baseMinor: bigint): 0 | 12 | 32 {
  return baseMinor > PIT_SCALE_2026.thresholdMinor ? 32 : baseMinor > PIT_FREE_AMOUNT_MINOR ? 12 : 0;
}
