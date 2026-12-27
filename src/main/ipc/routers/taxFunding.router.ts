import { TRPCError } from '@trpc/server';
import { withUndoPoint } from '../undoPoint';
import { z } from 'zod';
import { okiAssetGroup, okiYearParams } from '@shared/okiRules';
import { householdInput, personInput, accountTaxInput, incomeInput, taxYearInput } from '@shared/taxFunding';
import { annualTaxInput, fundingPlanInput, amountInput } from '@shared/taxPlanning';
import { advancedTaxState, automaticFundingInput, corporateAcquisitionInput } from '@shared/taxAdvanced';
import { dateOnly } from '@shared/taxFunding';
import { journeyUpdate } from '@shared/taxJourney';
import { salaryForecastSave } from '@shared/salaryForecast';
import { saveTaxBasicsInput, saveTaxSetupInput, taxBankQuery } from '@shared/taxSetup';
import { userErrorMessage, diagnosticCode } from '@main/infrastructure/security/diagnostics';
import { protectedProcedure, router } from '../trpc';

async function safe<T>(work: () => Promise<T>): Promise<T> {
  try { return await work(); }
  catch (error) {
    console.error('[taxFunding]', diagnosticCode(error));
    const message = error instanceof z.ZodError ? error.issues[0]?.message ?? 'Sprawdź podane dane.' : userErrorMessage(error);
    throw new TRPCError({ code: 'BAD_REQUEST', message });
  }
}

