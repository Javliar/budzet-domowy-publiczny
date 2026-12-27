/**
 * DTO transportowe (granica IPC). Format JSON-safe:
 *  - kwoty jako string jednostek minor (BigInt nie przechodzi natywnie przez JSON),
 *  - daty jako ISO 8601 string.
 */
export type AccountTypeDto = 'CHECKING' | 'SAVINGS' | 'CASH' | 'CREDIT_CARD' | 'INVESTMENT' | 'BOND';
export type BrokerAccountKindDto = 'STANDARD_PLN' | 'STANDARD_USD' | 'IKE' | 'IKZE';
export type TransactionTypeDto = 'INCOME' | 'EXPENSE' | 'TRANSFER' | 'CORRECTION';
export type CategoryKindDto = 'INCOME' | 'EXPENSE' | 'TRANSFER';
export type BankInstitutionDto =
  | 'PKO_BP'
  | 'PEKAO'
  | 'MBANK'
  | 'SANTANDER'
  | 'BNP_PARIBAS'
  | 'CITI_HANDLOWY'
  | 'REVOLUT'
  | 'NEST_BANK'
  | 'VELO_BANK'
  | 'ING'
  | 'MILLENNIUM'
  | 'CUSTOM';
export type AccountVisibilityDto = 'ACCOUNTS' | 'SAVINGS' | 'BOTH';

export interface MoneyDto {
  amountMinor: string;
  currency: string;
}

export interface AccountDto {
  id: string;
  name: string;
  institution: string;
  type: AccountTypeDto;
  currency: string;
  isActive: boolean;
  /** Dzień dezaktywacji (czas polski) dla nieaktywnego konta. */
  closedOn?: string | null;
  brokerAccountKind: BrokerAccountKindDto | null;
  /** Rodzaj podatkowy z modułu podatków (zwykły, IKE, IKZE, PPK, OKI); UNKNOWN = nie ustalono. */
  taxTreatment?: 'STANDARD' | 'IKE' | 'IKZE' | 'PPK' | 'OKI' | 'UNKNOWN';
  /** Właściciel konta: osoba z gospodarstwa (moduł podatków); null = nie przypisano. */
  ownerId?: string | null;
  defaultImportInstitution: BankInstitutionDto | null;
  creditLimit: MoneyDto | null;
  visibility: AccountVisibilityDto;
  createdAt: string;
  updatedAt: string;
}

export interface CategoryDto {
  id: string;
  name: string;
  kind: CategoryKindDto;
  parentId?: string | null;
  color?: string | null;
  icon?: string | null;
  isActive: boolean;
  transactionCount?: number;
}

export interface TransactionDto {
  id: string;
  accountId: string;
  operationDate: string;
  bookingDate: string;
  description: string;
  rawDescription: string | null;
  counterpartyName?: string | null;
  transactionTitle?: string | null;
  operationType?: string | null;
  amount: MoneyDto;
  amountBase: MoneyDto | null;
  type: TransactionTypeDto;
  categoryId?: string | null;
  counterAccountId: string | null;
  isInternalTransfer: boolean;
  transferGroupId: string | null;
  note?: string | null;
  createdAt: string;
}

export interface CreateTransactionInput {
  accountId: string;
  operationDate: string;
  bookingDate: string;
  description: string;
  counterpartyName?: string | null;
  transactionTitle?: string | null;
  operationType?: string | null;
  amountMinor: string;
  currency: string;
  type: TransactionTypeDto;
  categoryId?: string | null;
  note?: string | null;
}

export interface UpdateTransactionInput {
  id: string;
  operationDate?: string;
  bookingDate?: string;
  description?: string;
  counterpartyName?: string | null;
  transactionTitle?: string | null;
  operationType?: string | null;
  amountMinor?: string;
  currency?: string;
  type?: TransactionTypeDto;
  categoryId?: string | null;
  note?: string | null;
  learnRule?: boolean;
}

export interface ListTransactionsQuery {
  accountId?: string;
  from?: string;
  to?: string;
  type?: TransactionTypeDto;
  categoryId?: string;
  search?: string;
  limit?: number;
  cursor?: string | null;
  sortKey?: 'date' | 'account' | 'title' | 'counterparty' | 'operationType' | 'type' | 'category' | 'amount';
  sortDir?: 'asc' | 'desc';
  filters?: Array<{
    field: 'date' | 'account' | 'title' | 'counterparty' | 'operationType' | 'type' | 'category' | 'amount';
    values?: string[];
    search?: string;
    from?: string;
    to?: string;
  }>;
}

export interface Paginated<T> {
  items: T[];
  nextCursor: string | null;
  summary?: {
    totalCount: number;
    amountByCurrency: Array<{ currency: string; amountMinor: string; count: number }>;
  };
}

