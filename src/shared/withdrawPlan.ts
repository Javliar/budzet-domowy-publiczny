// Planer „co jeśli” wypłat z IKE/IKZE na tle skali PIT: ile podatku i jak przesuwa się podstawa (indywidualnie i wspólnie).
import { ACCOUNT_TAX_RULES_2026, ikeEarlyReturn } from './accountTaxRules';
import { PIT_SCALE_2026, jointScaleTax, scaleTax } from './pitScale';

export type PlanAccount = { accountId: string; name: string; treatment: 'IKE' | 'IKZE'; valueMinor: string; contributionsMinor: string | null };
export type PlanInput = {
  baseMinor: bigint; pairBaseMinor: bigint | null; age: number | null;
  accounts: PlanAccount[]; takeMinor: Record<string, bigint>; ikzeTopUpMinor: bigint; extraIncomeMinor: bigint;
};

const max0 = (n: bigint) => (n > 0n ? n : 0n);
const clamp = (n: bigint, hi: bigint) => (n < 0n ? 0n : n > hi ? hi : n);

export function withdrawPlan(input: PlanInput) {
  const ikzeToScale = input.age === null || input.age < 65;
  const amountOf = (a: PlanAccount) => clamp(input.takeMinor[a.accountId] ?? 0n, BigInt(a.valueMinor));
  const ikzeTaken = input.accounts.filter(a => a.treatment === 'IKZE').reduce((n, a) => n + amountOf(a), 0n);
  const otherDelta = input.extraIncomeMinor - input.ikzeTopUpMinor;
  const baseWithoutIkze = max0(input.baseMinor + otherDelta);
  const after = max0(input.baseMinor + otherDelta + (ikzeToScale ? ikzeTaken : 0n));
  const pairWithoutIkze = input.pairBaseMinor === null ? null : max0(input.pairBaseMinor + otherDelta);
  const pairAfter = input.pairBaseMinor === null ? null : max0(input.pairBaseMinor + otherDelta + (ikzeToScale ? ikzeTaken : 0n));
  const ike = input.accounts.filter(a => a.treatment === 'IKE' && amountOf(a) > 0n).map(a => {
    const amount = amountOf(a);
    const tax = ikeEarlyReturn({ valueMinor: BigInt(a.valueMinor), contributionsMinor: a.contributionsMinor === null ? null : BigInt(a.contributionsMinor), amountMinor: amount, age: input.age }).taxMinor;
    return { accountId: a.accountId, name: a.name, amountMinor: amount, taxMinor: tax === null ? null : BigInt(tax) };
  });
  const ikeTax = ike.reduce((n, l) => n + (l.taxMinor ?? 0n), 0n);
  const ikzeTaxIndividual = ikzeTaken === 0n ? 0n : ikzeToScale ? scaleTax(after) - scaleTax(baseWithoutIkze) : (ikzeTaken * BigInt(ACCOUNT_TAX_RULES_2026.ikzeRetirementRateBps) / 10000n + 50n) / 100n * 100n;
  const ikzeTaxJoint = ikzeTaken === 0n || !ikzeToScale || pairAfter === null || pairWithoutIkze === null ? null : jointScaleTax(pairAfter) - jointScaleTax(pairWithoutIkze);
  const totalTaken = ike.reduce((n, l) => n + l.amountMinor, 0n) + ikzeTaken;
  return {
    ikzeToScale, after, pairAfter, ike, ikeTax, ikeUnknown: ike.some(l => l.taxMinor === null),
    ikzeTaken, ikzeTaxIndividual, ikzeTaxJoint, totalTaken,
    totalTaxIndividual: ikeTax + ikzeTaxIndividual, totalTaxJoint: ikzeTaxJoint === null ? null : ikeTax + ikzeTaxJoint,
    /** Ile dochodu według skali mieści się jeszcze przed progiem 32% (bez wypłat z IKZE). */
    roomTo32Minor: max0(PIT_SCALE_2026.thresholdMinor - baseWithoutIkze),
    partialIkze: ikzeToScale && input.accounts.some(a => a.treatment === 'IKZE' && amountOf(a) > 0n && amountOf(a) < BigInt(a.valueMinor))
  };
}
