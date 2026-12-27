import { z } from 'zod';
import { dateOnly, taxYearInput } from './taxFunding';
import { amountInput } from './taxPlanning';

export const taxTradeEvidence = z.object({
  tradeId: z.string().min(1).max(160), taxDate: dateOnly, feeDate: dateOnly, grossMinor: amountInput,
  tradeFingerprint: z.string().regex(/^[a-f0-9]{64}$/).nullable().default(null),
  rate: z.string().regex(/^\d{1,5}(\.\d{1,8})?$/).refine(s => Number(s) > 0),
  rateDate: dateOnly, feeRate: z.string().regex(/^\d{1,5}(\.\d{1,8})?$/).refine(s => Number(s) > 0),
  feeRateDate: dateOnly, sequence: z.number().int().min(0).max(1000000), confirmed: z.boolean()
});
export const capitalLossInput = z.object({
  id: z.string().uuid(), personId: z.string().uuid(), year: taxYearInput,
  originalMinor: amountInput, usedBeforeMinor: amountInput, requestedMinor: amountInput,
  method: z.enum(['HALF', 'ONCE']), onceUsed: z.boolean(), confirmed: z.boolean()
}).superRefine((s, c) => {
  if (/^\d{1,16}$/.test(s.usedBeforeMinor) && /^\d{1,16}$/.test(s.originalMinor) && BigInt(s.usedBeforeMinor) > BigInt(s.originalMinor)) c.addIssue({ code: 'custom', message: 'Wykorzystana strata przekracza pierwotną stratę.' });
});
export const accountTaxEvidence = z.object({
  accountId: z.string().min(1).max(160), ownerId: z.string().uuid().nullable().default(null), taxTreatment: z.enum(['UNKNOWN', 'STANDARD', 'IKE', 'IKZE', 'PPK', 'OKI']).default('UNKNOWN'), complete: z.boolean(), fifoConfirmed: z.boolean(),
  noCorporateActions: z.boolean(), supportedInstruments: z.boolean(),
  pensionHistoryConfirmed: z.boolean(), pensionBasisMinor: amountInput,
  contributionYears: z.array(z.number().int().min(1900).max(2100)).max(150),
  halfContributionsFiveYears: z.boolean(), pensionRightsConfirmed: z.boolean(),
  noPpeTransfers: z.boolean(), institutionTermsConfirmed: z.boolean(),
  pensionMode: z.enum(['RETURN', 'RETIREMENT']).default('RETURN'),
  availableOn: dateOnly.nullable(), feesMinor: amountInput,
  bondTerms: z.array(z.object({ bondId: z.string().min(1), confirmed: z.boolean(),
    grossMinor: amountInput, principalMinor: amountInput, feeMinor: amountInput,
    taxableInterestMinor: amountInput, availableOn: dateOnly, document: z.string().trim().min(1).max(300)
  })).max(300)
});
/** Instrument wyłączony z wyliczenia PIT-38 — użytkownik rozlicza go osobno. */
export const excludedInstrumentInput = z.object({ accountId: z.string().min(1).max(160), instrumentId: z.string().min(1).max(160), label: z.string().max(200).default(''), reason: z.string().trim().max(300).default('') });
export const advancedTaxState = z.object({
  version: z.literal(1), year: taxYearInput,
  accounts: z.array(accountTaxEvidence).max(100), trades: z.array(taxTradeEvidence).max(10000),
  losses: z.array(capitalLossInput).max(100),
  annualCapitalComplete: z.boolean(), noOtherCapitalIncome: z.boolean(),
  capitalConfirmations: z.array(z.object({ personId: z.string().uuid(), complete: z.boolean(), noOther: z.boolean() })).max(2).default([]),
  excludedInstruments: z.array(excludedInstrumentInput).max(200).default([]),
  /** Kwoty roku wpisane ręcznie dla rachunku (np. z PIT-8C) — zastępują wyliczenie z transakcji tego rachunku. */
  accountYearOverrides: z.array(z.object({ accountId: z.string().min(1).max(160), year: taxYearInput, revenueMinor: amountInput, costsMinor: amountInput, note: z.string().trim().max(300).default('') })).max(100).default([])
}).superRefine((s, c) => {
  for (const ids of [s.accounts.map(a => a.accountId), s.trades.map(t => t.tradeId), s.losses.map(l => l.id)])
    if (new Set(ids).size !== ids.length) c.addIssue({ code: 'custom', message: 'Wpisy nie mogą mieć powtórzonych identyfikatorów.' });
  if (new Set(s.losses.map(l => `${l.personId}:${l.year}`)).size !== s.losses.length) c.addIssue({ code: 'custom', message: 'Stratę jednej osoby z danego roku wpisz raz, jako jedną kwotę z zeznania.' });
  if (new Set(s.capitalConfirmations.map(c => c.personId)).size !== s.capitalConfirmations.length) c.addIssue({ code: 'custom', message: 'Roczne potwierdzenie osoby może wystąpić tylko raz.' });
});
export type AdvancedTaxState = z.infer<typeof advancedTaxState>;
export type AccountTaxEvidence = z.infer<typeof accountTaxEvidence>;
export const emptyAdvanced = (year: number): AdvancedTaxState => ({ version: 1, year, accounts: [], trades: [], losses: [], annualCapitalComplete: false, noOtherCapitalIncome: false, capitalConfirmations: [], excludedInstruments: [], accountYearOverrides: [] });
export const defaultAccountEvidence = (accountId: string): AccountTaxEvidence => ({ accountId, ownerId: null, taxTreatment: 'UNKNOWN', complete: false, fifoConfirmed: false, noCorporateActions: false, supportedInstruments: false, pensionHistoryConfirmed: false, pensionBasisMinor: '0', contributionYears: [], halfContributionsFiveYears: false, pensionRightsConfirmed: false, noPpeTransfers: false, institutionTermsConfirmed: false, pensionMode: 'RETURN', availableOn: null, feesMinor: '0', bondTerms: [] });
/**
 * Suma wpłat na IKE/IKZE/PPK przepisana z zestawienia instytucji, na dzień `asOf`. Zapis wspólny dla wszystkich lat
 * (klucz `pension_statements_v1`) i niezależny od oświadczeń ewidencji PIT-38 (pensionHistoryConfirmed/pensionBasisMinor).
 */