export interface CreateAccountInput {
  name: string;
  institution: string;
  type: AccountTypeDto;
  currency: string;
}

export interface DbStatusDto {
  ready: boolean;
  encrypted: boolean;
  appliedMigrations: string[];
  schemaVersion: string | null;
}

export interface DatabaseLocationDto {
  profileId: string;
  profileName: string;
  dbPath: string;
  backupDir: string;
}

export interface SecurityStatusDto {
  passwordEnabled: boolean;
}

export interface ProfileDto {
  id: string;
  name: string;
  isActive: boolean;
  dbFileName: string;
  dbPath: string;
  createdAt: string;
  lastUsedAt: string | null;
}

export interface ProfileListDto {
  activeProfileId: string;
  profiles: ProfileDto[];
}

export type ImportFileFormatDto = 'CSV' | 'XLSX';
export type ImportPreviewStatusDto = 'READY' | 'NEEDS_MAPPING';

export interface ImportFileInputDto {
  accountId?: string;
  institution?: BankInstitutionDto;
  fileName: string;
  format: ImportFileFormatDto;
  text?: string;
  base64?: string;
  mapping?: ImportColumnMappingDto | null;
  profileName?: string | null;
}

export interface ImportColumnMappingDto {
  operationDate: string;
  bookingDate?: string | null;
  description: string;
  counterpartyName?: string | null;
  transactionTitle?: string | null;
  operationType?: string | null;
  amount: string | null;
  debit?: string | null;
  credit?: string | null;
  currency?: string | null;
  type?: string | null;
  category?: string | null;
}

export interface ImportPreviewRowDto {
  rowNumber: number;
  operationDate: string | null;
  bookingDate?: string | null;
  description: string | null;
  counterpartyName?: string | null;
  transactionTitle?: string | null;
  operationType?: string | null;
  amountMinor: string | null;
  currency: string | null;
  type: TransactionTypeDto | null;
  errors: string[];
}

export interface ImportPreviewDto {
  status: ImportPreviewStatusDto;
  institution?: BankInstitutionDto;
  parserName: string;
  format: ImportFileFormatDto;
  columns: string[];
  mapping?: ImportColumnMappingDto | null;
  rows: ImportPreviewRowDto[];
  errors: string[];
}

export interface ImportSkippedRowDto {
  rowNumber: number;
  operationDate: string | null;
  bookingDate?: string | null;
  description: string | null;
  counterpartyName?: string | null;
  transactionTitle?: string | null;
  amountMinor: string | null;
  currency: string | null;
  reason: string;
}

export interface ImportResultDto {
  batchId: string;
  accountId?: string;
  fileName: string;
  rowCount: number;
  importedCount: number;
  skippedCount: number;
  skippedRows: ImportSkippedRowDto[];
  errors: string[];
}

export interface BrokerAutofillRuleDto {
  /** Tekst do znalezienia w wierszu (bez wielkości liter i polskich znaków). */
  contains: string;
  /** Kolumna do przeszukania; puste = dowolna kolumna. */
  column?: string | null;
  ticker?: string | null;
  side?: TradeSideDto | null;
}

export interface BrokerTradeImportMappingDto {
  defaults?: Record<string, string>;
  /** Reguły konta uzupełniające ticker i operację, gdy plik ich nie ma. */
  rules?: BrokerAutofillRuleDto[];
  /** Co oznaczają wartości w kolumnie operacji, np. „+” = BUY, „-” = SELL. */
  sideValues?: Array<{ value: string; side: TradeSideDto }>;
  /** Ticker wpisany dla pojedynczego wiersza podglądu (numer wiersza → ticker); dotyczy tylko tego pliku. */
  rowTickers?: Record<string, string>;
  /** Operacja ze znaku kolumny (np. ujemna kwota = kupno). */
  sideSign?: { column: string; negativeIs: TradeSideDto } | null;
  /** Dopasowanie tickera do instrumentów w aplikacji po ISIN lub nazwie (domyślnie włączone). */
  matchInstruments?: boolean;
  isin?: string | null;
  executedAt: string;
  ticker?: string | null;
  instrumentName?: string | null;
  instrumentType?: string | null;
  providerSymbol?: string | null;
  exchange?: string | null;
  side: string;
  quantity: string;
  price: string;
  commission?: string | null;
  tax?: string | null;
  currency?: string | null;
}

export interface BrokerTradeImportPreviewRowDto {
  rowNumber: number;
  executedAt: string | null;
  ticker: string | null;
  instrumentName: string | null;
  providerSymbol: string | null;
  side: TradeSideDto | null;
  quantity: string | null;
  priceMinor: string | null;
  currency: string | null;
  errors: string[];
  /** Co aplikacja uzupełniła sama, np. „ticker: reguła „Orlen””. */
  autofilled?: string[];
}

