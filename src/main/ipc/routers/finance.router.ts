import { TRPCError } from '@trpc/server';
import { withUndoPoint } from '../undoPoint';
import { app, dialog } from 'electron';
import { z } from 'zod';
import { protectedProcedure as publicProcedure, router } from '../trpc';
import { REFRESH_REPORT_LIMIT } from '@shared/refresh/refreshIssues';
import { diagnosticCode, userErrorMessage } from '@main/infrastructure/security/diagnostics';
import { warsawToday } from '@shared/warsawToday';

const categoryKind = z.enum(['INCOME', 'EXPENSE', 'TRANSFER']);
const transactionType = z.enum(['INCOME', 'EXPENSE', 'TRANSFER', 'CORRECTION']);
const instrumentType = z.enum(['STOCK', 'ETF', 'FUND', 'BOND_MARKET', 'CRYPTO', 'OTHER']);
const tradeSide = z.enum(['BUY', 'SELL']);
const bondType = z.enum(['OTS', 'ROR', 'DOR', 'TOS', 'COI', 'EDO']);
const indexation = z.enum(['NONE', 'CPI', 'REFERENCE_RATE']);
const interestHandling = z.enum(['PAYOUT', 'CAPITALIZED']);
const payoutFrequency = z.enum(['AT_MATURITY', 'MONTHLY', 'ANNUAL']);
const bankInstitution = z.enum(['PKO_BP','PEKAO','MBANK','SANTANDER','BNP_PARIBAS','CITI_HANDLOWY','REVOLUT','NEST_BANK','VELO_BANK','ING','MILLENNIUM','CUSTOM']);
const importFormat = z.enum(['CSV', 'XLSX']);
const currency = z.string().regex(/^[A-Z]{3}$/);
const customAssetType = z.enum(['REAL_ESTATE', 'PRECIOUS_METAL', 'DEPOSIT', 'CASH_OUTSIDE_BANK', 'PRIVATE_LOAN', 'OTHER']);
const liabilityType = z.enum(['MORTGAGE', 'CREDIT_CARD', 'LOAN', 'LEASING', 'OTHER']);
const financialGoalType = z.enum(['EMERGENCY_FUND', 'SAVING', 'INVESTMENT_LIMIT', 'DEBT_PAYDOWN', 'OTHER']);
const depositCapitalization = z.enum(['END', 'MONTHLY', 'QUARTERLY', 'YEARLY']);
const savingsContributionSource = z.enum(['USER', 'EMPLOYER']);
const backupScheduleFrequency = z.enum(['DISABLED', 'WEEKLY', 'MONTHLY']);
const backupRetention = z.object({ mode: z.enum(['OFF', 'KEEP_LAST', 'MAX_AGE']), keepLast: z.number().int().min(1).max(100), maxAgeDays: z.number().int().min(7).max(3650) });
const MAX_IMPORT_FILE_BYTES = 10 * 1024 * 1024;
const brokerTradeImportMapping = z.object({
  defaults: z.record(z.string(), z.string().max(1000)).optional(),
  rules: z.array(z.object({ contains: z.string().trim().min(1).max(200), column: z.string().max(200).nullish(), ticker: z.string().trim().max(40).nullish(), side: z.enum(['BUY', 'SELL']).nullish() })).max(200).optional(),
  sideSign: z.object({ column: z.string().min(1).max(200), negativeIs: z.enum(['BUY', 'SELL']) }).nullish(),
  matchInstruments: z.boolean().optional(),
  isin: z.string().nullish(),
  sideValues: z.array(z.object({ value: z.string().trim().min(1).max(100), side: z.enum(['BUY', 'SELL']) })).max(50).optional(),
  rowTickers: z.record(z.string(), z.string().trim().max(40)).optional(),
  executedAt: z.string().default(''),
  ticker: z.string().nullish(),
  instrumentName: z.string().nullish(),
  instrumentType: z.string().nullish(),
  providerSymbol: z.string().nullish(),
  exchange: z.string().nullish(),
  side: z.string().default(''),
  quantity: z.string().default(''),
  price: z.string().default(''),
  commission: z.string().nullish(),
  tax: z.string().nullish(),
  currency: z.string().nullish()
});
const brokerTradeImportInput = z.object({
  accountId: z.string().min(1),
  fileName: z.string().min(1),
  format: importFormat,
  text: z.string().optional(),
  base64: z.string().optional(),
  mapping: brokerTradeImportMapping.nullish(),
  profileName: z.string().nullish(),
  fallbackTicker: z.string().nullish(),
  autoFundCash: z.boolean().optional()
});

function safe<T>(fn: () => Promise<T>): Promise<T> {
  return fn().catch((error) => {
    if (error instanceof TRPCError) throw error;
    console.error('[financeRouter]', diagnosticCode(error));
    throw new TRPCError({ code: 'BAD_REQUEST', message: userErrorMessage(error) });
  });
}

function assertImportPayloadSize(input: { text?: string; base64?: string }): void {
  const textBytes = input.text ? Buffer.byteLength(input.text, 'utf8') : 0;
  const base64Bytes = input.base64 ? Math.floor((input.base64.replace(/\s/g, '').length * 3) / 4) : 0;
  const size = Math.max(textBytes, base64Bytes);
  if (size > MAX_IMPORT_FILE_BYTES) {
    throw new TRPCError({ code: 'PAYLOAD_TOO_LARGE', message: 'Plik importu może mieć maksymalnie 10 MB.' });
  }
}

