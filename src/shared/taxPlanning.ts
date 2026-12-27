import { z } from 'zod';
import { dateOnly, taxYearInput } from './taxFunding';

export const amountInput = z.string().regex(/^\d{1,16}$/, 'Podaj nieujemną kwotę w groszach.');
export const annualTaxInput = z.object({
  personId: z.string().uuid(), taxYear: taxYearInput,
  incomeComplete: z.boolean(), noIncome: z.boolean(), scopeConfirmed: z.boolean(), jointConditionsConfirmed: z.boolean(),
  youthMode: z.enum(['AUTO', 'DISABLED']), qualifiedMandateConfirmed: z.boolean(),
  eligibleCostsMinor: amountInput.nullable(), deductibleSocialMinor: amountInput.nullable(),
  ikzeMinor: amountInput, ikzeConfirmed: z.boolean(),
  returnForm: z.enum(['AUTO', 'PIT36', 'PIT37']).default('AUTO'),
  domesticScaleConfirmed: z.boolean().default(false),
  exclusionsConfirmed: z.boolean().default(false),
  /** Odliczenia od dochodu: ulga internetowa (do 760 zł), darowizny (do 6% dochodu), inne (np. rehabilitacyjna, termomodernizacyjna). */
  internetMinor: amountInput.default('0'),
  donationsMinor: amountInput.default('0'),
  otherDeductionsMinor: amountInput.default('0'),
  deductionsConfirmed: z.boolean().default(false),
  /** Tylko za 2027: ulgę internetową pierwszy raz odliczono za 2026. Bez wartości domyślnej, żeby nie zmieniać odcisków wcześniejszych lat. */
  internetContinuation: z.boolean().optional()
});
export type AnnualTaxInput = z.infer<typeof annualTaxInput>;
export const annualDefaults = (personId: string, taxYear: number): AnnualTaxInput => ({ personId, taxYear, incomeComplete: false, noIncome: false, scopeConfirmed: false, jointConditionsConfirmed: false, youthMode: 'AUTO', qualifiedMandateConfirmed: false, eligibleCostsMinor: null, deductibleSocialMinor: null, ikzeMinor: '0', ikzeConfirmed: false, returnForm: 'AUTO', domesticScaleConfirmed: false, exclusionsConfirmed: false, internetMinor: '0', donationsMinor: '0', otherDeductionsMinor: '0', deductionsConfirmed: false });

export const fundingEventInput = z.object({
  id: z.string().uuid(), label: z.string().trim().min(1).max(120), date: dateOnly,
  kind: z.enum(['SOURCE', 'EXPENSE', 'SAVING']), sourceId: z.string().max(160).nullable(),
  amountMinor: amountInput, feesMinor: amountInput, withheldTaxMinor: amountInput,
  taxLaterMinor: amountInput, taxDueOn: dateOnly.nullable(), assumptionsConfirmed: z.boolean()
}).superRefine((v, ctx) => {
  const valid = [v.amountMinor, v.feesMinor, v.withheldTaxMinor, v.taxLaterMinor].every(a => /^\d{1,16}$/.test(a));
  if (!valid) return;
  if (BigInt(v.feesMinor) + BigInt(v.withheldTaxMinor) > BigInt(v.amountMinor)) ctx.addIssue({ code: 'custom', message: 'Opłaty i podatek potrącany od razu nie mogą przekroczyć wpływu.' });
  if (BigInt(v.taxLaterMinor) > 0n && (!v.taxDueOn || v.taxDueOn <= v.date)) ctx.addIssue({ code: 'custom', message: 'Termin przyszłego podatku musi być późniejszy niż operacja. Podatek płacony od razu wpisz w osobnym polu potrącenia.' });
  if (v.kind === 'SOURCE' && !v.sourceId) ctx.addIssue({ code: 'custom', message: 'Wybierz źródło finansowania.' });
  if (v.kind !== 'SOURCE' && (v.sourceId || v.feesMinor !== '0' || v.withheldTaxMinor !== '0' || v.taxLaterMinor !== '0')) ctx.addIssue({ code: 'custom', message: 'Opłaty i podatek dodaj do operacji źródła finansowania.' });
});
export const fundingPlanInput = z.object({
  name: z.string().trim().min(1).max(100), taxYear: taxYearInput, from: dateOnly, to: dateOnly,
  initialCashSourceIds: z.array(z.string().max(160)).max(100), reserveMinor: amountInput,
  monthlySurplusMinor: amountInput, surplusDay: z.number().int().min(1).max(28),
  events: z.array(fundingEventInput).max(200)
}).superRefine((v, ctx) => {
  if (v.from < '2000-01-01' || v.to > '2100-12-31') ctx.addIssue({ code: 'custom', message: 'Plan obsługuje daty z lat 2000–2100.' });
  if (v.to < v.from || Number(v.to.slice(0, 4)) - Number(v.from.slice(0, 4)) > 10) ctx.addIssue({ code: 'custom', message: 'Wybierz okres od początku do końca, nie dłuższy niż 10 lat.' });
  if (new Set(v.initialCashSourceIds).size !== v.initialCashSourceIds.length) ctx.addIssue({ code: 'custom', message: 'Źródło gotówki może wystąpić tylko raz.' });
  if (new Set(v.events.map(e => e.id)).size !== v.events.length) ctx.addIssue({ code: 'custom', message: 'Operacje muszą mieć różne identyfikatory.' });
  for (const e of v.events) if (e.date < v.from || e.date > v.to) ctx.addIssue({ code: 'custom', message: `Operacja „${e.label}” jest poza horyzontem planu.` });
});
export type FundingPlanInput = z.infer<typeof fundingPlanInput>;
export type FundingEventInput = z.infer<typeof fundingEventInput>;
export interface FundingSource { id: string; accountId: string | null; label: string; kind: 'CASH' | 'POSITION' | 'BOND' | 'PENSION'; valueMinor: string | null; priceDate: string | null; source: string | null; warnings: string[] }