export interface BrokerTradeImportPreviewDto {
  status: ImportPreviewStatusDto;
  /** Do 20 różnych wartości z każdej kolumny — do opisania, co oznaczają. */
  columnValues?: Record<string, string[]>;
  /** Łączna liczba wierszy w pliku (podgląd może pokazać mniej). */
  totalRows?: number;
  parserName: string;
  format: ImportFileFormatDto;
  columns: string[];
  mapping: BrokerTradeImportMappingDto | null;
  rows: BrokerTradeImportPreviewRowDto[];
  errors: string[];
}

export interface BrokerTradeImportSkippedRowDto extends BrokerTradeImportPreviewRowDto {
  reason: string;
}

export interface BrokerTradeImportResultDto {
  accountId: string;
  fileName: string;
  rowCount: number;
  importedTrades: number;
  skippedCount: number;
  skippedRows: BrokerTradeImportSkippedRowDto[];
  errors: string[];
}

export interface RecurringPaymentDto {
  id: string;
  accountId: string;
  name: string;
  amountMinor: string;
  currency: string;
  categoryId?: string | null;
  frequency: 'MONTHLY' | 'YEARLY';
  monthOfYear?: number | null;
  dayOfMonth: number;
  reminderDaysBefore?: number | null;
  url?: string | null;
  note?: string | null;
  isActive: boolean;
  nextPaymentDate: string;
  daysUntilNextPayment: number;
  createdAt: string;
  updatedAt: string;
}

export interface UpsertRecurringPaymentInputDto {
  id?: string;
  accountId: string;
  name: string;
  amountMinor: string;
  currency?: string;
  categoryId?: string | null;
  frequency?: 'MONTHLY' | 'YEARLY';
  monthOfYear?: number | null;
  dayOfMonth: number;
  reminderDaysBefore?: number | null;
  url?: string | null;
  note?: string | null;
  isActive?: boolean;
}

export interface NoteDto {
  id: string;
  title: string;
  body: string;
  createdAt: string;
  updatedAt: string;
}

export interface UpsertNoteInputDto {
  id?: string;
  title: string;
  body: string;
}

export interface PortfolioAllocationTargetDto {
  classKey: string;
  name: string;
  targetPct: number;
  updatedAt: string;
}

export interface UpdateCategoryInputDto {
  id: string;
  name?: string;
  kind?: CategoryKindDto;
  parentId?: string | null;
  color?: string | null;
  icon?: string | null;
  isActive?: boolean;
}

export interface CategorizationRuleDto {
  id: string;
  priority: number;
  field: 'DESCRIPTION' | 'COUNTERPARTY' | 'OPERATION_TYPE' | 'AMOUNT';
  matchType: 'CONTAINS' | 'STARTS_WITH' | 'EQUALS' | 'REGEX';
  pattern: string;
  categoryId: string;
  isLearned: boolean;
  isEnabled: boolean;
  hitCount: number;
}

export interface CategorizationSuggestionGroupDto {
  id: string;
  label: string;
  transactionIds: string[];
  transactionCount: number;
  samples: Array<{ id: string; date: string; description: string; counterparty: string | null; amount: MoneyDto }>;
  suggestedCategoryId: string | null;
  suggestedCategoryName: string | null;
  confidence: number;
  reason: string;
  rule: {
    field: CategorizationRuleDto['field'];
    matchType: CategorizationRuleDto['matchType'];
    pattern: string;
  };
}

export interface ImportCategoriesAndRulesResultDto {
  importedCategories: number;
  updatedCategories: number;
  importedRules: number;
  updatedRules: number;
  skippedRows: Array<{ rowNumber: number; reason: string }>;
}

export interface FxStatusDto {
  complete:boolean;
  source:'NBP';
  missingCurrencies:string[];
  warnings:string[];
  rates:Array<{currency:string;rate:number;date:string | null;mode:'CURRENT' | 'HISTORICAL'}>;
}

export interface DashboardSummaryDto {
  fx?: FxStatusDto;
  cashBalance: MoneyDto;
  monthlyIncome: MoneyDto;
  monthlyExpense: MoneyDto;
  monthlyCashflow: MoneyDto;
  portfolioValue: MoneyDto;
  portfolioPnl: MoneyDto;
  portfolioValuePln?: MoneyDto;
  portfolioUnrealizedPnlPln?: MoneyDto;
  portfolioCashPln?: MoneyDto;
  portfolioNetDepositsPln?: MoneyDto;
  bondsValue: MoneyDto;
  bondsUnrealizedPnl?: MoneyDto;
  depositsValue: MoneyDto;
  depositsUnrealizedPnl?: MoneyDto;
  netWorth: MoneyDto;
  expensesByCategory: Array<{ categoryId: string | null; categoryName: string; amountMinor: string; currency: string }>;
  expensesByCategoryMonthly: Array<{ month: string; categoryId: string | null; categoryName: string; amountMinor: string; currency: string }>;
  monthlySeries: Array<{ month: string; incomeMinor: string; expenseMinor: string; cashflowMinor: string; netWorthMinor: string }>;
}