export const financeRouter = router({
  savingsPayoutCandidates: publicProcedure.input(z.object({ accountId: z.string().min(1), amountMinor: z.string().regex(/^\d+$/).optional(), currency: z.string().regex(/^[A-Z]{3}$/) })).query(({ ctx, input }) => safe(() => ctx.finance.savingsPayoutCandidates(input))),
  withdrawSaving: publicProcedure.input(z.object({ kind: z.enum(['DEPOSIT', 'BOND', 'OTHER']), productId: z.string().min(1), accountId: z.string().min(1), amountMinor: z.string().regex(/^\d+$/), date: z.string().datetime({ offset: true }), transactionId: z.string().nullish(), closeProduct: z.boolean().optional(), requestId: z.string().uuid().optional() })).mutation(({ ctx, input }) => safe(() => ctx.finance.withdrawSaving(input))),
  dashboard: publicProcedure.input(z.object({ categoryIds: z.array(z.string()).optional() }).optional()).query(({ ctx, input }) => safe(() => ctx.finance.dashboard(input))),
  dashboardSettings: publicProcedure.query(({ ctx }) => safe(() => ctx.finance.dashboardSettings())),
  saveDashboardSettings: publicProcedure.input(z.object({
    mode: z.enum(['LAST_MONTHS', 'ALL', 'RANGE']).optional(),
    months: z.number().int().positive().optional(),
    dateFrom: z.string().nullable().optional(),
    dateTo: z.string().nullable().optional(),
    positionRiskProfile: z.enum(['DEFENSIVE', 'BALANCED', 'AGGRESSIVE']).optional(),
    refreshOnStartup: z.boolean().optional(),
    attentionCenter: z.object({
      recurringPayments: z.boolean().optional(),
      investmentAnalysis: z.boolean().optional(),
      deposits: z.boolean().optional(),
      bonds: z.boolean().optional(),
      liabilities: z.boolean().optional(),
      dataQuality: z.boolean().optional(),
      budgetsAndGoals: z.boolean().optional()
    }).optional(),
    hiddenTiles: z.array(z.string().max(40)).max(30).optional()
  })).mutation(({ ctx, input }) => safe(() => ctx.finance.saveDashboardSettings(input))),
  accountMetrics: publicProcedure.input(z.object({ accountId: z.string().nullish() }).optional()).query(({ ctx, input }) => safe(() => ctx.finance.accountMetrics(input))),
  accountSummaries: publicProcedure.query(({ ctx }) => safe(() => ctx.finance.accountSummaries())),
  lastAccountImport: publicProcedure.input(z.object({ accountId: z.string().min(1) })).query(({ ctx, input }) => safe(() => ctx.finance.lastAccountImport(input.accountId))),
  lastPortfolioImport: publicProcedure.input(z.object({ accountId: z.string().min(1) })).query(({ ctx, input }) => safe(() => ctx.finance.lastPortfolioImport(input.accountId))),
  clearAccountTransactions: publicProcedure.input(z.object({ accountId: z.string().min(1), confirmation: z.string() })).mutation(({ ctx, input }) => safe(() => withUndoPoint(ctx, 'Wyczyszczenie transakcji konta', () => ctx.finance.clearAccountTransactions(input.accountId, input.confirmation), () => true, 'MAJOR'))),
  dataQualityReport: publicProcedure.query(async ({ ctx }) => {
    try {
      return await ctx.finance.dataQualityReport();
    } catch (error) {
      const message = userErrorMessage(error, 'Nie udało się sprawdzić jakości danych. Spróbuj ponownie.');
      console.error('[dataQualityReport]', diagnosticCode(error));
      return {
        generatedAt: new Date().toISOString(),
        score: 0,
        summary: { total: 1, critical: 1, warning: 0, info: 0 },
        issues: [{
          id: 'data-quality-report-error',
          severity: 'CRITICAL',
          title: 'Nie udało się wykonać części kontroli jakości danych',
          description: message,
          count: 1,
          items: [{ id: 'data-quality-report-error', label: 'Błąd raportu jakości', details: message }]
        }]
      };
    }
  }),
  ignoreDuplicateTransactionGroup: publicProcedure.input(z.object({ id: z.string().min(1) })).mutation(({ ctx, input }) => safe(() => ctx.finance.ignoreDuplicateTransactionGroup(input.id))),
  report: publicProcedure.input(z.object({ accountId: z.string().nullish(), ownerId: z.string().nullish(), year: z.number().int().nullish(), month: z.number().int().min(1).max(12).nullish(), dateFrom: z.string().nullish(), dateTo: z.string().nullish(), categoryIds: z.array(z.string()).optional(), excludedCategoryIds: z.array(z.string()).optional() }).optional()).query(({ ctx, input }) => safe(() => ctx.finance.report(input))),

  wealthOverview: publicProcedure.query(({ ctx }) => safe(() => ctx.finance.wealthOverview())),
  portfolioAnalytics: publicProcedure.query(({ ctx }) => safe(() => ctx.finance.portfolioAnalytics())),
  listCustomAssets: publicProcedure.query(({ ctx }) => safe(() => ctx.finance.listCustomAssets())),
  displayOrder: publicProcedure.input(z.enum(['categories', 'rules'])).query(({ ctx, input }) => safe(() => ctx.finance.readDisplaySetting(input))),
  saveDisplayOrder: publicProcedure.input(z.object({ key: z.enum(['categories', 'rules']), mode: z.enum(['MANUAL', 'ALPHA']), ids: z.array(z.string().min(1)).max(20000) })).mutation(({ ctx, input }) => safe(() => ctx.finance.saveDisplayOrder(input))),
  setAssetDashboard: publicProcedure.input(z.object({ id: z.string().min(1), included: z.boolean() })).mutation(({ ctx, input }) => safe(() => ctx.finance.setAssetDashboard(input))),
  categorizeTransactions: publicProcedure.input(z.object({ ids: z.array(z.string().min(1)).min(1).max(500), categoryId: z.string().min(1) })).mutation(({ ctx, input }) => safe(() => withUndoPoint(ctx, `Kategoria dla ${input.ids.length} transakcji`, () => ctx.finance.categorizeTransactions(input), (r) => r.count > 0))),
  createCustomAsset: publicProcedure.input(z.object({
    name: z.string().min(1),
    type: customAssetType,
    currentValueMinor: z.string().regex(/^\d+$/),
    purchaseValueMinor: z.string().regex(/^\d+$/).nullish(),
    currency,
    valuationDate: z.string(),
    note: z.string().nullish()
  })).mutation(({ ctx, input }) => safe(() => ctx.finance.createCustomAsset(input))),
  updateCustomAsset: publicProcedure.input(z.object({
    id: z.string().min(1),
    name: z.string().min(1).optional(),
    type: customAssetType.optional(),
    currentValueMinor: z.string().regex(/^\d+$/).optional(),
    purchaseValueMinor: z.string().regex(/^\d+$/).nullable().optional(),
    currency: currency.optional(),
    valuationDate: z.string().optional(),
    note: z.string().nullable().optional(),
    isActive: z.boolean().optional()
  })).mutation(({ ctx, input }) => safe(() => ctx.finance.updateCustomAsset(input))),
  deleteCustomAsset: publicProcedure.input(z.object({ id: z.string().min(1) })).mutation(({ ctx, input }) => safe(() => withUndoPoint(ctx, 'Usunięcie aktywa', () => ctx.finance.deleteCustomAsset(input.id)))),
  listLiabilities: publicProcedure.query(({ ctx }) => safe(() => ctx.finance.listLiabilities())),
  createLiability: publicProcedure.input(z.object({
    name: z.string().min(1),
    type: liabilityType,
    currentBalanceMinor: z.string().regex(/^\d+$/),
    currency,
    interestRateBps: z.number().int().nullish(),
    monthlyPaymentMinor: z.string().regex(/^\d+$/).nullish(),
    dueDate: z.string().nullish(),
    note: z.string().nullish()
  })).mutation(({ ctx, input }) => safe(() => ctx.finance.createLiability(input))),
  updateLiability: publicProcedure.input(z.object({
    id: z.string().min(1),
    name: z.string().min(1).optional(),
    type: liabilityType.optional(),
    currentBalanceMinor: z.string().regex(/^\d+$/).optional(),
    currency: currency.optional(),
    interestRateBps: z.number().int().nullable().optional(),
    monthlyPaymentMinor: z.string().regex(/^\d+$/).nullable().optional(),
    dueDate: z.string().nullable().optional(),
    note: z.string().nullable().optional(),
    isActive: z.boolean().optional()
  })).mutation(({ ctx, input }) => safe(() => ctx.finance.updateLiability(input))),
  deleteLiability: publicProcedure.input(z.object({ id: z.string().min(1) })).mutation(({ ctx, input }) => safe(() => withUndoPoint(ctx, 'Usunięcie zobowiązania', () => ctx.finance.deleteLiability(input.id)))),
  listFinancialGoals: publicProcedure.query(({ ctx }) => safe(() => ctx.finance.listFinancialGoals())),
  createFinancialGoal: publicProcedure.input(z.object({
    name: z.string().min(1),
    type: financialGoalType,
    targetAmountMinor: z.string().regex(/^\d+$/),
    currentAmountMinor: z.string().regex(/^\d+$/).optional(),
    currency,
    targetDate: z.string().nullish(),
    note: z.string().nullish()
  })).mutation(({ ctx, input }) => safe(() => ctx.finance.createFinancialGoal(input))),
  updateFinancialGoal: publicProcedure.input(z.object({
    id: z.string().min(1),
    name: z.string().min(1).optional(),
    type: financialGoalType.optional(),
    targetAmountMinor: z.string().regex(/^\d+$/).optional(),
    currentAmountMinor: z.string().regex(/^\d+$/).optional(),
    currency: currency.optional(),
    targetDate: z.string().nullable().optional(),
    note: z.string().nullable().optional(),
    isArchived: z.boolean().optional()
  })).mutation(({ ctx, input }) => safe(() => ctx.finance.updateFinancialGoal(input))),
  deleteFinancialGoal: publicProcedure.input(z.object({ id: z.string().min(1) })).mutation(({ ctx, input }) => safe(() => withUndoPoint(ctx, 'Usunięcie celu', () => ctx.finance.deleteFinancialGoal(input.id)))),
  budgetReport: publicProcedure.input(z.object({ accountId: z.string().nullish(), ownerId: z.string().nullish(), year: z.number().int().nullish(), month: z.number().int().min(1).max(12).nullish(), dateFrom: z.string().nullish(), dateTo: z.string().nullish(), categoryIds: z.array(z.string()).optional(), excludedCategoryIds: z.array(z.string()).optional() }).optional()).query(({ ctx, input }) => safe(() => ctx.finance.budgetReport(input))),
  listMonthlyBudgets: publicProcedure.input(z.object({ year: z.number().int().optional(), month: z.number().int().min(1).max(12).optional() }).optional()).query(({ ctx, input }) => safe(() => ctx.finance.listMonthlyBudgets(input))),
  createMonthlyBudget: publicProcedure.input(z.object({
    year: z.number().int(),
    month: z.number().int().min(1).max(12),
    categoryId: z.string().nullish(),
    categoryName: z.string().min(1),
    plannedMinor: z.string().regex(/^\d+$/),
    rolloverMinor: z.string().regex(/^-?\d+$/).optional(),
    currency: currency.optional()
  })).mutation(({ ctx, input }) => safe(() => ctx.finance.createMonthlyBudget(input))),
  createAnnualBudget: publicProcedure.input(z.object({
    year: z.number().int().min(2000).max(2100),
    categoryId: z.string().nullish(),
    categoryName: z.string().min(1),
    plannedMinor: z.string().regex(/^\d+$/),
    rolloverMinor: z.string().regex(/^-?\d+$/).optional(),
    currency: currency.optional()
  })).mutation(({ ctx, input }) => safe(() => ctx.finance.createAnnualBudget(input))),
  updateMonthlyBudget: publicProcedure.input(z.object({
    id: z.string().min(1),
    categoryId: z.string().nullable().optional(),
    categoryName: z.string().min(1).optional(),
    plannedMinor: z.string().regex(/^\d+$/).optional(),
    rolloverMinor: z.string().regex(/^-?\d+$/).optional(),
    currency: currency.optional()
  })).mutation(({ ctx, input }) => safe(() => ctx.finance.updateMonthlyBudget(input))),
  deleteMonthlyBudget: publicProcedure.input(z.object({ id: z.string().min(1) })).mutation(({ ctx, input }) => safe(() => withUndoPoint(ctx, 'Usunięcie budżetu', () => ctx.finance.deleteMonthlyBudget(input.id)))),
  saveBenchmarkSnapshot: publicProcedure.input(z.object({
    symbol: z.string().min(1),
    name: z.string().min(1),
    date: z.string(),
    valueMinor: z.string().regex(/^\d+$/),
    currency: currency.optional(),
    source: z.string().optional()
  })).mutation(({ ctx, input }) => safe(() => ctx.finance.saveBenchmarkSnapshot(input))),
  listBankDeposits: publicProcedure.query(({ ctx }) => safe(() => ctx.finance.listBankDeposits())),
  createBankDeposit: publicProcedure.input(z.object({
    accountId: z.string().min(1),
    name: z.string().min(1),
    principalMinor: z.string().regex(/^\d+$/),
    currency,
    startDate: z.string(),
    months: z.number().int().positive(),
    annualRateBps: z.number().int().nonnegative(),
    capitalization: depositCapitalization,
    includeBelkaTax: z.boolean().optional()
  })).mutation(({ ctx, input }) => safe(() => ctx.finance.createBankDeposit(input))),
  deleteBankDeposit: publicProcedure.input(z.object({ id: z.string().min(1) })).mutation(({ ctx, input }) => safe(() => withUndoPoint(ctx, 'Usunięcie lokaty', () => ctx.finance.deleteBankDeposit(input.id)))),
  listEmployeeSavingsPlans: publicProcedure.query(({ ctx }) => safe(() => ctx.finance.listEmployeeSavingsPlans())),
  createEmployeeSavingsPlan: publicProcedure.input(z.object({
    accountId: z.string().min(1), name: z.string().min(1), currency, annualRateBps: z.number().int().nonnegative(),
    initialAmountMinor: z.string().regex(/^\d+$/), initialContributionDate: z.string(), initialSource: savingsContributionSource
  })).mutation(({ ctx, input }) => safe(() => ctx.finance.createEmployeeSavingsPlan(input))),
  addEmployeeSavingsContribution: publicProcedure.input(z.object({
    planId: z.string().min(1), amountMinor: z.string().regex(/^\d+$/), currency, contributionDate: z.string(), source: savingsContributionSource
  })).mutation(({ ctx, input }) => safe(() => ctx.finance.addEmployeeSavingsContribution(input))),
  deleteEmployeeSavingsPlan: publicProcedure.input(z.object({ id: z.string().min(1) })).mutation(({ ctx, input }) => safe(() => withUndoPoint(ctx, 'Usunięcie planu PPK/PPE', () => ctx.finance.deleteEmployeeSavingsPlan(input.id)))),
  listRecurringPayments: publicProcedure.query(({ ctx }) => safe(() => ctx.finance.listRecurringPayments())),
  upsertRecurringPayment: publicProcedure.input(z.object({
    id: z.string().optional(),
    accountId: z.string().min(1),
    name: z.string().min(1),
    amountMinor: z.string().regex(/^-?\d+$/),
    currency: currency.optional(),
    categoryId: z.string().nullable().optional(),
    frequency: z.enum(['MONTHLY', 'YEARLY']).optional(),
    monthOfYear: z.number().int().min(1).max(12).nullable().optional(),
    dayOfMonth: z.number().int().min(1).max(31),
    reminderDaysBefore: z.number().int().min(0).max(365).nullable().optional(),
    url: z.string().nullable().optional(),
    note: z.string().max(500).nullable().optional(),
    isActive: z.boolean().optional()
  })).mutation(({ ctx, input }) => safe(() => ctx.finance.upsertRecurringPayment(input))),
  deleteRecurringPayment: publicProcedure.input(z.object({ id: z.string().min(1) })).mutation(({ ctx, input }) => safe(() => withUndoPoint(ctx, 'Usunięcie płatności cyklicznej', () => ctx.finance.deleteRecurringPayment(input.id)))),
  listNotes: publicProcedure.query(({ ctx }) => safe(() => ctx.finance.listNotes())),
  upsertNote: publicProcedure.input(z.object({
    id: z.string().optional(),
    title: z.string(),
    body: z.string()
  })).mutation(({ ctx, input }) => safe(() => ctx.finance.upsertNote(input))),
  deleteNote: publicProcedure.input(z.object({ id: z.string().min(1) })).mutation(({ ctx, input }) => safe(() => withUndoPoint(ctx, 'Usunięcie notatki', () => ctx.finance.deleteNote(input.id)))),
  listPortfolioAllocationTargets: publicProcedure.query(({ ctx }) => safe(() => ctx.finance.listPortfolioAllocationTargets())),
  upsertPortfolioAllocationTarget: publicProcedure.input(z.object({
    classKey: z.string().min(1),
    name: z.string().min(1),
    targetPct: z.number().min(0).max(100)
  })).mutation(({ ctx, input }) => safe(() => ctx.finance.upsertPortfolioAllocationTarget(input))),

  updateAccount: publicProcedure.input(z.object({
    id: z.string().min(1),
    name: z.string().min(1).optional(),
    institution: z.string().min(1).optional(),
    type: z.enum(['CHECKING', 'SAVINGS', 'CASH', 'CREDIT_CARD', 'INVESTMENT', 'BOND']).optional(),
    currency: currency.optional(),
    isActive: z.boolean().optional(),
    closedOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    defaultImportInstitution: bankInstitution.nullable().optional(),
    creditLimitMinor: z.string().regex(/^\d+$/).nullable().optional(),
    visibility: z.enum(['ACCOUNTS', 'SAVINGS', 'BOTH']).optional(),
    taxTreatment: z.enum(['STANDARD', 'IKE', 'IKZE', 'PPK', 'OKI']).optional(),
    ownerId: z.string().min(1).nullable().optional()
  })).mutation(({ ctx, input }) => safe(() => ctx.finance.updateAccount(input))),
  deleteAccount: publicProcedure.input(z.object({ id: z.string().min(1) })).mutation(({ ctx, input }) => safe(() => withUndoPoint(ctx, 'Usunięcie konta', () => ctx.finance.deleteAccount(input.id), () => true, 'MAJOR'))),
  ensureXtbAccounts: publicProcedure.mutation(({ ctx }) => safe(() => ctx.finance.ensureXtbAccounts())),
  createBrokerAccount: publicProcedure.input(z.object({
    name: z.string().trim().min(1).max(80),
    institution: z.string().trim().min(1).max(80),
    currency,
    taxTreatment: z.enum(['STANDARD', 'IKE', 'IKZE', 'PPK', 'OKI']).optional()
  })).mutation(({ ctx, input }) => safe(() => ctx.finance.createBrokerAccount(input))),

  listCategories: publicProcedure.query(({ ctx }) => safe(() => ctx.finance.listCategories())),
  createCategory: publicProcedure.input(z.object({
    name: z.string().min(1),
    kind: categoryKind,
    parentId: z.string().nullish(),
    color: z.string().nullish(),
    icon: z.string().nullish()
  })).mutation(({ ctx, input }) => safe(() => ctx.finance.createCategory(input))),

  updateCategory: publicProcedure.input(z.object({
    id: z.string().min(1),
    name: z.string().min(1).optional(),
    kind: categoryKind.optional(),
    parentId: z.string().nullable().optional(),
    color: z.string().nullable().optional(),
    icon: z.string().nullable().optional(),
    isActive: z.boolean().optional()
  })).mutation(({ ctx, input }) => safe(() => ctx.finance.updateCategory(input))),
  deleteCategory: publicProcedure.input(z.object({
    id: z.string().min(1),
    permanent: z.boolean().optional()
  })).mutation(({ ctx, input }) => safe(() => withUndoPoint(ctx, 'Usunięcie kategorii', () => ctx.finance.deleteCategory(input.id, input.permanent ?? false)))),
  listHiddenReportCategoryIds: publicProcedure.query(({ ctx }) => safe(() => ctx.finance.listHiddenReportCategoryIds())),
  updateHiddenReportCategory: publicProcedure.input(z.object({
    categoryId: z.string().min(1),
    hidden: z.boolean()
  })).mutation(({ ctx, input }) => safe(() => ctx.finance.updateHiddenReportCategory(input))),

  updateTransaction: publicProcedure.input(z.object({
    id: z.string().min(1),
    operationDate: z.string().optional(),
    bookingDate: z.string().optional(),
    description: z.string().optional(),
    counterpartyName: z.string().nullable().optional(),
    transactionTitle: z.string().nullable().optional(),
    operationType: z.string().nullable().optional(),
    amountMinor: z.string().regex(/^-?\d+$/).optional(),
    currency: currency.optional(),
    type: transactionType.optional(),
    categoryId: z.string().nullable().optional(),
    note: z.string().nullable().optional(),
    learnRule: z.boolean().optional()
  })).mutation(({ ctx, input }) => safe(() => ctx.finance.updateTransaction(input))),
  deleteTransaction: publicProcedure.input(z.object({ id: z.string().min(1) })).mutation(({ ctx, input }) => safe(() => withUndoPoint(ctx, 'Usunięcie transakcji', () => ctx.finance.deleteTransaction(input.id)))),
  markInternalTransfer: publicProcedure.input(z.object({ sourceTransactionId: z.string().min(1), counterAccountId: z.string().nullish() })).mutation(({ ctx, input }) => safe(() => ctx.finance.markInternalTransfer(input))),

  listCategorizationRules: publicProcedure.query(({ ctx }) => safe(() => ctx.finance.listCategorizationRules())),
  createCategorizationRule: publicProcedure.input(z.object({
    priority: z.number().int().optional(),
    field: z.enum(['DESCRIPTION', 'COUNTERPARTY', 'OPERATION_TYPE', 'AMOUNT']).optional(),
    matchType: z.enum(['CONTAINS', 'STARTS_WITH', 'EQUALS', 'REGEX']).optional(),
    pattern: z.string().trim().min(1).max(300),
    categoryId: z.string().min(1),
    isLearned: z.boolean().optional()
  })).mutation(({ ctx, input }) => safe(() => ctx.finance.createCategorizationRule(input))),
  updateCategorizationRule: publicProcedure.input(z.object({
    id: z.string().min(1),
    priority: z.number().int().optional(),
    field: z.enum(['DESCRIPTION', 'COUNTERPARTY', 'OPERATION_TYPE', 'AMOUNT']).optional(),
    matchType: z.enum(['CONTAINS', 'STARTS_WITH', 'EQUALS', 'REGEX']).optional(),
    pattern: z.string().trim().min(1).max(300).optional(),
    categoryId: z.string().min(1).optional(),
    isEnabled: z.boolean().optional()
  })).mutation(({ ctx, input }) => safe(() => ctx.finance.updateCategorizationRule(input))),
  previewCategorizationRule: publicProcedure.input(z.object({
    field: z.enum(['DESCRIPTION', 'COUNTERPARTY', 'OPERATION_TYPE', 'AMOUNT']),
    matchType: z.enum(['CONTAINS', 'STARTS_WITH', 'EQUALS', 'REGEX']),
    pattern: z.string().max(300),
    categoryId: z.string().min(1).nullable().optional()
  })).query(({ ctx, input }) => safe(() => ctx.finance.previewCategorizationRule(input))),
  deleteDuplicateCategorizationRules: publicProcedure.input(z.object({ ids: z.array(z.string().min(1)).min(1).max(5000) })).mutation(({ ctx, input }) => safe(() => withUndoPoint(ctx, `Usunięcie duplikatów reguł (${input.ids.length})`, () => ctx.finance.deleteDuplicateCategorizationRules(input.ids), (r) => r.deleted > 0, 'MAJOR'))),
  deleteCategorizationRule: publicProcedure.input(z.object({ id: z.string().min(1) })).mutation(({ ctx, input }) => safe(() => withUndoPoint(ctx, 'Usunięcie reguły', () => ctx.finance.deleteCategorizationRule(input.id)))),
  importCategoriesAndRules: publicProcedure.input(z.object({
    fileName: z.string().min(1),
    format: importFormat,
    text: z.string().optional(),
    base64: z.string().optional()
  })).mutation(({ ctx, input }) => safe(async () => {
    assertImportPayloadSize(input);
    return withUndoPoint(ctx, `Import kategorii i reguł: ${input.fileName}`, () => ctx.finance.importCategoriesAndRules(input), () => true, 'IMPORT');
  })),
  autoCategorize: publicProcedure.input(z.object({ limit: z.number().int().positive().max(20000).optional() }).optional()).mutation(({ ctx, input }) => safe(() => withUndoPoint(ctx, 'Zastosowanie reguł do transakcji', () => ctx.finance.autoCategorize(input?.limit), (r: any) => Number(r?.updatedCount ?? 1) > 0))),
  suggestCategorization: publicProcedure.input(z.object({ limit: z.number().int().positive().max(5000).optional() }).optional()).mutation(({ ctx, input }) => safe(() => ctx.finance.suggestCategorization(input?.limit))),
  applyCategorizationSuggestion: publicProcedure.input(z.object({
    transactionIds: z.array(z.string().min(1)).min(1).max(5000),
    categoryId: z.string().min(1),
    createRule: z.boolean(),
    rule: z.object({
      field: z.enum(['DESCRIPTION', 'COUNTERPARTY', 'OPERATION_TYPE', 'AMOUNT']),
      matchType: z.enum(['CONTAINS', 'STARTS_WITH', 'EQUALS', 'REGEX']),
      pattern: z.string().trim().min(1).max(300)
    })
  })).mutation(({ ctx, input }) => safe(() => withUndoPoint(ctx, 'Kategorie z propozycji asystenta', () => ctx.finance.applyCategorizationSuggestion(input)))),
  categorizeTransaction: publicProcedure.input(z.object({ id: z.string().min(1) })).mutation(({ ctx, input }) => safe(() => ctx.finance.categorizeTransactionById(input.id))),

  listInstruments: publicProcedure.query(({ ctx }) => safe(() => ctx.finance.listInstruments())),
  lastRefreshReport: publicProcedure.query(({ ctx }) => safe(() => ctx.finance.lastRefreshReport())),
  saveRefreshReport: publicProcedure.input(z.object({
    completedAt: z.string().datetime(),
    issues: z.array(z.object({
      area: z.enum(['PRICE', 'BONDS', 'OTHER']), subject: z.string().max(80), reason: z.string().max(300), fix: z.string().max(300), expected: z.boolean()
    })).max(REFRESH_REPORT_LIMIT)
  })).mutation(({ ctx, input }) => safe(() => ctx.finance.saveRefreshReport(input))),
  portfolioSummary: publicProcedure.query(({ ctx }) => safe(() => ctx.finance.portfolioSummary())),
  createTrade: publicProcedure.input(z.object({
    accountId: z.string().min(1),
    ticker: z.string().min(1),
    instrumentName: z.string().min(1),
    instrumentType,
    providerSymbol: z.string().nullish(),
    quoteProvider: z.enum(['AUTO', 'YAHOO', 'STOOQ', 'BIZNESRADAR', 'MANUAL']).optional(),
    exchange: z.string().nullish(),
    currency,
    side: tradeSide,
    quantity: z.string().min(1),
    priceMinor: z.string().regex(/^\d+$/),
    commissionMinor: z.string().regex(/^\d+$/).optional(),
    taxMinor: z.string().regex(/^\d+$/).optional(),
    executedAt: z.string(),
    externalId: z.string().nullish(),
    autoFundCash: z.boolean().optional(),
    autoFundCashAmountMinor: z.string().regex(/^\d+$/).nullish()
  })).mutation(({ ctx, input }) => safe(() => ctx.finance.createTrade(input))),
  deleteOpenPosition: publicProcedure.input(z.object({ id: z.string().min(1) })).mutation(({ ctx, input }) => safe(() => withUndoPoint(ctx, 'Usunięcie pozycji', () => ctx.finance.deleteOpenPosition(input.id)))),
  deleteTrade: publicProcedure.input(z.object({ id: z.string().min(1) })).mutation(({ ctx, input }) => safe(() => withUndoPoint(ctx, 'Usunięcie transakcji maklerskiej', () => ctx.finance.deleteTrade(input.id)))),
  updateInstrument: publicProcedure.input(z.object({
    id: z.string().min(1),
    ticker: z.string().min(1).optional(),
    name: z.string().min(1).optional(),
    exchange: z.string().nullable().optional(),
    currency: currency.optional(),
    providerSymbol: z.string().nullable().optional(),
    quoteProvider: z.enum(['AUTO', 'YAHOO', 'STOOQ', 'BIZNESRADAR', 'MANUAL']).optional()
  })).mutation(({ ctx, input }) => safe(() => ctx.finance.updateInstrument(input))),
  saveQuote: publicProcedure.input(z.object({ ticker: z.string().min(1), currency, closeMinor: z.string().regex(/^\d+$/), date: z.string(), source: z.string().optional() })).mutation(({ ctx, input }) => safe(() => ctx.finance.saveQuote(input))),
  quoteIntegrityAudit: publicProcedure.query(({ctx})=>safe(()=>ctx.finance.quoteIntegrityAudit())),
  refreshMarketPrices: publicProcedure.input(z.object({ instrumentIds: z.array(z.string()).optional(), accountIds: z.array(z.string()).optional(), source: z.enum(['STOOQ', 'MANUAL']).optional() }).optional()).mutation(({ ctx, input }) => safe(() => ctx.finance.refreshMarketPrices(input))),
  previewBrokerTradeImport: publicProcedure.input(brokerTradeImportInput).mutation(({ ctx, input }) => safe(async () => {
    assertImportPayloadSize(input);
    return ctx.finance.previewBrokerTradeImport(input);
  })),
  importBrokerTrades: publicProcedure.input(brokerTradeImportInput).mutation(({ ctx, input }) => safe(async () => {
    assertImportPayloadSize(input);
    return withUndoPoint(ctx, `Import transakcji brokera: ${input.fileName}`, () => ctx.finance.importBrokerTrades(input), (r) => r.importedTrades > 0, 'IMPORT');
  })),
  createBrokerCashOperation: publicProcedure.input(z.object({
    accountId: z.string().min(1),
    amountMinor: z.string().regex(/^-?\d+$/),
    currency,
    time: z.string(),
    comment: z.string().nullish()
  })).mutation(({ ctx, input }) => safe(() => ctx.finance.createBrokerCashOperation(input))),
  importXtb: publicProcedure.input(z.object({
    accountId: z.string().min(1),
    institution: bankInstitution.optional(),
    fileName: z.string().min(1),
    format: importFormat,
    text: z.string().optional(),
    base64: z.string().optional()
  })).mutation(({ ctx, input }) => safe(async () => {
    assertImportPayloadSize(input);
    return withUndoPoint(ctx, `Import XTB: ${input.fileName}`, () => ctx.finance.importXtb(input), (r) => r.importedCashOperations + r.importedClosedPositions + r.importedTrades + r.importedDividends > 0, 'IMPORT');
  })),

  listBonds: publicProcedure.query(({ ctx }) => safe(() => ctx.finance.listBondValuations())),
  refreshBondRates: publicProcedure.mutation(({ ctx }) => safe(() => ctx.finance.refreshBondRates())),
  createBond: publicProcedure.input(z.object({
    accountId: z.string().nullish(),
    type: bondType,
    seriesCode: z.string().min(1),
    purchaseDate: z.string(),
    maturityDate: z.string(),
    nominalValueMinor: z.string().regex(/^\d+$/),
    quantity: z.number().int().positive(),
    firstPeriodRateBps: z.number().int(),
    marginBps: z.number().int().optional(),
    indexation: indexation.optional(),
    interestHandling: interestHandling.optional(),
    payoutFrequency: payoutFrequency.optional(),
    earlyRedemptionFeeMinor: z.string().regex(/^\d+$/).optional()
  })).mutation(({ ctx, input }) => safe(() => ctx.finance.createBond(input))),
  redeemBond: publicProcedure.input(z.object({
    id: z.string().min(1),
    earlyRedemptionFeePerBondMinor: z.string().regex(/^\d+$/).optional()
  })).mutation(({ ctx, input }) => safe(() => ctx.finance.redeemBond(input.id, input.earlyRedemptionFeePerBondMinor))),
  updateBond: publicProcedure.input(z.object({
    id: z.string().min(1),
    accountId: z.string().nullable().optional(),
    type: bondType.optional(),
    seriesCode: z.string().min(1).optional(),
    purchaseDate: z.string().optional(),
    maturityDate: z.string().optional(),
    nominalValueMinor: z.string().regex(/^\d+$/).optional(),
    quantity: z.number().int().positive().optional(),
    firstPeriodRateBps: z.number().int().optional(),
    marginBps: z.number().int().optional(),
    indexation: indexation.optional(),
    interestHandling: interestHandling.optional(),
    payoutFrequency: payoutFrequency.optional(),
    isRedeemed: z.boolean().optional(),
    earlyRedemptionFeeMinor: z.string().regex(/^\d+$/).optional()
  })).mutation(({ ctx, input }) => safe(() => ctx.finance.updateBond(input))),
  deleteBond: publicProcedure.input(z.object({ id: z.string().min(1) })).mutation(({ ctx, input }) => safe(() => withUndoPoint(ctx, 'Usunięcie obligacji', () => ctx.finance.deleteBond(input.id)))),

  resetAllData: publicProcedure.input(z.object({ confirmation: z.string() })).mutation(({ ctx, input }) => safe(() => withUndoPoint(ctx, 'Reset danych', () => ctx.finance.resetAllData(input.confirmation), () => true, 'MAJOR'))),

  createBackup: publicProcedure.mutation(({ ctx }) => safe(async () => {
    ctx.db.raw.pragma('wal_checkpoint(TRUNCATE)');
    return ctx.backups.createBackup();
  })),
  createDemoBackup: publicProcedure.mutation(({ ctx }) => safe(async () => ctx.backups.createDemoBackup())),
  exportPortableBackup: publicProcedure.input(z.object({ exportPassword: z.string().min(8).max(256) })).mutation(({ ctx, input }) => safe(async () => {
    const selected = await dialog.showSaveDialog({
      title: 'Zapisz przenośny backup',
      defaultPath: `domowy-portfel-${warsawToday()}.tbbackup`,
      filters: [{ name: 'Przenośny backup Budżet Domowy', extensions: ['tbbackup'] }]
    });
    if (selected.canceled || !selected.filePath) throw new Error('Anulowano eksport backupu');
    return ctx.backups.exportPortableBackup(selected.filePath, ctx.dbPassphrase, input.exportPassword);
  })),
  undoPoints: publicProcedure.query(({ ctx }) => safe(() => Promise.resolve(ctx.backups.listUndoPoints()))),
  undoLastOperation: publicProcedure.input(z.object({ id: z.string().min(1).max(200), confirmation: z.literal('Cofnij operację'), latestId: z.string().min(1).max(200).optional() })).mutation(({ ctx, input }) => safe(async () => {
    ctx.db.raw.pragma('wal_checkpoint(TRUNCATE)');
    ctx.db.close();
    try {
      // Można cofnąć do dowolnego punktu z listy; nowsze punkty cofają się razem z nim (patrz BackupService.undoTo).
      return ctx.backups.undoTo(input.id, input.latestId);
    } finally {
      // Jak przy przywracaniu kopii: kontekst z zamkniętą bazą nie może dalej działać.
      setTimeout(() => { app.relaunch(); app.exit(0); }, 750);
    }
  })),
  restoreBackup: publicProcedure.input(z.object({ path: z.string().min(1), confirmation: z.string() })).mutation(({ ctx, input }) => safe(async () => {
    if (input.confirmation !== 'Potwierdzam przywrócenie backupu') {
      throw new Error('Przywrócenie backupu wymaga potwierdzenia');
    }
    ctx.backups.validateRestoreBackup(input.path);
    ctx.db.raw.pragma('wal_checkpoint(TRUNCATE)');
    ctx.db.close();
    try {
      return ctx.backups.restoreBackup(input.path);
    } finally {
      // The old context must never remain in service after closing its database,
      // including a disk/rename failure (BackupService restores the safety copy).
      setTimeout(() => { app.relaunch(); app.exit(0); }, 750);
    }
  })),
  deleteBackup: publicProcedure.input(z.object({ path: z.string().min(1), confirmation: z.string() })).mutation(({ ctx, input }) => safe(async () => {
    if (input.confirmation !== 'Potwierdzam usunięcie backupu') {
      throw new Error('Usunięcie backupu wymaga potwierdzenia');
    }
    return ctx.backups.deleteBackup(input.path);
  })),
  importPortableBackup: publicProcedure.input(z.object({ exportPassword: z.string().min(1).max(256), confirmation: z.string() })).mutation(({ ctx, input }) => safe(async () => {
    if (input.confirmation !== 'Potwierdzam import backupu') {
      throw new Error('Import backupu wymaga potwierdzenia');
    }
    const selected = await dialog.showOpenDialog({
      title: 'Wybierz przenośny backup',
      properties: ['openFile'],
      filters: [{ name: 'Przenośny backup Budżet Domowy', extensions: ['tbbackup'] }]
    });
    if (selected.canceled || !selected.filePaths[0]) throw new Error('Anulowano import backupu');
    ctx.db.raw.pragma('wal_checkpoint(TRUNCATE)');
    const prepared = ctx.backups.preparePortableBackupForCommit(selected.filePaths[0], input.exportPassword);
    ctx.db.close();
    try {
      const result = ctx.backups.commitPreparedPortableBackup(prepared);
      return result;
    } finally {
      setTimeout(() => { app.relaunch(); app.exit(0); }, 750);
    }
  })),
  listBackups: publicProcedure.query(({ ctx }) => safe(() => Promise.resolve(ctx.backups.listBackups()))),
  backupSchedule: publicProcedure.query(({ ctx }) => safe(() => Promise.resolve(ctx.backups.getSchedule()))),
  backupRetentionPreview: publicProcedure.input(backupRetention).query(({ ctx, input }) => safe(() => Promise.resolve(ctx.backups.retentionCandidates(input)))),
  updateBackupRetention: publicProcedure.input(backupRetention).mutation(({ ctx, input }) => safe(async () => {
    ctx.backups.updateRetention(input);
    return { schedule: ctx.backups.getSchedule(), ...ctx.backups.applyRetention() };
  })),
  updateBackupSchedule: publicProcedure.input(z.object({ frequency: backupScheduleFrequency })).mutation(({ ctx, input }) => safe(async () => {
    ctx.backups.updateSchedule(input.frequency);
    if (input.frequency !== 'DISABLED') {
      ctx.db.raw.pragma('wal_checkpoint(TRUNCATE)');
      ctx.backups.createScheduledBackupIfDue();
    }
    return ctx.backups.getSchedule();
  }))
});