export const pensionStatement = z.object({ contributionsMinor: amountInput, asOf: dateOnly });
export const pensionStatements = z.record(z.string().min(1).max(160), pensionStatement);
export type PensionStatement = z.infer<typeof pensionStatement>;
export const PENSION_STATEMENTS_KEY = 'pension_statements_v1';
export const automaticFundingInput =z.object({ year: taxYearInput, personId: z.string().uuid(),
  targetMinor: amountInput.refine(s => /^\d{1,16}$/.test(s) && BigInt(s) > 0n, 'Podaj dodatnią kwotę celu.'),
  reserveMinor: amountInput, neededOn: dateOnly,
  selectedSourceIds: z.array(z.string().min(1).max(160)).min(1).max(100),
  settlement: z.enum(['INDIVIDUAL', 'JOINT'])
}).refine(s => new Set(s.selectedSourceIds).size === s.selectedSourceIds.length, 'Źródło może wystąpić tylko raz.');
export type AutomaticFundingInput = z.infer<typeof automaticFundingInput>;

/** Przydział akcji bez zakupu (bonus dla akcjonariuszy, podział spółki, darowizna, spadek) — zapisywany jako transakcja w portfelu. */
export const corporateAcquisitionInput = z.object({
  year: taxYearInput, personId: z.string().uuid(), accountId: z.string().min(1).max(160), instrumentId: z.string().min(1).max(160),
  date: dateOnly, quantity: z.string().regex(/^\d{1,12}(\.\d{1,8})?$/).refine(s => Number(s) > 0, 'Podaj dodatnią ilość.'),
  costMinor: amountInput, kind: z.enum(['BONUS', 'SPINOFF', 'GIFT', 'INHERITANCE', 'OTHER'])
});
export type CorporateAcquisitionInput = z.infer<typeof corporateAcquisitionInput>;