export type InstrumentTypeDto = 'STOCK' | 'ETF' | 'FUND' | 'BOND_MARKET' | 'CRYPTO' | 'OTHER';
export type TradeSideDto = 'BUY' | 'SELL';
export type QuoteProviderDto = 'AUTO' | 'YAHOO' | 'STOOQ' | 'BIZNESRADAR' | 'MANUAL';

export interface InstrumentDto {
  id: string;
  ticker: string;
  isin: string | null;
  name: string;
  type: InstrumentTypeDto;
  currency: string;
  exchange: string | null;
  providerSymbol: string | null;
  quoteProvider: QuoteProviderDto;
}

export interface PortfolioPositionDto {
  id: string;
  accountId: string;
  instrumentId: string;
  ticker: string;
  name: string;
  instrumentType: InstrumentTypeDto;
  providerSymbol: string | null;
  quoteProvider: QuoteProviderDto;
  quoteSource: string | null;
  quoteDate: string | null;
  quantity: string;
  avgPrice: MoneyDto;
  currentPrice: MoneyDto | null;
  value: MoneyDto;
  pnl: MoneyDto;
  realizedPnl: MoneyDto | null;
  returnPct: number;
  dailyChangePct: number | null;
  status: 'OPEN' | 'CLOSED';
  openedAt: string;
  closedAt: string | null;
  lots?: PortfolioPositionLotDto[];
}

export interface PortfolioPositionLotDto {
  originalQuantity?: string;
  id: string;
  executedAt: string;
  side: TradeSideDto;
  quantity: string;
  price: MoneyDto;
  commission: MoneyDto;
  tax: MoneyDto;
  value: MoneyDto;
}

export interface TradeDto {
  id: string;
  accountId: string;
  instrumentId: string;
  ticker: string;
  side: TradeSideDto;
  quantity: string;
  price: MoneyDto;
  commission: MoneyDto;
  tax: MoneyDto;
  currency: string;
  executedAt: string;
}

export interface PortfolioSummaryDto {
  fx?: FxStatusDto;
  totalValue: MoneyDto;
  totalPnl: MoneyDto;
  positions: PortfolioPositionDto[];
  recentTrades: TradeDto[];
  xtbAccounts: XtbPortfolioAccountSummaryDto[];
  fxRatesPln?: Array<{ currency: string; rate: number; date?: string }>;
  allocationByCurrency: Array<{ currency: string; valueMinor: string; sharePct: number }>;
  allocationByAssetType: Array<{ type: InstrumentTypeDto; valueMinor: string; sharePct: number }>;
}

export type CustomAssetTypeDto = 'REAL_ESTATE' | 'PRECIOUS_METAL' | 'DEPOSIT' | 'CASH_OUTSIDE_BANK' | 'PRIVATE_LOAN' | 'OTHER';
export type LiabilityTypeDto = 'MORTGAGE' | 'CREDIT_CARD' | 'LOAN' | 'LEASING' | 'OTHER';
export type FinancialGoalTypeDto = 'EMERGENCY_FUND' | 'SAVING' | 'INVESTMENT_LIMIT' | 'DEBT_PAYDOWN' | 'OTHER';

export interface CustomAssetDto {
  currentValuePln?: MoneyDto | null;
  includeInDashboard?: boolean;
  id: string;
  name: string;
  type: CustomAssetTypeDto;
  currentValue: MoneyDto;
  purchaseValue: MoneyDto | null;
  valuationDate: string;
  note?: string | null;
  isActive: boolean;
}

export interface LiabilityDto {
  currentBalancePln?: MoneyDto | null;
  id: string;
  name: string;
  type: LiabilityTypeDto;
  currentBalance: MoneyDto;
  interestRateBps?: number | null;
  monthlyPayment: MoneyDto | null;
  dueDate?: string | null;
  note?: string | null;
  isActive: boolean;
}

export interface FinancialGoalDto {
  id: string;
  name: string;
  type: FinancialGoalTypeDto;
  targetAmount: MoneyDto;
  currentAmount: MoneyDto;
  progressPct: number;
  targetDate?: string | null;
  note?: string | null;
  isArchived: boolean;
}

export interface MonthlyBudgetDto {
  pln?: {planned:MoneyDto;actual:MoneyDto;remaining:MoneyDto;rollover:MoneyDto};
  fx?: FxStatusDto;
  id: string;
  year: number;
  month: number;
  categoryId?: string | null;
  categoryName: string;
  planned: MoneyDto;
  actual: MoneyDto;
  remaining: MoneyDto;
  rollover: MoneyDto;
}

