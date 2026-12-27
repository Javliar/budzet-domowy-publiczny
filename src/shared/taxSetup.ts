import { z } from 'zod';
import { dateOnly, personInput, taxYearInput } from './taxFunding';
import { journeyForm } from './taxJourney';

const ids = z.array(z.string().min(1).max(160)).max(5000, 'Wybierz najwyżej 5000 pozycji naraz.').refine(a => new Set(a).size === a.length, 'Nie wybieraj tej samej pozycji dwa razy.');
export const setupSteps = ['BASIC', 'FORMS', 'BANKS', 'REVIEW', 'INVESTMENTS', 'SUMMARY'] as const;
export const taxSetupState = z.object({
  revision: z.number().int().nonnegative().default(0),
  step: z.enum(setupSteps).default('BASIC'),
  primaryPersonId: z.string().uuid().nullable().default(null),
  spouseId: z.string().uuid().nullable().default(null),
  childrenCount: z.number().int().min(0).max(99).default(0),
  basicSaved: z.boolean().default(false),
  bankAccountIds: ids.default([]),
  transactionIds: ids.default([]),
  investmentAccountIds: ids.default([]),
  investmentsSaved: z.boolean().default(false),
  bankMode: z.enum(['BANK', 'DOCUMENTS', 'NONE']).default('BANK'),
  reviewFingerprint: z.string().max(64).nullable().default(null)
});
export type TaxSetupState = z.infer<typeof taxSetupState>;
export const emptyTaxSetup = () => taxSetupState.parse({});
const person = personInput.omit({ role: true });
export const saveTaxBasicsInput = z.object({
  year: taxYearInput, revision: z.number().int().nonnegative(),
  self: person, spouse: person.nullable(), childrenCount: z.number().int().min(0).max(99),
  marriageDate: dateOnly.nullable(), communityFrom: dateOnly.nullable(), communityTo: dateOnly.nullable()
}).refine(v => !v.spouse?.id || v.spouse.id !== v.self.id, 'Wybierz dwie różne osoby.');
export const saveTaxSetupInput = z.object({
  year: taxYearInput, revision: z.number().int().nonnegative(),
  step: z.enum(setupSteps),
  forms: z.array(journeyForm).min(1).max(3).refine(a => new Set(a).size === a.length).optional(),
  bankAccountIds: ids.optional(), transactionIds: ids.optional(), investmentAccountIds: ids.optional(),
  bankMode: z.enum(['BANK', 'DOCUMENTS', 'NONE']).optional(),
  confirmReview: z.string().length(64).optional()
});
export const taxBankQuery = z.object({
  year: taxYearInput, accountIds: ids, search: z.string().trim().max(160).default(''),
  page: z.number().int().min(0).max(100000).default(0), size: z.union([z.literal(10), z.literal(25), z.literal(50), z.literal(100)]).default(25)
});
export type SaveTaxBasicsInput = z.infer<typeof saveTaxBasicsInput>;
export type SaveTaxSetupInput = z.infer<typeof saveTaxSetupInput>;
export type TaxBankQuery = z.infer<typeof taxBankQuery>;

export function incomingTaxCandidate(row: { amountMinor: bigint; type: string; isInternalTransfer: boolean; counterAccountId: string | null }): boolean {
  return row.amountMinor > 0n && !row.isInternalTransfer && !row.counterAccountId && !['TRANSFER', 'CORRECTION'].includes(row.type);
}

export function sumTaxBankCurrencies(rows: Array<{ amountMinor: bigint; currency: string }>) {
  const totals = new Map<string, bigint>();
  for (const row of rows) totals.set(row.currency, (totals.get(row.currency) ?? 0n) + row.amountMinor);
  return [...totals].sort(([a], [b]) => a.localeCompare(b)).map(([currency, amount]) => ({ currency, amountMinor: amount.toString() }));
}