export const taxFundingRouter = router({
  portfolioCapitalPreview: protectedProcedure.input(z.object({ year: taxYearInput, personId: z.string().uuid(), accountIds: z.array(z.string().min(1).max(160)).max(100), selections: z.array(z.object({ id: z.string().min(1).max(350), quantity: z.string().regex(/^\d{1,20}(\.\d{1,8})?$/), feesMinor: amountInput })).max(100).default([]) })).query(({ ctx, input }) => safe(() => ctx.taxFunding.advanced.portfolioPreview(input.year, input.personId, input.accountIds, input.selections))),
  setup: protectedProcedure.input(z.object({ year: taxYearInput })).query(({ ctx, input }) => safe(() => ctx.taxFunding.setup.context(input.year))),
  saveSetupBasics: protectedProcedure.input(saveTaxBasicsInput).mutation(({ ctx, input }) => safe(() => ctx.taxFunding.setup.saveBasics(input))),
  saveSetup: protectedProcedure.input(saveTaxSetupInput).mutation(({ ctx, input }) => safe(() => ctx.taxFunding.setup.save(input))),
  bankIncomeCandidates: protectedProcedure.input(taxBankQuery).query(({ ctx, input }) => safe(() => ctx.taxFunding.setup.bankTransactions(input))),
  journey: protectedProcedure.input(z.object({ year: taxYearInput })).query(({ ctx, input }) => safe(() => ctx.taxFunding.journey(input.year))),
  updateJourney: protectedProcedure.input(journeyUpdate).mutation(({ ctx, input }) => safe(() => ctx.taxFunding.updateJourney(input))),
  advancedContext: protectedProcedure.input(z.object({ year: taxYearInput })).query(({ ctx, input }) => safe(() => ctx.taxFunding.advanced.context(input.year))),
  saveAdvanced: protectedProcedure.input(advancedTaxState).mutation(({ ctx, input }) => safe(() => ctx.taxFunding.advanced.save(input))),
  savePensionContributions: protectedProcedure.input(z.object({ year: taxYearInput, accountId: z.string().min(1).max(160), contributionsMinor: amountInput.nullable() })).mutation(({ ctx, input }) => safe(() => ctx.taxFunding.advanced.savePensionContributions(input.year, input.accountId, input.contributionsMinor))),
  missingAcquisitions: protectedProcedure.input(z.object({ year: taxYearInput, personId: z.string().uuid() })).query(({ ctx, input }) => safe(() => ctx.taxFunding.advanced.missingAcquisitions(input.year, input.personId))),
  addCorporateAcquisition: protectedProcedure.input(corporateAcquisitionInput).mutation(({ ctx, input }) => safe(() => ctx.taxFunding.advanced.addCorporateAcquisition(input))),
  lossSuggestions: protectedProcedure.input(z.object({ year: taxYearInput, personId: z.string().uuid() })).query(({ ctx, input }) => safe(() => ctx.taxFunding.advanced.lossSuggestions(input.year, input.personId))),
  yearSalesPreview: protectedProcedure.input(z.object({ year: taxYearInput, personId: z.string().uuid() })).query(({ ctx, input }) => safe(() => ctx.taxFunding.advanced.yearSalesPreview(input.year, input.personId))),
  capitalReport: protectedProcedure.input(z.object({ year: taxYearInput, personId: z.string().uuid() })).query(({ ctx, input }) => safe(() => ctx.taxFunding.advanced.report(input.year, input.personId))),
  ikzeDeposits: protectedProcedure.input(z.object({ year: taxYearInput, personId: z.string().uuid() })).query(({ ctx, input }) => safe(() => ctx.taxFunding.ikzeDeposits(input.year, input.personId))),
  accountTaxBreakdown: protectedProcedure.input(z.object({ year: taxYearInput, personId: z.string().uuid() })).query(({ ctx, input }) => safe(() => ctx.taxFunding.accountTaxBreakdown(input.year, input.personId))),
  saveOkiAssetGroup: protectedProcedure.input(z.object({ instrumentId: z.string().min(1).max(160), group: okiAssetGroup.nullable() })).mutation(({ ctx, input }) => safe(() => ctx.taxFunding.saveOkiAssetGroup(input.instrumentId, input.group))),
  saveOkiYearParams: protectedProcedure.input(z.object({ year: taxYearInput, params: okiYearParams })).mutation(({ ctx, input }) => safe(() => ctx.taxFunding.saveOkiYearParams(input.year, input.params))),
  prepareImportedTrades: protectedProcedure.input(z.object({ year: taxYearInput, personId: z.string().uuid() })).mutation(({ ctx, input }) => safe(() => ctx.taxFunding.advanced.prepareImportedTrades(input.year, input.personId))),
  prepareTaxTrade: protectedProcedure.input(z.object({ year: taxYearInput, tradeId: z.string().min(1).max(160), taxDate: dateOnly, feeDate: dateOnly, sequence: z.number().int().min(0).max(1000000) })).mutation(({ ctx, input }) => safe(() => ctx.taxFunding.advanced.prepareTrade(input.year, input.tradeId, input.taxDate, input.feeDate, input.sequence))),
  automaticFunding: protectedProcedure.input(automaticFundingInput).mutation(({ ctx, input }) => safe(() => ctx.taxFunding.advanced.automatic(input))),
  previewAutomatic: protectedProcedure.input(z.object({ input: automaticFundingInput, variantIndex: z.number().int().min(0).max(2) })).mutation(({ ctx, input }) => safe(() => ctx.taxFunding.previewAutomatic(input.input, input.variantIndex))),
  quotePension: protectedProcedure.input(z.object({ year: taxYearInput, sourceId: z.string().min(1).max(160), mode: z.enum(['RETURN', 'PARTIAL', 'RETIREMENT', 'TRANSFER']), amountMinor: amountInput, on: dateOnly })).mutation(({ ctx, input }) => safe(() => ctx.taxFunding.advanced.quotePension(input.year, input.sourceId, input.mode, input.amountMinor, input.on))),
  taxReport: protectedProcedure.input(z.object({ year: taxYearInput })).query(({ ctx, input }) => safe(() => ctx.taxFunding.taxReport(input.year))),
  saveAnnual: protectedProcedure.input(annualTaxInput).mutation(({ ctx, input }) => safe(() => ctx.taxFunding.saveAnnual(input))),
  fundingSources: protectedProcedure.query(({ ctx }) => safe(() => ctx.taxFunding.fundingSources())),
  previewScenario: protectedProcedure.input(fundingPlanInput).mutation(({ ctx, input }) => safe(() => ctx.taxFunding.previewScenario(input))),
  saveScenario: protectedProcedure.input(z.object({ previewId: z.string().uuid() })).mutation(({ ctx, input }) => safe(() => ctx.taxFunding.saveScenario(input.previewId))),
  duplicateScenario: protectedProcedure.input(z.object({ id: z.string().uuid() })).mutation(({ ctx, input }) => safe(() => ctx.taxFunding.duplicateScenario(input.id))),
  scenarios: protectedProcedure.input(z.object({ page: z.number().int().min(0).max(1000000), size: z.number().int().min(1).max(100) })).query(({ ctx, input }) => safe(async () => ({ items: await ctx.taxFunding.listScenarios(input.page, input.size), total: await ctx.taxFunding.scenarioCount() }))),
  deleteScenario: protectedProcedure.input(z.object({ id: z.string().uuid() })).mutation(({ ctx, input }) => safe(() => withUndoPoint(ctx, 'Usunięcie scenariusza podatkowego', () => ctx.taxFunding.deleteScenario(input.id)))),
  overview: protectedProcedure.input(z.object({ year: taxYearInput })).query(({ ctx, input }) => safe(() => ctx.taxFunding.overview(input.year))),
  saveHousehold: protectedProcedure.input(householdInput).mutation(({ ctx, input }) => safe(() => ctx.taxFunding.saveHousehold(input))),
  savePerson: protectedProcedure.input(personInput).mutation(({ ctx, input }) => safe(() => ctx.taxFunding.savePerson(input))),
  deletePerson: protectedProcedure.input(z.object({ id: z.string().uuid(), confirmation: z.literal('Usuń osobę') })).mutation(({ ctx, input }) => safe(() => withUndoPoint(ctx, 'Usunięcie osoby', () => ctx.taxFunding.deletePerson(input.id, input.confirmation)))),
  saveAccount: protectedProcedure.input(accountTaxInput).mutation(({ ctx, input }) => safe(() => ctx.taxFunding.saveAccount(input))),
  resetYear: protectedProcedure.input(z.object({ year: taxYearInput, confirm: z.literal('ZACZNIJ OD NOWA') })).mutation(({ ctx, input }) => safe(() => withUndoPoint(ctx, `Podatki ${input.year}: zacznij od nowa`, () => ctx.taxFunding.resetYear(input.year), () => true, 'MAJOR'))),
  salaryForecasts: protectedProcedure.input(z.object({ year: taxYearInput })).query(({ ctx, input }) => safe(() => ctx.taxFunding.salaryForecasts(input.year))),
  saveSalaryForecast: protectedProcedure.input(salaryForecastSave).mutation(({ ctx, input }) => safe(() => ctx.taxFunding.saveSalaryForecast(input))),
  deleteSalaryForecast: protectedProcedure.input(z.object({ year: taxYearInput, id: z.string().uuid() })).mutation(({ ctx, input }) => safe(() => withUndoPoint(ctx, 'Usunięcie prognozy wynagrodzenia', () => ctx.taxFunding.deleteSalaryForecast(input.year, input.id)))),
  saveIncome: protectedProcedure.input(incomeInput).mutation(({ ctx, input }) => safe(() => ctx.taxFunding.saveIncome(input))),
  deleteIncome: protectedProcedure.input(z.object({ id: z.string().uuid() })).mutation(({ ctx, input }) => safe(() => withUndoPoint(ctx, 'Usunięcie przychodu (podatki)', () => ctx.taxFunding.deleteIncome(input.id))))
});