export interface CreateCustomAssetInputDto {
  name?: string;
  type: CustomAssetTypeDto;
  currentValueMinor: string;
  purchaseValueMinor?: string | null;
  currency?: string;
  valuationDate: string;
  note?: string | null;
}

export interface CreateLiabilityInputDto {
  name?: string;
  type: LiabilityTypeDto;
  currentBalanceMinor: string;
  currency?: string;
  interestRateBps?: number | null;
  monthlyPaymentMinor?: string | null;
  dueDate?: string | null;
  note?: string | null;
}

export interface CreateFinancialGoalInputDto {
  name?: string;
  type?: FinancialGoalTypeDto;
  targetAmountMinor?: string;
  currentAmountMinor?: string;
  currency?: string;
  targetDate?: string | null;
  note?: string | null;
}

export interface UpdateFinancialGoalInputDto {
  id: string;
  name?: string;
  type?: FinancialGoalTypeDto;
  targetAmountMinor?: string;
  currentAmountMinor?: string;
  currency?: string;
  targetDate?: string | null;
  note?: string | null;
  isArchived?: boolean;
}

export interface CreateMonthlyBudgetInputDto {
  year: number;
  month: number;
  categoryId?: string | null;
  categoryName: string;
  plannedMinor: string;
  rolloverMinor?: string;
  currency?: string;
}

export interface CreateAnnualBudgetInputDto extends Omit<CreateMonthlyBudgetInputDto, 'month'> {}

export interface UpdateMonthlyBudgetInputDto {
  id: string;
  categoryId?: string | null;
  categoryName?: string;
  plannedMinor?: string;
  rolloverMinor?: string;
  currency?: string;
}

export interface BenchmarkSnapshotDto {
  id: string;
  symbol: string;
  name: string;
  date: string;
  value: MoneyDto;
  source?: string;
}

export interface CreateBenchmarkSnapshotInputDto {
  symbol: string;
  name?: string;
  date: string;
  valueMinor: string;
  currency?: string;
  source?: string;
}

export type DepositCapitalizationDto = 'END' | 'MONTHLY' | 'QUARTERLY' | 'YEARLY';

export interface SavingsPayoutDto {
  requestId?: string;
  isPartial?: boolean;
  kind: 'DEPOSIT' | 'BOND' | 'OTHER';
  productId: string;
  accountId: string;
  amountMinor: string;
  currency: string;
  date: string;
  transactionId: string;
  name: string;
}
export interface WithdrawSavingInputDto {
  requestId?: string;
  closeProduct?: boolean;
  kind: SavingsPayoutDto['kind'];
  productId: string;
  accountId: string;
  amountMinor: string;
  date: string;
  transactionId?: string | null;
}
export interface BankDepositDto {
  pln?: {principal:MoneyDto;accruedInterest:MoneyDto;interestToDate:MoneyDto;tax:MoneyDto;projectedValue:MoneyDto};
  fx?: FxStatusDto;
  withdrawals?: SavingsPayoutDto[];
  originalProjectedValue?: MoneyDto;
  payout?: SavingsPayoutDto;
  id: string;
  accountId: string | null;
  accountName: string | null;
  name: string;
  principal: MoneyDto;
  startDate: string;
  months: number;
  annualRateBps: number;
  capitalization: DepositCapitalizationDto;
  includeBelkaTax?: boolean;
  maturityDate: string;
  /** Odsetki netto za cały okres lokaty, także przed jej końcem. */
  accruedInterest: MoneyDto;
  /** Odsetki netto narosłe do dziś; tylko one wchodzą do dzisiejszego stanu oszczędności. */
  interestToDate: MoneyDto;
  tax: MoneyDto;
  projectedValue: MoneyDto;
  isMatured: boolean;
  createdAt: string;
}

export interface CreateBankDepositInputDto {
  accountId?: string;
  name?: string;
  principalMinor: string;
  currency?: string;
  startDate: string;
  months: number;
  annualRateBps: number;
  capitalization: DepositCapitalizationDto;
  includeBelkaTax?: boolean;
}

export type SavingsContributionSourceDto = 'USER' | 'EMPLOYER';

export interface EmployeeSavingsContributionDto {
  id: string;
  amount: MoneyDto;
  contributionDate: string;
  source: SavingsContributionSourceDto;
  accruedInterest: MoneyDto;
  currentValue: MoneyDto;
  createdAt: string;
}

export interface EmployeeSavingsPlanDto {
  fx?: FxStatusDto;
  accruedInterestPln?: MoneyDto;
  payout?: SavingsPayoutDto;
  id: string;
  accountId: string;
  accountName: string | null;
  name: string;
  currency: string;
  annualRateBps: number;
  principal: MoneyDto;
  accruedInterest: MoneyDto;
  currentValue: MoneyDto;
  currentValuePln: MoneyDto | null;
  contributions: EmployeeSavingsContributionDto[];
  createdAt: string;
}

export interface CreateEmployeeSavingsPlanInputDto {
  accountId: string;
  name: string;
  currency: string;
  annualRateBps: number;
  initialAmountMinor: string;
  initialContributionDate: string;
  initialSource: SavingsContributionSourceDto;
}

export interface AddEmployeeSavingsContributionInputDto {
  planId: string;
  amountMinor: string;
  currency: string;
  contributionDate: string;
  source: SavingsContributionSourceDto;
}

export interface WealthOverviewDto {
  fx?: FxStatusDto;
  cashBalance: MoneyDto;
  portfolioValue: MoneyDto;
  bondsValue: MoneyDto;
  depositsValue: MoneyDto;
  customAssetsValue: MoneyDto;
  liabilitiesValue: MoneyDto;
  assetsTotal: MoneyDto;
  netWorth: MoneyDto;
  emergencyFundMonths: number | null;
  assetsByClass: Array<{ name: string; valueMinor: string; sharePct: number }>;
  customAssets: CustomAssetDto[];
  liabilities: LiabilityDto[];
  goals: FinancialGoalDto[];
}

export interface ClosedInvestmentDto {
  pln?: {purchaseValue:MoneyDto;saleValue:MoneyDto;profitLoss:MoneyDto};
  id: string;
  accountId?: string;
  ticker: string;
  instrumentName: string;
  volume: string;
  openTime: string;
  closeTime: string;
  purchaseValue: MoneyDto;
  saleValue: MoneyDto;
  profitLoss: MoneyDto;
  returnPct: number;
  holdingDays: number;
}

export interface DividendMonthlyDto {
  month: string;
  grossMinor: string;
  taxMinor?: string;
  netMinor: string;
  currency?: string;
}

export interface HeatmapItemDto {
  name?: string;
  accountId?: string;
  ticker: string;
  valueMinor: string;
  returnPct: number;
  currency?: string;
}

export interface BenchmarkComparisonDto {
  symbol: string;
  name?: string;
  returnPct: number | null;
  dataPoints: number;
}

export interface PortfolioAccountSeriesPointDto {
  pln?: {accountValueMinor:string;netDepositsMinor:string;profitLossMinor:string};
  period: string;
  accountId?: string | null;
  accountName: string;
  accountValueMinor: string;
  netDepositsMinor: string;
  profitLossMinor: string;
  currency?: string;
}

export interface PortfolioAnalyticsDto {
  fx?: FxStatusDto;
  totalValue: MoneyDto;
  totalPnl: MoneyDto;
  twrPct: number | null;
  irrPct: number | null;
  nominalReturnPct: number | null;
  heatmap: HeatmapItemDto[];
  closedInvestments: ClosedInvestmentDto[];
  dividendsByMonth: DividendMonthlyDto[];
  benchmarkComparisons: BenchmarkComparisonDto[];
  accountSeriesByDay: PortfolioAccountSeriesPointDto[];
  accountSeriesByMonth: PortfolioAccountSeriesPointDto[];
  accountSeriesByWeek: PortfolioAccountSeriesPointDto[];
  accountSeriesByYear: PortfolioAccountSeriesPointDto[];
}

export type XtbCashOperationTypeDto =
  | 'STOCK_PURCHASE'
  | 'STOCK_SELL'
  | 'DIVIDEND'
  | 'WITHHOLDING_TAX'
  | 'DEPOSIT'
  | 'WITHDRAWAL'
  | 'FREE_FUNDS_INTEREST'
  | 'FREE_FUNDS_INTEREST_TAX'
  | 'IKE_DEPOSIT'
  | 'IKZE_DEPOSIT'
  | 'OTHER';

export interface XtbCashOperationDto {
  id: string;
  accountId?: string;
  type: XtbCashOperationTypeDto;
  rawType: string;
  ticker: string | null;
  instrumentName: string | null;
  time: string;
  amount: MoneyDto;
  externalId: string;
  comment: string | null;
  product: string | null;
}

export interface XtbClosedPositionDto {
  pln?: {purchaseValue:MoneyDto;saleValue:MoneyDto;profitLoss:MoneyDto};
  id: string;
  accountId?: string;
  positionId: string;
  instrument: string;
  category?: string | null;
  ticker: string;
  rawType: string | null;
  instrumentName: string;
  side: TradeSideDto;
  volume: string;
  openPrice: MoneyDto;
  openTime: string;
  closePrice: MoneyDto;
  closeTime: string;
  product: string | null;
  profitLoss: MoneyDto;
  grossProfit: MoneyDto;
  purchaseValue: MoneyDto;
  saleValue: MoneyDto;
  commission: MoneyDto;
  stopLoss: MoneyDto | null;
  takeProfit: MoneyDto | null;
  margin: MoneyDto | null;
  swap: MoneyDto | null;
  rollover: MoneyDto | null;
  openConversionRate: string | null;
  closeConversionRate: string | null;
  closeOrigin: string | null;
  comment: string | null;
}

export interface XtbInstrumentAliasDto {
  id: string;
  broker: string;
  brokerTicker: string;
  brokerName: string | null;
  ticker: string;
  exchange: string | null;
  providerSymbol: string | null;
  confidence: number;
}

export interface XtbPortfolioAccountSummaryDto {
  fx?: FxStatusDto;
  netDepositsPln?: MoneyDto;
  accountId?: string;
  accountName: string;
  kind: BrokerAccountKindDto | null;
  currency?: string;
  cashBalance: MoneyDto;
  portfolioValue: MoneyDto;
  totalValue: MoneyDto;
  totalPnl: MoneyDto;
  netDeposits: MoneyDto;
  dividendNet: MoneyDto;
  taxAndFees: MoneyDto;
  openPositionsCount: number;
  closedPositionsCount: number;
  cashOperationsCount: number;
  positions: PortfolioPositionDto[];
  recentCashOperations: XtbCashOperationDto[];
  closedPositions: XtbClosedPositionDto[];
}

export interface MarketQuoteRefreshItemDto {
  instrumentId: string;
  ticker: string;
  providerSymbol: string;
  source?: string;
  status: 'OK' | 'NOT_FOUND' | 'ERROR';
  price: MoneyDto | null;
  dailyChangePct: number | null;
  message: string | null;
}

export interface MarketQuoteRefreshResultDto {
  refreshedCount: number;
  dailyChangePct: number | null;
  items: MarketQuoteRefreshItemDto[];
  updatedAt: string;
}

export interface XtbImportResultDto {
  importedCashOperations: number;
  importedClosedPositions: number;
  importedTrades: number;
  importedDividends: number;
  aliasesCreated: number;
  warnings: string[];
  errors: string[];
}

export interface CreateTradeInputDto {
  accountId?: string;
  ticker: string;
  instrumentName: string;
  instrumentType: InstrumentTypeDto;
  providerSymbol?: string | null;
  quoteProvider?: QuoteProviderDto;
  exchange?: string | null;
  currency?: string;
  side: TradeSideDto;
  quantity: string;
  priceMinor: string;
  commissionMinor?: string;
  taxMinor?: string;
  executedAt: string;
  externalId?: string | null;
  sourceType?: string | null;
  autoFundCash?: boolean;
  autoFundCashAmountMinor?: string | null;
}

export interface PriceQuoteInputDto {
  ticker: string;
  currency?: string;
  closeMinor: string;
  date: string;
  source?: string;
}

export type BondTypeDto = 'OTS' | 'ROR' | 'DOR' | 'TOS' | 'COI' | 'EDO';
export type InterestHandlingDto = 'PAYOUT' | 'CAPITALIZED';
export type PayoutFrequencyDto = 'AT_MATURITY' | 'MONTHLY' | 'ANNUAL';
export type IndexationTypeDto = 'NONE' | 'CPI' | 'REFERENCE_RATE';

export interface BondDto {
  id: string;
  accountId: string | null;
  type: BondTypeDto;
  seriesCode: string;
  purchaseDate: string;
  maturityDate: string;
  nominalValue: MoneyDto;
  quantity: number;
  firstPeriodRateBps: number;
  marginBps: number;
  indexation: IndexationTypeDto;
  interestHandling: InterestHandlingDto;
  payoutFrequency: PayoutFrequencyDto;
  isRedeemed: boolean;
  redeemedAt: string | null;
  earlyRedemptionFee: MoneyDto;
}

export interface BondValuationDto extends BondDto {
  pln?: {nominalValue:MoneyDto;accruedInterest:MoneyDto;earlyRedemptionFee:MoneyDto;currentValue:MoneyDto;projectedRedemptionValue:MoneyDto;realizedProfit:MoneyDto};
  fx?: FxStatusDto;
  payout?: SavingsPayoutDto;
  currentValue: MoneyDto;
  accruedInterest: MoneyDto;
  grossAccruedInterest: MoneyDto;
  projectedRedemptionValue: MoneyDto;
  realizedProfit: MoneyDto | null;
  returnPct: number;
  currentRateBps: number;
  /** Odsetki z zakończonych okresów, już wypłacone właścicielowi (przed podatkiem). Nie wchodzą do wartości obligacji. */
  paidInterest: MoneyDto;
}

export interface CreateBondInputDto {
  accountId?: string | null;
  type: BondTypeDto;
  seriesCode: string;
  purchaseDate: string;
  maturityDate: string;
  nominalValueMinor: string;
  quantity: number;
  firstPeriodRateBps: number;
  marginBps?: number;
  indexation?: IndexationTypeDto;
  interestHandling?: InterestHandlingDto;
  payoutFrequency?: PayoutFrequencyDto;
  earlyRedemptionFeeMinor?: string;
}

export interface UpdateBondInputDto {
  id: string;
  accountId?: string | null;
  type?: BondTypeDto;
  seriesCode?: string;
  purchaseDate?: string;
  maturityDate?: string;
  nominalValueMinor?: string;
  quantity?: number;
  firstPeriodRateBps?: number;
  marginBps?: number;
  indexation?: IndexationTypeDto;
  interestHandling?: InterestHandlingDto;
  payoutFrequency?: PayoutFrequencyDto;
  isRedeemed?: boolean;
  earlyRedemptionFeeMinor?: string;
}

export interface ReportDto {
  fx?: FxStatusDto;
  monthly: Array<{ month: string; incomeMinor: string; expenseMinor: string; cashflowMinor: string }>;
  yearly: Array<{ year: string; incomeMinor: string; expenseMinor: string; cashflowMinor: string }>;
  categories: Array<{ categoryId: string | null; categoryName: string; amountMinor: string }>;
  categoryMonthly: Array<{ month: string; categoryId: string | null; categoryName: string; amountMinor: string }>;
  categoryTransactions: Array<{ id: string; categoryId: string | null; categoryName: string; bookingDate: string; accountName: string; counterpartyName: string | null; title: string; operationType: string | null; amountMinor: string; amountPlnMinor?: string; currency: string }>;
}

export interface BackupDto {
  fileName: string;
  path: string;
  createdAt: string;
  sizeBytes: number;
}

export type BackupScheduleFrequencyDto = 'DISABLED' | 'WEEKLY' | 'MONTHLY';

export type BackupRetentionModeDto = 'OFF' | 'KEEP_LAST' | 'MAX_AGE';
export interface BackupRetentionDto {
  mode: BackupRetentionModeDto;
  keepLast: number;
  maxAgeDays: number;
}

export interface BackupScheduleDto {
  frequency: BackupScheduleFrequencyDto;
  lastBackupAt: string | null;
  lastBackupFileName: string | null;
  /** Automatyczne usuwanie starych kopii (domyślnie wyłączone). */
  retention?: BackupRetentionDto;
}

/** Rodzaj punktu cofnięcia: kopie sprzed importu są trzymane osobno, żeby nie wypychały ich drobne operacje. */
/** IMPORT — import pliku; MAJOR — duża operacja (czyszczenie konta, reset, usunięcie konta); OPERATION — drobna zmiana. Każdy rodzaj ma osobny limit kopii. */
export type UndoPointKind = 'IMPORT' | 'MAJOR' | 'OPERATION';

/** Punkt cofnięcia: kopia bazy zapisana tuż przed operacją (import, usunięcie, zmiana hurtowa, reset). */
export interface UndoPointDto {
  id: string;
  label: string;
  createdAt: string;
  fileName: string;
  /** Brak w punktach zapisanych przez starsze wersje — wtedy rozpoznajemy import po etykiecie. */
  kind?: UndoPointKind;
}

export interface RestoreBackupResultDto {
  restoredFrom: BackupDto;
  safetyBackup: BackupDto;
  restartRequired: boolean;
}

export type DashboardMonthsModeDto = 'LAST_MONTHS' | 'ALL' | 'RANGE';

export interface DashboardSettingsDto {
  mode: DashboardMonthsModeDto;
  months: number;
  dateFrom: string | null;
  dateTo: string | null;
  positionRiskProfile: 'DEFENSIVE' | 'BALANCED' | 'AGGRESSIVE';
  refreshOnStartup: boolean;
  attentionCenter: {
    recurringPayments: boolean;
    investmentAnalysis: boolean;
    deposits: boolean;
    bonds: boolean;
    liabilities: boolean;
    dataQuality: boolean;
    budgetsAndGoals: boolean;
  };
  /** Kafle Dashboardu ukryte przez użytkownika (np. 'budgets'). */
  hiddenTiles: string[];
}

export type DataQualitySeverityDto = 'CRITICAL' | 'WARNING' | 'INFO';

export interface DataQualityIssueItemDto {
  id: string;
  label: string;
  details: string;
}

export interface DataQualityIssueDto {
  id: string;
  severity: DataQualitySeverityDto;
  title: string;
  description?: string;
  count: number;
  items: DataQualityIssueItemDto[];
}

export interface DataQualityReportDto {
  generatedAt: string;
  score: number;
  summary: {
    total: number;
    critical: number;
    warning: number;
    info: number;
  };
  issues: DataQualityIssueDto[];
}
