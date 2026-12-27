
import { correctClosedOn, readClosedOn, rememberClosedOn } from './accountClosedOn';
import { isGpwHoliday } from '@shared/workdays';
import { matchInstrument, ruleFor, sideFromSign, sideFromValues } from './brokerAutofill';
import { createHash, randomUUID } from 'node:crypto';
import { calculateCurrentPortfolioMetrics } from '@shared/portfolioMetrics';
import { visibleTransactionScope } from '@main/infrastructure/persistence/transactionScope';
import type { PrismaClient } from '@main/infrastructure/persistence/generated';
import { ForeignExchange, FxContext, fxDate } from './ForeignExchange';
import { convertPortfolioSeries, periodEndDate } from './portfolioFxSeries';
import type {
  FxStatusDto,
  AccountDto,
  BackupDto,
  BenchmarkComparisonDto,
  BondDto,
  BrokerAccountKindDto,
  BondValuationDto,
  CategoryDto,
  CategorizationRuleDto,
  CategorizationSuggestionGroupDto,
  ImportCategoriesAndRulesResultDto,
  BankDepositDto,
  BankInstitutionDto,
  AccountVisibilityDto,
  BrokerTradeImportMappingDto,
  BrokerTradeImportPreviewDto,
  BrokerTradeImportPreviewRowDto,
  BrokerTradeImportResultDto,
  CreateBondInputDto,
  CreateBankDepositInputDto,
  CreateEmployeeSavingsPlanInputDto,
  AddEmployeeSavingsContributionInputDto,
  EmployeeSavingsPlanDto,
  CreateBenchmarkSnapshotInputDto,
  CreateCustomAssetInputDto,
  CreateFinancialGoalInputDto,
  CreateLiabilityInputDto,
  CreateMonthlyBudgetInputDto,
  CreateAnnualBudgetInputDto,
  CreateTradeInputDto,
  DashboardSettingsDto,
  DashboardSummaryDto,
  DataQualityIssueDto,
  DataQualityReportDto,
  ImportFileFormatDto,
  ImportFileInputDto,
  ClosedInvestmentDto,
  CustomAssetDto,
  CustomAssetTypeDto,
  DividendMonthlyDto,
  FinancialGoalDto,
  InstrumentDto,
  InstrumentTypeDto,
  LiabilityDto,
  LiabilityTypeDto,
  MoneyDto,
  MarketQuoteRefreshResultDto,
  MonthlyBudgetDto,
  NoteDto,
  PortfolioAllocationTargetDto,
  PortfolioAnalyticsDto,
  PortfolioAccountSeriesPointDto,
  PortfolioPositionDto,
  PortfolioSummaryDto,
  PriceQuoteInputDto,
  RecurringPaymentDto,
  ReportDto,
  TradeDto,
  TransactionDto,
  UpdateBondInputDto,
  UpdateFinancialGoalInputDto,
  UpdateMonthlyBudgetInputDto,
  UpdateTransactionInput,
  UpsertNoteInputDto,
  UpsertRecurringPaymentInputDto,
  XtbCashOperationDto,
  XtbClosedPositionDto,
  WealthOverviewDto,
  XtbImportResultDto,
  XtbPortfolioAccountSummaryDto
} from '@shared/types/dto';
import { parseRawTable, parseRawWorkbook, repairMojibakePolish } from '@main/infrastructure/importing/textTable';
import { findColumn, parseAmountMinor as parseImportAmountMinor, parseDate as parseImportDate } from '@main/infrastructure/importing/parsers/common';
import { fetchMarketResponse } from '@main/infrastructure/market/limitedFetch';
import { publishedBondRates } from '@main/infrastructure/market/treasuryBondRates';
import { addBondMonths, bondPeriodIndexAt, bondTerms, buildBondPeriods, payoutBondValuation, type BondPeriod } from './bondInterest';
import { yahooSymbolCandidates as sharedYahooSymbolCandidates } from '@domowy-portfel/core/src/yahooSymbols';
import {
  isXtbCommission, parseXtbCash, parseXtbClosed, xtbCashIdentity, xtbClosedIdentity, xtbFileCurrency, xtbInstrument, xtbMinor, xtbReportRange, xtbTables, xtbTradeComment,
  type XtbCashRecord, type XtbClosedRecord, type XtbRange
} from '@domowy-portfel/core/src/xtbReport';
import { quoteCurrencyUnit } from '@shared/investments/quoteCurrency';
import { duplicateRuleRemovals } from '@shared/ruleDuplicates';
import { accountOwnerRelationWhere, inferredTaxTreatment, isTaxTreatmentAllowed } from '@shared/accountOwnership';
import { quoteIntegrityReason } from '@shared/investments/quoteIntegrity';
import { warsawToday } from '@shared/warsawToday';
import { REFRESH_REPORT_LIMIT, type RefreshIssue, type RefreshReport } from '@shared/refresh/refreshIssues';
import { DEFAULT_CATEGORIES, DEFAULT_CATEGORIZATION_RULES, type DefaultCategorizationRule } from './defaultCategories';
import { readSavingsPayouts, settleSaving } from './savingsPayouts';
import type { WithdrawSavingInputDto, SavingsPayoutDto } from '@shared/types/dto';

type CategoriesRulesImportInput = {
  fileName: string;
  format: ImportFileFormatDto;
  text?: string;
  base64?: string;
};

type BrokerTradeImportInput = {
  accountId: string;
  fileName: string;
  format: ImportFileFormatDto;
  text?: string;
  base64?: string;
  mapping?: BrokerTradeImportMappingDto | null;
  profileName?: string | null;
  fallbackTicker?: string | null;
  autoFundCash?: boolean;
};

const PLN = 'PLN';
const BANK_DEPOSITS_SETTING_KEY = 'bank_deposits_v1';
const RECURRING_PAYMENTS_SETTING_KEY = 'recurring_payments_v1';
const NOTES_SETTING_KEY = 'notes_v1';
const PORTFOLIO_ALLOCATION_TARGETS_SETTING_KEY = 'portfolio_allocation_targets_v1';
const DELETED_DEFAULT_CATEGORIES_SETTING_KEY = 'deleted_default_categories_v1';
const DELETED_CATEGORIZATION_RULES_SETTING_KEY = 'deleted_categorization_rules_v1';
const IGNORED_DUPLICATE_GROUPS_SETTING_KEY = 'ignored_duplicate_groups_v1';
const HIDDEN_REPORT_CATEGORY_IDS_SETTING_KEY = 'hidden_report_category_ids_v1';
const DASHBOARD_SETTINGS_KEY = 'dashboard_settings_v1';
const REFRESH_REPORT_KEY = 'last_refresh_report_v1';
const ACCOUNT_SETTINGS_KEY = 'account_settings_v1';
const EMPLOYEE_SAVINGS_KEY = 'employee_savings_v1';
const BROKER_IMPORT_PROFILE_INSTITUTION = 'BROKER_GENERIC';
const BELKA_TAX_BPS = 1900;
const COMMON_CURRENCIES = new Set(['PLN', 'USD', 'EUR', 'GBP', 'CHF', 'CZK', 'NOK', 'SEK', 'DKK']);

const STOP_WORDS = new Set(['PRZELEW', 'PLATNOSC', 'P\u0141ATNO\u015a\u0106', 'KARTA', 'TRANSAKCJA', 'ZAKUP', 'OPERACJA', 'ONLINE', 'INTERNETOWA', 'MOBILE', 'BLIK', 'POS', 'NR', 'UL', 'POLSKA', 'WARSZAWA']);

type AnyRow = Record<string, unknown>;

const XTB_ACCOUNT_PRESETS: Array<{ kind: BrokerAccountKindDto; name: string; currency: string }> = [
  { kind: 'STANDARD_PLN', name: 'XTB - konto PLN', currency: 'PLN' },
  { kind: 'STANDARD_USD', name: 'XTB - konto USD', currency: 'USD' },
  { kind: 'IKE', name: 'XTB - IKE', currency: 'PLN' },
  { kind: 'IKZE', name: 'XTB - IKZE', currency: 'PLN' }
];

/** Odczytany raport XTB, ; wiersze spoza `ranges` zostają w bazie bez zmian. */
export interface XtbRecordSet {
  source: string;
  currency: string | null;
  cash: XtbCashRecord[];
  closed: XtbClosedRecord[];
  ranges: { cash: XtbRange[]; closed: XtbRange[] };
  errors: string[];
}

type XtbImportStats = {
  importedCashOperations: number;
  importedClosedPositions: number;
  importedTrades: number;
  importedDividends: number;
  aliasesCreated: number;
  warnings: string[];
  errors: string[];
};

type BankDepositRow = {
  id: string;
  accountId: string;
  name: string;
  principalMinor: string;
  currency: string;
  startDate: string;
  months: number;
  annualRateBps: number;
  capitalization: BankDepositDto['capitalization'];
  includeBelkaTax: boolean;
  createdAt: string;
};

type RecurringPaymentRow = {
  id: string;
  accountId: string;
  name: string;
  amountMinor: string;
  currency: string;
  categoryId: string | null;
  frequency?: 'MONTHLY' | 'YEARLY';
  monthOfYear?: number | null;
  dayOfMonth: number;
  reminderDaysBefore?: number | null;
  url?: string | null;
  note?: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
};

type NoteRow = {
  id: string;
  title: string;
  body: string;
  createdAt: string;
  updatedAt: string;
};

type PortfolioAllocationTargetRow = PortfolioAllocationTargetDto;

type ParsedBrokerTradeRow = {
  rowNumber: number;
  executedAt: Date | null;
  ticker: string | null;
  instrumentName: string | null;
  instrumentType: InstrumentDto['type'];
  providerSymbol: string | null;
  exchange: string | null;
  side: 'BUY' | 'SELL' | null;
  quantity: string | null;
  priceMinor: bigint | null;
  commissionMinor: bigint;
  taxMinor: bigint;
  currency: string | null;
  errors: string[];
  isin: string | null;
  autofilled: string[];
};


export class FinanceService {

  private readonly fx: ForeignExchange;
  constructor(private readonly prisma: PrismaClient, private readonly atomicXtbImport = false) {
    this.fx = new ForeignExchange(prisma.appSetting);
  }

  private runBatch<T>(operations: Array<PromiseLike<T>>): Promise<T[]> {
    return this.atomicXtbImport ? Promise.all(operations) : this.prisma.$transaction(operations as never) as Promise<T[]>;
  }

  async dataQualityReport(): Promise<DataQualityReportDto> {
    const issues: DataQualityIssueDto[] = [];
    const addIssue = (issue: Omit<DataQualityIssueDto, 'count'> & { count?: number }): void => {
      const count = issue.count ?? issue.items.length;
      if (count <= 0) return;
      issues.push({ ...issue, count });
    };

    const uncategorizedCount = await this.prisma.transaction.count({
      where: { ...visibleTransactionScope, categoryId: null, type: { in: ['EXPENSE', 'INCOME'] } }
    });
    const uncategorized = await this.prisma.transaction.findMany({
      where: { ...visibleTransactionScope, categoryId: null, type: { in: ['EXPENSE', 'INCOME'] } },
      orderBy: { bookingDate: 'desc' },
      take: 8,
      select: { id: true, bookingDate: true, transactionTitle: true, description: true, counterpartyName: true, amountMinor: true, currency: true }
    });
    addIssue({
      id: 'uncategorized-transactions',
      severity: 'WARNING',
      title: 'Transakcje bez kategorii',
      description: 'Te operacje nie trafią poprawnie do budżetów i raportów kategorii.',
      count: uncategorizedCount,
      items: uncategorized.map((tx) => ({
        id: tx.id,
        label: tx.counterpartyName || tx.transactionTitle || tx.description || 'Transakcja bez kategorii',
        details: `${dateOnly(tx.bookingDate)}  ${formatMinorForQuality(BigInt(tx.amountMinor), tx.currency)}`
      }))
    });

    const missingCounterpartyCount = await this.prisma.transaction.count({
      where: { ...visibleTransactionScope, OR: [{ counterpartyName: null }, { counterpartyName: '' }] }
    });
    const missingCounterparty = await this.prisma.transaction.findMany({
      where: { ...visibleTransactionScope, OR: [{ counterpartyName: null }, { counterpartyName: '' }] },
      orderBy: { bookingDate: 'desc' },
      take: 8,
      select: { id: true, bookingDate: true, transactionTitle: true, description: true, amountMinor: true, currency: true, account: { select: { name: true } } }
    });
    addIssue({
      id: 'missing-counterparty',
      severity: 'INFO',
      title: 'Transakcje bez odbiorcy / nadawcy',
      description: 'Brak odbiorcy osłabia automatyczne reguły kategoryzacji i wyszukiwanie.',
      count: missingCounterpartyCount,
      items: missingCounterparty.map((tx) => ({
        id: tx.id,
        label: tx.transactionTitle || tx.description || 'Transakcja bez odbiorcy / nadawcy',
        details: `${dateOnly(tx.bookingDate)} · ${tx.account.name} · ${formatMinorForQuality(BigInt(tx.amountMinor), tx.currency)} · ${tx.description || tx.transactionTitle || 'brak dodatkowego opisu'}`
      }))
    });

    const duplicateCandidates = await this.prisma.transaction.findMany({
      where: { ...visibleTransactionScope },
      orderBy: { bookingDate: 'desc' },
      take: 5000,
      select: { id: true, accountId: true, bookingDate: true, transactionTitle: true, description: true, counterpartyName: true, amountMinor: true, currency: true }
    });
    const ignoredDuplicateGroups = await this.readIgnoredDuplicateGroups();
    const duplicates = findDuplicateTransactionGroups(duplicateCandidates as AnyRow[])
      .filter((group) => !ignoredDuplicateGroups.has(group.id));
    addIssue({
      id: 'possible-duplicates',
      severity: 'WARNING',
      title: 'Możliwe duplikaty transakcji',
      description: 'Sprawdzamy ostatnie 5000 operacji. Podobna data, konto, kwota i opis mogą oznaczać duplikat — warto je przejrzeć po imporcie.',
      count: duplicates.reduce((sum, group) => sum + group.count, 0),
      items: duplicates.slice(0, 8).map((group) => ({
        id: group.id,
        label: group.label,
        details: `${group.count} podobne operacje  ${group.details}`
      }))
    });

    const openInstruments = await this.prisma.instrument.findMany({
      where: { positions: { some: { status: 'OPEN', account: { deletedAt: null } } } },
      include: { quotes: { orderBy: { date: 'desc' }, take: 1 } }
    });
    const staleThreshold = Date.now() - 14 * 24 * 60 * 60 * 1000;
    const missingQuotes = openInstruments.filter((instrument) => !instrument.quotes[0]);
    addIssue({
      id: 'missing-market-prices',
      severity: 'CRITICAL',
      title: 'Otwarte pozycje bez ceny rynkowej',
      description: 'Bez aktualnej ceny wartość portfela, wynik i dashboard mogą być zaniżone albo liczone po koszcie zakupu.',
      items: missingQuotes.slice(0, 8).map((instrument) => ({
        id: instrument.id,
        label: `${instrument.ticker}  ${instrument.name}`,
        details: `Brak notowania - symbol dostawcy: ${instrument.providerSymbol || 'brak'}`
      }))
    });
    const staleQuotes = openInstruments.filter((instrument) => instrument.quotes[0] && instrument.quotes[0]!.date.getTime() < staleThreshold);
    addIssue({
      id: 'stale-market-prices',
      severity: 'WARNING',
      title: 'Nieaktualne ceny rynkowe',
      description: 'Pozycje mają notowania starsze niż 14 dni.',
      items: staleQuotes.slice(0, 8).map((instrument) => ({
        id: instrument.id,
        label: `${instrument.ticker}  ${instrument.name}`,
        details: `Ostatnie notowanie: ${dateOnly(instrument.quotes[0]!.date)}`
      }))
    });

    const instrumentsWithoutProvider = openInstruments.filter((instrument) => !hasUsableProviderSymbol(instrument as unknown as AnyRow));
    addIssue({
      id: 'missing-provider-symbol',
      severity: 'WARNING',
      title: 'Tickery bez symbolu dostawcy',
      description: 'Dla tych instrumentów pobieranie cen może się nie udać.',
      items: instrumentsWithoutProvider.slice(0, 8).map((instrument) => ({
        id: instrument.id,
        label: `${instrument.ticker}  ${instrument.name}`,
        details: `Waluta: ${instrument.currency} - giełda: ${instrument.exchange || 'brak'}`
      }))
    });

    const bonds = await this.prisma.bond.findMany({ include: { periods: { orderBy: { periodIndex: 'asc' } } } });
    const bondsWithoutRates = bonds.filter((bond) => {
      const knownRates = knownBondAnnualRatesBps(bond.seriesCode);
      return knownRates.length === 0 && bond.periods.length === 0 && Number(bond.firstPeriodRateBps ?? 0) === 0;
    });
    addIssue({
      id: 'bonds-without-rates',
      severity: 'CRITICAL',
      title: 'Obligacje bez rozpoznanych stawek',
      description: 'Wycena takich obligacji będzie szacunkowa albo zerowa.',
      items: bondsWithoutRates.slice(0, 8).map((bond) => ({
        id: bond.id,
        label: `${bond.seriesCode}  ${bond.type}`,
        details: `Zakup: ${dateOnly(bond.purchaseDate)} - wykup: ${dateOnly(bond.maturityDate)}`
      }))
    });

    const accountsWithUnknownCurrency = await this.prisma.account.findMany({
      where: { deletedAt: null, isActive: true },
      select: { id: true, name: true, currency: true, type: true }
    });
    const unknownAccounts = accountsWithUnknownCurrency.filter((account) => !COMMON_CURRENCIES.has(account.currency));
    addIssue({
      id: 'unknown-account-currencies',
      severity: 'INFO',
      title: 'Nietypowe waluty kont',
      description: 'Sprawdź, czy waluty są prawidłowe. Nietypowe waluty mogą nie mieć automatycznego przeliczenia.',
      items: unknownAccounts.slice(0, 8).map((account) => ({
        id: account.id,
        label: account.name,
        details: `${account.type}  ${account.currency}`
      }))
    });

    const disabledRulesCount = await this.prisma.categorizationRule.count({ where: { isEnabled: false } });
    if (disabledRulesCount > 0) {
      addIssue({
        id: 'disabled-categorization-rules',
        severity: 'INFO',
        title: 'Wyłączone reguły kategoryzacji',
        description: 'Te reguły są zapisane, ale nie biorą udziału w automatycznej kategoryzacji.',
        count: disabledRulesCount,
        items: []
      });
    }

    const summary = {
      total: issues.reduce((sum, issue) => sum + issue.count, 0),
      critical: issues.filter((issue) => issue.severity === 'CRITICAL').reduce((sum, issue) => sum + issue.count, 0),
      warning: issues.filter((issue) => issue.severity === 'WARNING').reduce((sum, issue) => sum + issue.count, 0),
      info: issues.filter((issue) => issue.severity === 'INFO').reduce((sum, issue) => sum + issue.count, 0)
    };
    const penalty = summary.critical * 12 + summary.warning * 5 + summary.info;
    const cleanedIssues = issues.map(cleanDataQualityIssue);
    return {
      generatedAt: new Date().toISOString(),
      score: Math.max(0, Math.min(100, 100 - penalty)),
      summary,
      issues: cleanedIssues.sort((a, b) => severityWeight(b.severity) - severityWeight(a.severity) || b.count - a.count)
    };
  }
  async ignoreDuplicateTransactionGroup(id: string): Promise<{ ignored: true }> {
    const cleaned = id.trim();
    if (!cleaned) throw new Error('Brak identyfikatora grupy duplikatów');
    const ignored = await this.readIgnoredDuplicateGroups();
    ignored.add(cleaned);
    await this.writeIgnoredDuplicateGroups(ignored);
    return { ignored: true };
  }

  async listCategories(): Promise<CategoryDto[]> {
    await this.ensureDefaultCategorizationDictionary();
    const rows = await this.prisma.category.findMany({
      orderBy: [{ kind: 'asc' }, { isActive: 'desc' }, { name: 'asc' }],
      include: { _count: { select: { transactions: { where: { ...visibleTransactionScope } } } } }
    });
    return this.orderDisplayRows('categories', rows.map(categoryRowToDto), 'name');
  }

  async createCategory(input: { name: string; kind: CategoryDto['kind']; parentId?: string | null; color?: string | null; icon?: string | null }): Promise<CategoryDto> {
    await this.forgetDeletedDefaultCategory(input.name, input.kind);
    const row = await this.prisma.category.create({
      data: {
        id: randomUUID(),
        name: input.name?.trim(),
        kind: input.kind,
      }
    });
    return categoryRowToDto(row as AnyRow);
  }

  async updateCategory(input: { id: string; name?: string; kind?: CategoryDto['kind']; parentId?: string | null; color?: string | null; icon?: string | null; isActive?: boolean }): Promise<CategoryDto> {
    const current = await this.prisma.category.findUnique({ where: { id: input.id } });
    if (!current) throw new Error('Nie znaleziono kategorii');
    const row = await this.prisma.category.update({
      where: { id: input.id },
      data: {
        name: input.name?.trim() || current.name,
        kind: input.kind ?? current.kind,
        parentId: input.parentId === undefined ? current.parentId : input.parentId,
        color: input.color === undefined ? current.color : input.color,
        icon: input.icon === undefined ? current.icon : input.icon,
        isActive: input.isActive === undefined ? current.isActive : input.isActive,
        updatedAt: new Date()
      }
    });
    return categoryRowToDto(row as AnyRow);
  }

  async listHiddenReportCategoryIds(): Promise<string[]> {
    return [...await this.hiddenReportCategoryIds()];
  }

  async updateHiddenReportCategory(input: { categoryId: string; hidden: boolean }): Promise<string[]> {
    const category = await this.prisma.category.findUnique({ where: { id: input.categoryId } });
    if (!category) throw new Error('Nie znaleziono kategorii');
    const hidden = await this.hiddenReportCategoryIds();
    if (input.hidden) hidden.add(input.categoryId);
    else hidden.delete(input.categoryId);
    await this.writeHiddenReportCategoryIds([...hidden]);
    return [...hidden];
  }

  async deleteCategory(id: string, permanent = false): Promise<{ deleted: true; mode: 'DEACTIVATED' | 'DELETED' }> {
    const current = await this.prisma.category.findUnique({ where: { id } });
    if (!current) throw new Error('Nie znaleziono kategorii');
    if (permanent) {
      await this.rememberDeletedDefaultCategory({ name: current.name, kind: current.kind });
      await this.prisma.$transaction([
        this.prisma.transaction.updateMany({ where: { categoryId: id }, data: { categoryId: null, updatedAt: new Date() } }),
        this.prisma.categorizationRule.deleteMany({ where: { categoryId: id } }),
        this.prisma.monthlyBudget.updateMany({ where: { categoryId: id }, data: { categoryId: null, updatedAt: new Date() } }),
        this.prisma.category.updateMany({ where: { parentId: id }, data: { parentId: null, updatedAt: new Date() } }),
        this.prisma.category.delete({ where: { id } })
      ]);
      return { deleted: true, mode: 'DELETED' };
    }
    await this.prisma.category.update({ where: { id }, data: { isActive: false, updatedAt: new Date() } });
    await this.prisma.categorizationRule.updateMany({ where: { categoryId: id }, data: { isEnabled: false, updatedAt: new Date() } });
    return { deleted: true, mode: 'DEACTIVATED' };
  }


  async listAccountsWithSettings(): Promise<AccountDto[]> {
    const [rows, settings] = await Promise.all([
      this.prisma.account.findMany({ where: { deletedAt: null }, include: { taxMetadata: true }, orderBy: [{ isActive: 'desc' }, { name: 'asc' }] }),
      this.readAccountSettings()
    ]);
    const closed = await readClosedOn(this.prisma, rows);
    return rows.map((row) => ({ ...this.accountDtoWithSettings(row as AnyRow, settings[String(row.id)]), closedOn: closed.get(row.id) ?? null }));
  }

  async updateAccount(input: { id: string; name?: string; institution?: string; type?: AccountDto['type']; currency?: string; isActive?: boolean; closedOn?: string; defaultImportInstitution?: BankInstitutionDto | null; creditLimitMinor?: string | null; visibility?: AccountVisibilityDto; taxTreatment?: 'STANDARD' | 'IKE' | 'IKZE' | 'PPK' | 'OKI'; ownerId?: string | null }): Promise<AccountDto> {
    const current = await this.prisma.account.findUnique({ where: { id: input.id } });
    if (input.ownerId) await this.assertAccountOwner(input.ownerId);
    if (!current || current.deletedAt) throw new Error('Nie znaleziono konta');
    const nextType = input.type ?? current.type;
    const treatment = input.taxTreatment ?? (['IKE', 'IKZE'].includes(current.brokerAccountKind ?? '') ? current.brokerAccountKind : undefined);
    if (treatment && ['IKE', 'IKZE', 'PPK', 'OKI'].includes(treatment) && !['INVESTMENT', 'BOND', 'SAVINGS'].includes(nextType)) throw new Error('IKE, IKZE, PPK i OKI mogą być rachunkiem inwestycyjnym, obligacyjnym lub oszczędnościowym. Zmień oznaczenie na zwykły rachunek, zanim zmienisz typ konta.');
    const nextCurrency = input.currency ?? current.currency;
    // PPK i OKI nie są rodzajem rachunku maklerskiego XTB — brokerAccountKind zostaje pusty, rodzaj trzyma taxMetadata.
    const kind = input.taxTreatment === 'PPK' || input.taxTreatment === 'OKI' ? null : input.taxTreatment ? input.taxTreatment === 'STANDARD' ? nextType === 'INVESTMENT' ? nextCurrency === 'PLN' ? 'STANDARD_PLN' : nextCurrency === 'USD' ? 'STANDARD_USD' : null : null : input.taxTreatment : current.brokerAccountKind === 'STANDARD_PLN' || current.brokerAccountKind === 'STANDARD_USD'
      ? nextCurrency === 'PLN' ? 'STANDARD_PLN' : nextCurrency === 'USD' ? 'STANDARD_USD' : null : current.brokerAccountKind;
    const nextActive = input.isActive === undefined ? current.isActive : input.isActive;
    if (input.closedOn && nextActive) throw new Error('Datę zamknięcia można podać tylko dla nieaktywnego konta.');
    if (!nextActive || !current.isActive) await rememberClosedOn(this.prisma, current, nextActive);
    if (input.closedOn) await correctClosedOn(this.prisma, input.id, input.closedOn);
    const row = await this.prisma.account.update({
      where: { id: input.id },
      data: {
        name: input.name?.trim() || current.name,
        institution: input.institution?.trim() || current.institution,
        type: input.type ?? current.type,
        currency: input.currency ?? current.currency,
        brokerAccountKind: kind,
        ...(input.taxTreatment || input.ownerId !== undefined ? {
          taxMetadata: {
            upsert: {
              create: { taxTreatment: input.taxTreatment ?? inferredTaxTreatment(current.brokerAccountKind), ...(input.ownerId !== undefined ? { ownerId: input.ownerId } : {}) },
              update: { ...(input.taxTreatment ? { taxTreatment: input.taxTreatment } : {}), ...(input.ownerId !== undefined ? { ownerId: input.ownerId } : {}) }
            }
          }
        } : {}),
        isActive: input.isActive === undefined ? current.isActive : input.isActive,
        updatedAt: new Date()
      },
      include: { taxMetadata: true }
    });
    const settings = await this.readAccountSettings();
    const currentSettings = settings[input.id] ?? {};
    const nextSettings: AccountSettingsRow = {
      defaultImportInstitution: input.defaultImportInstitution === undefined ? currentSettings.defaultImportInstitution ?? null : input.defaultImportInstitution,
      creditLimitMinor: input.creditLimitMinor === undefined ? currentSettings.creditLimitMinor ?? null : input.creditLimitMinor,
      visibility: input.visibility ?? currentSettings.visibility ?? 'BOTH'
    };
    settings[input.id] = nextSettings;
    await this.writeAccountSettings(settings);
    return this.accountDtoWithSettings(row as AnyRow, nextSettings);
  }

  async deleteAccount(id: string): Promise<{ deleted: true }> {
    const current = await this.prisma.account.findUnique({ where: { id } });
    if (!current || current.deletedAt) throw new Error('Nie znaleziono konta');
    const now = new Date();
    await this.prisma.$transaction([
      this.prisma.transaction.updateMany({ where: { accountId: id, deletedAt: null }, data: { deletedAt: now } }),
      this.prisma.position.updateMany({ where: { accountId: id, status: 'OPEN' }, data: { status: 'CLOSED', closedAt: now } }),
      this.prisma.account.update({ where: { id }, data: { isActive: false, deletedAt: now } })
    ]);
    return { deleted: true };
  }

  async ensureXtbAccounts(): Promise<AccountDto[]> {
    const now = new Date();
    const output: AccountDto[] = [];
    for (const preset of XTB_ACCOUNT_PRESETS) {
      const existing = await this.prisma.account.findFirst({
        where: { institution: 'XTB', brokerAccountKind: preset.kind, deletedAt: null }
      });
      const row = existing
        ? await this.prisma.account.update({
            where: { id: existing.id },
            data: {
              type: 'INVESTMENT',
              currency: preset.currency,
              isActive: true,
              updatedAt: now
            }
          })
        : await this.prisma.account.create({
            data: {
              id: randomUUID(),
              name: preset.name,
              institution: 'XTB',
              type: 'INVESTMENT',
              currency: preset.currency,
              brokerAccountKind: preset.kind,
              isActive: true,
              createdAt: now,
              updatedAt: now
            }
          });
      output.push(accountRowToDto(row as AnyRow));
    }
    return output;
  }

  async createBrokerAccount(input: { name: string; institution: string; currency: string; taxTreatment?: 'STANDARD' | 'IKE' | 'IKZE' | 'PPK' | 'OKI'; ownerId?: string | null }): Promise<AccountDto> {
    if (!input.name?.trim() || !input.institution?.trim()) throw new Error('Podaj nazwę konta i instytucję finansową.');
    if (!/^[A-Z]{3}$/.test(input.currency)) throw new Error('Wybierz poprawną walutę konta.');
    const treatment = input.taxTreatment ?? 'STANDARD';
    if (!['STANDARD', 'IKE', 'IKZE', 'PPK', 'OKI'].includes(treatment)) throw new Error('Wybierz rodzaj rachunku inwestycyjnego.');
    if (input.ownerId) await this.assertAccountOwner(input.ownerId);
    const now = new Date();
    const row = await this.prisma.account.create({
      data: {
        id: randomUUID(),
        name: input.name?.trim(),
        institution: input.institution.trim().toUpperCase(),
        type: 'INVESTMENT',
        currency: input.currency.trim().toUpperCase(),
        brokerAccountKind: treatment === 'STANDARD' ? (input.currency === 'PLN' ? 'STANDARD_PLN' : input.currency === 'USD' ? 'STANDARD_USD' : null) : treatment === 'PPK' || treatment === 'OKI' ? null : treatment,
        taxMetadata: { create: { taxTreatment: treatment, ...(input.ownerId ? { ownerId: input.ownerId } : {}) } },
        isActive: true,
        createdAt: now,
        updatedAt: now
      },
      include: { taxMetadata: true }
    });
    return this.accountDtoWithSettings(row as AnyRow);
  }

  /** Osoby z gospodarstwa (moduł podatków), którym można przypisać konto. */
  async listAccountOwners(): Promise<Array<{ id: string; name: string; birthDate: string | null; taxResidence: string; role: 'ADULT' | 'CHILD' | 'OTHER'; accountCount: number }>> {
    const [people, roleRows, ownedCounts] = await Promise.all([
      this.prisma.taxPerson.findMany({ where: { householdId: 'household' }, select: { id: true, name: true, birthDate: true, taxResidence: true }, orderBy: [{ createdAt: 'asc' }, { name: 'asc' }] }),
      this.prisma.appSetting.findMany({ where: { key: { startsWith: 'tax_person_role_v1_' } }, select: { key: true, value: true } }),
      this.prisma.taxAccountMetadata.groupBy({ by: ['ownerId'], where: { ownerId: { not: null }, account: { deletedAt: null } }, _count: { _all: true } })
    ]);
    const roles = new Map(roleRows.map((row) => [row.key.slice('tax_person_role_v1_'.length), row.value]));
    const counts = new Map(ownedCounts.map((row) => [row.ownerId, row._count._all]));
    return people.map((person) => {
      const role = roles.get(person.id);
      return { ...person, role: role === 'CHILD' || role === 'OTHER' ? role : 'ADULT', accountCount: counts.get(person.id) ?? 0 };
    });
  }

  /** Sprawdza rodzaj podatkowy i właściciela przed utworzeniem zwykłego konta (żeby nie zostało pół konta). */
  async validateNewAccountTaxInfo(input: { type: AccountDto['type']; taxTreatment?: 'STANDARD' | 'IKE' | 'IKZE' | 'PPK' | 'OKI'; ownerId?: string | null }): Promise<void> {
    if (input.taxTreatment && !isTaxTreatmentAllowed(input.type, input.taxTreatment)) throw new Error('IKE, IKZE, PPK i OKI mogą być rachunkiem inwestycyjnym, obligacyjnym lub oszczędnościowym.');
    if (input.ownerId) await this.assertAccountOwner(input.ownerId);
  }

  private async assertAccountOwner(ownerId: string): Promise<void> {
    const person = await this.prisma.taxPerson.findFirst({ where: { id: ownerId, householdId: 'household' }, select: { id: true } });
    if (!person) throw new Error('Wybierz osobę z gospodarstwa (Podatki → osoby).');
  }

  async updateTransaction(input: UpdateTransactionInput): Promise<TransactionDto> {
    const current = await this.prisma.transaction.findUnique({ where: { id: input.id } });
    if (!current || current.deletedAt) throw new Error('Nie znaleziono transakcji');
    const data: Record<string, unknown> = {};
    if (input.operationDate) data.operationDate = new Date(input.operationDate);
    if (input.bookingDate) data.bookingDate = new Date(input.bookingDate);
    if (input.description !== undefined) data.description = input.description.trim();
    if (input.counterpartyName !== undefined) data.counterpartyName = input.counterpartyName?.trim() || null;
    if (input.transactionTitle !== undefined) data.transactionTitle = input.transactionTitle?.trim() || null;
    if (input.operationType !== undefined) data.operationType = input.operationType?.trim() || null;
    if (input.amountMinor !== undefined) data.amountMinor = BigInt(input.amountMinor);
    if (input.currency !== undefined) data.currency = input.currency;
    if (input.type !== undefined) {
      data.type = input.type;
      if (input.type === 'TRANSFER') {
        data.isInternalTransfer = true;
      } else {
        data.isInternalTransfer = false;
        data.counterAccountId = null;
        data.transferGroupId = null;
      }
    }
    if (input.categoryId !== undefined) data.categoryId = input.categoryId;
    if (input.note !== undefined) data.note = input.note;
    const row = await this.prisma.transaction.update({ where: { id: input.id }, data });
    if (input.categoryId && input.learnRule) {
      await this.learnRuleFromTransaction(row as AnyRow, input.categoryId);
    }
    return transactionRowToDto(row as AnyRow);
  }

  async deleteTransaction(id: string): Promise<{ deleted: true }> {
    await this.prisma.transaction.update({ where: { id }, data: { deletedAt: new Date() } });
    return { deleted: true };
  }

  async markInternalTransfer(input: { sourceTransactionId: string; counterAccountId?: string | null }): Promise<TransactionDto> {
    const tx = await this.prisma.transaction.findUnique({ where: { id: input.sourceTransactionId } });
    if (!tx || tx.deletedAt) throw new Error('Nie znaleziono transakcji');
    const row = await this.prisma.transaction.update({
      where: { id: input.sourceTransactionId },
      data: {
        type: 'TRANSFER',
        isInternalTransfer: true,
      }
    });
    return transactionRowToDto(row as AnyRow);
  }

  async listCategorizationRules(): Promise<CategorizationRuleDto[]> {
    await this.ensureDefaultCategorizationDictionary();
    const rows = await this.prisma.categorizationRule.findMany({ orderBy: [{ priority: 'asc' }, { createdAt: 'desc' }] });
    return this.orderDisplayRows('rules', rows.map(ruleRowToDto), 'pattern');
  }

  async createCategorizationRule(input: {
    priority?: number;
    field?: CategorizationRuleDto['field'];
    matchType?: 'CONTAINS' | 'STARTS_WITH' | 'EQUALS' | 'REGEX';
    pattern: string;
    categoryId: string;
    isLearned?: boolean;
  }): Promise<CategorizationRuleDto> {
    const pattern = input.pattern.trim();
    const field = input.field ?? 'DESCRIPTION';
    const matchType = input.matchType ?? 'CONTAINS';
    assertSafeCategorizationPattern(pattern, matchType);
    const priority = input.priority ?? defaultRulePriority(field);
    await this.forgetDeletedCategorizationRule(input.categoryId, field, matchType, pattern);
    const row = await this.prisma.categorizationRule.create({
      data: {
        id: randomUUID(),
        priority,
        field,
        matchType,
        pattern,
        categoryId: input.categoryId,
        isLearned: input.isLearned ?? false,
        isEnabled: true
      }
    });
    return ruleRowToDto(row as AnyRow);
  }

  async updateCategorizationRule(input: { id: string; priority?: number; field?: CategorizationRuleDto['field']; matchType?: 'CONTAINS' | 'STARTS_WITH' | 'EQUALS' | 'REGEX'; pattern?: string; categoryId?: string; isEnabled?: boolean }): Promise<CategorizationRuleDto> {
    const current = await this.prisma.categorizationRule.findUnique({ where: { id: input.id } });
    if (!current) throw new Error('Nie znaleziono reguły');
    const nextField = input.field ?? current.field;
    const nextMatchType = input.matchType ?? current.matchType;
    const nextCategoryId = input.categoryId ?? current.categoryId;
    const nextPattern = input.pattern?.trim() || current.pattern;
    const nextPriority = input.priority ?? current.priority;
    const nextEnabled = input.isEnabled ?? current.isEnabled;
    assertSafeCategorizationPattern(nextPattern, nextMatchType);
    const identityChanged = nextCategoryId !== current.categoryId || nextField !== current.field || nextMatchType !== current.matchType || nextPattern !== current.pattern;
    if (identityChanged) {
      // Poprzednia postać reguły znika tak jak przy usunięciu — inaczej słownik domyślny odtworzy ją
      // przy następnym odczycie listy i po edycji reguły domyślnej pojawi się „duplikat”.
      const previousCategory = await this.prisma.category.findUnique({ where: { id: current.categoryId } });
      if (previousCategory) await this.rememberDeletedCategorizationRule({ categoryName: previousCategory.name, categoryKind: previousCategory.kind, field: current.field, matchType: current.matchType, pattern: current.pattern });
      await this.forgetDeletedCategorizationRule(nextCategoryId, nextField, nextMatchType, nextPattern);
    }
    const row = await this.prisma.categorizationRule.update({
      where: { id: input.id },
      data: {
        priority: nextPriority,
        field: nextField,
        matchType: nextMatchType,
        pattern: nextPattern,
        categoryId: nextCategoryId,
        isEnabled: nextEnabled,
        updatedAt: new Date()
      }
    });
    return ruleRowToDto(row as AnyRow);
  }

  /** Podgląd reguły przed zapisem: ile transakcji pasuje (ostatnie 20 000), ile z nich nie ma kategorii, kilka przykładów. */
  async previewCategorizationRule(input: { field: CategorizationRuleDto['field']; matchType: CategorizationRuleDto['matchType']; pattern: string; categoryId?: string | null }): Promise<{ matchCount: number; uncategorizedCount: number; otherCategoryCount: number; scanned: number; examples: Array<{ id: string; bookingDate: string; label: string; amountMinor: string; currency: string; categoryId: string | null }> }> {
    const pattern = input.pattern.trim();
    if (!pattern) return { matchCount: 0, uncategorizedCount: 0, otherCategoryCount: 0, scanned: 0, examples: [] };
    assertSafeCategorizationPattern(pattern, input.matchType);
    const transactions = await this.prisma.transaction.findMany({ where: { ...visibleTransactionScope }, orderBy: [{ bookingDate: 'desc' }], take: 20000 });
    const rule = { field: input.field, matchType: input.matchType, pattern };
    const matched = transactions.filter((tx) => categorizationRuleMatchesTransaction(tx as AnyRow, rule));
    return {
      matchCount: matched.length,
      uncategorizedCount: matched.filter((tx) => !tx.categoryId).length,
      otherCategoryCount: input.categoryId ? matched.filter((tx) => tx.categoryId && tx.categoryId !== input.categoryId).length : 0,
      scanned: transactions.length,
      examples: matched.slice(0, 5).map((tx) => {
        const row = tx as AnyRow;
        return { id: String(row.id), bookingDate: (row.bookingDate as Date).toISOString().slice(0, 10), label: [row.counterpartyName, row.transactionTitle ?? row.description, row.operationType].filter(Boolean).map(String).join(' · ').slice(0, 160), amountMinor: String(row.amountMinor), currency: String(row.currency ?? 'PLN'), categoryId: (row.categoryId as string | null) ?? null };
      })
    };
  }

  /**
   * Usuwa wskazane duplikaty reguł. Serwer sam liczy duplikaty jeszcze raz i usuwa tylko reguły, które nadal są
   * zbędną kopią innej (zostającej) reguły — nigdy ostatniej reguły z danym wzorcem. Wzorca nie zapamiętujemy jako
   * usuniętego, bo jego kopia zostaje.
   */
  async deleteDuplicateCategorizationRules(ids: string[]): Promise<{ deleted: number }> {
    const requested = [...new Set(ids)];
    if (!requested.length) return { deleted: 0 };
    const rules = await this.prisma.categorizationRule.findMany({ select: { id: true, field: true, matchType: true, pattern: true, categoryId: true, isEnabled: true, hitCount: true, priority: true } });
    const removable = new Set(duplicateRuleRemovals(rules.map(r => ({ ...r, field: String(r.field), matchType: String(r.matchType) }))).map(o => o.remove.id));
    if (requested.some(id => !removable.has(id))) throw new Error('Lista duplikatów zmieniła się od podglądu. Otwórz okno usuwania duplikatów jeszcze raz.');
    const result = await this.prisma.categorizationRule.deleteMany({ where: { id: { in: requested } } });
    return { deleted: result.count };
  }

  async deleteCategorizationRule(id: string): Promise<{ deleted: true }> {
    const rule = await this.prisma.categorizationRule.findUnique({ where: { id }, include: { category: true } });
    if (!rule) throw new Error('Nie znaleziono reguły');
    await this.rememberDeletedCategorizationRule({
      categoryName: rule.category.name,
      categoryKind: rule.category.kind,
      field: rule.field,
      matchType: rule.matchType,
      pattern: rule.pattern
    });
    await this.prisma.categorizationRule.delete({ where: { id } });
    return { deleted: true };
  }

  async importCategoriesAndRules(input: CategoriesRulesImportInput): Promise<ImportCategoriesAndRulesResultDto> {
    const table = parseRawTable(input);
    const rowsWithCategory = table.rows.filter((row) => Boolean(readCell(row, ['Kategoria', 'Category', 'Nazwa kategorii', 'Category name'])));
    if (rowsWithCategory.length === 0) throw new Error('Plik nie zawiera żadnej rozpoznanej kategorii. Import nie został wykonany.');
    const result: ImportCategoriesAndRulesResultDto = {
      importedCategories: 0,
      updatedCategories: 0,
      importedRules: 0,
      updatedRules: 0,
      skippedRows: []
    };
    // Import jest świadomym zastąpieniem słownika reguł. Kategorie pozostają,
    // ponieważ mogą być przypisane do istniejących transakcji.
    await this.prisma.categorizationRule.deleteMany();
    const importedRuleSignatures = new Set<string>();
    for (let i = 0; i < table.rows.length; i++) {
      const row = table.rows[i]!;
      const rowNumber = i + 2;
      const categoryName = readCell(row, ['Kategoria', 'Category', 'Nazwa kategorii', 'Category name']);
      const pattern = readCell(row, ['Wzorzec', 'Pattern', 'Reguła', 'Regula', 'Rule']);
      if (!categoryName && !pattern) continue;
      if (!categoryName) {
        result.skippedRows.push({ rowNumber, reason: 'Brak kategorii' });
        continue;
      }
      const kind = parseCategoryKind(readCell(row, ['Typ kategorii', 'Typ', 'Kind', 'Category kind']));
      const active = parseBooleanCell(readCell(row, ['Aktywna', 'Aktywny', 'Active', 'Enabled']), true);
      const now = new Date();
      let category = await this.prisma.category.findFirst({ where: { name: categoryName.trim() } });
      if (category) {
        category = await this.prisma.category.update({
          where: { id: category.id },
          data: { kind, isActive: active, updatedAt: now }
        });
        result.updatedCategories++;
      } else {
        category = await this.prisma.category.create({
          data: { id: randomUUID(), name: categoryName.trim(), kind, isActive: active, createdAt: now, updatedAt: now }
        });
        result.importedCategories++;
      }

      if (!pattern) continue;
      const field = parseRuleField(readCell(row, ['Pole', 'Field', 'Dopasuj po', 'Match field']));
      const matchType = parseMatchType(readCell(row, ['Typ dopasowania', 'Dopasowanie', 'Match type', 'Match']));
      assertSafeCategorizationPattern(pattern.trim(), matchType);
      const priority = parseIntegerCell(readCell(row, ['Priorytet', 'Priority']), defaultRulePriority(field));
      const ruleEnabled = parseBooleanCell(readCell(row, ['Reguła aktywna', 'Regula aktywna', 'Aktywna reguła', 'Rule active', 'Rule enabled']), true);
      importedRuleSignatures.add(categorizationRuleSignature({ categoryName: category.name, categoryKind: category.kind, field, matchType, pattern: pattern.trim() }));
      const existingRule = await this.prisma.categorizationRule.findFirst({
        where: { categoryId: category.id, pattern: pattern.trim(), field, matchType }
      });
      if (existingRule) {
        await this.prisma.categorizationRule.update({
          where: { id: existingRule.id },
          data: { priority, isEnabled: ruleEnabled, updatedAt: now }
        });
        result.updatedRules++;
      } else {
        await this.prisma.categorizationRule.create({
          data: {
            id: randomUUID(),
            priority,
            field,
            matchType,
            pattern: pattern.trim(),
            categoryId: category.id,
            isLearned: false,
            isEnabled: ruleEnabled,
            createdAt: now,
            updatedAt: now
          }
        });
        result.importedRules++;
      }
    }
    // Zapamiętujemy domyślne reguły, których świadomie nie ma w pliku. Dzięki
    // temu mechanizm inicjalizacji nie dopisze ich ponownie po imporcie.
    const omittedDefaultRules = new Set<string>();
    for (const seed of DEFAULT_CATEGORIZATION_RULES) {
      const signature = categorizationRuleSignature(seed);
      if (!importedRuleSignatures.has(signature)) omittedDefaultRules.add(signature);
    }
    await this.writeDeletedCategorizationRuleSignatures(omittedDefaultRules);
    return result;
  }

  async autoCategorize(limit = 2000): Promise<{ updatedCount: number }> {
    await this.ensureDefaultCategorizationDictionary();
    const [rules, internalTransferCategory] = await Promise.all([
      this.prisma.categorizationRule.findMany({ where: { isEnabled: true }, include: { category: true }, orderBy: [{ priority: 'asc' }] }),
      this.prisma.category.findFirst({ where: { name: 'Transfer wewnętrzny', kind: 'TRANSFER', isActive: true } })
    ]);
    const transactions = await this.prisma.transaction.findMany({
      where: { ...visibleTransactionScope, categoryId: null },
      orderBy: [{ bookingDate: 'desc' }],
      take: limit
    });
    const updates = new Map<string, { categoryId: string; isTransfer: boolean; ids: string[] }>();
    const ruleHits = new Map<string, number>();
    for (const tx of transactions) {
      const directInternalTransfer = Boolean(internalTransferCategory && shouldClassifyAsInternalTransfer(tx as AnyRow));
      const matched = directInternalTransfer ? undefined : findMatchingCategorizationRule(tx as AnyRow, rules as AnyRow[]);
      const categoryId = directInternalTransfer ? internalTransferCategory!.id : matched?.categoryId;
      if (!categoryId) continue;
      const isTransfer = directInternalTransfer || String((matched?.category as AnyRow | undefined)?.kind ?? '') === 'TRANSFER';
      const key = `${String(categoryId)}:${isTransfer ? 'transfer' : 'standard'}`;
      const update = updates.get(key) ?? { categoryId: String(categoryId), isTransfer, ids: [] };
      update.ids.push(String(tx.id));
      updates.set(key, update);
      if (matched) {
        const ruleId = String(matched.id);
        ruleHits.set(ruleId, (ruleHits.get(ruleId) ?? 0) + 1);
      }
    }
    for (const update of updates.values()) {
      for (const ids of chunks(update.ids, 500)) {
        await this.prisma.transaction.updateMany({
          where: { id: { in: ids } },
          data: { categoryId: update.categoryId, ...(update.isTransfer ? { type: 'TRANSFER', isInternalTransfer: true } : {}) }
        });
      }
    }
    for (const [ruleId, count] of ruleHits) {
      await this.prisma.categorizationRule.update({ where: { id: ruleId }, data: { hitCount: { increment: count } } });
    }
    const updatedCount = Array.from(updates.values()).reduce((sum, update) => sum + update.ids.length, 0);
    return { updatedCount };
  }

  async suggestCategorization(limit = 2000): Promise<CategorizationSuggestionGroupDto[]> {
    const [unknown, known, categories] = await Promise.all([
      this.prisma.transaction.findMany({ where: { ...visibleTransactionScope, categoryId: null }, orderBy: { bookingDate: 'desc' }, take: limit }),
      this.prisma.transaction.findMany({ where: { ...visibleTransactionScope, categoryId: { not: null } }, orderBy: { bookingDate: 'desc' }, take: 20000 }),
      this.prisma.category.findMany({ where: { isActive: true } })
    ]);
    const categoryNames = new Map(categories.map((category) => [category.id, category.name]));
    type VoteMap = Map<string, Map<string, number>>;
    const votes: Record<'COUNTERPARTY' | 'DESCRIPTION' | 'OPERATION_TYPE', VoteMap> = {
      COUNTERPARTY: new Map(), DESCRIPTION: new Map(), OPERATION_TYPE: new Map()
    };
    const addVote = (field: keyof typeof votes, key: string, categoryId: string): void => {
      if (!key || !categoryNames.has(categoryId)) return;
      const byCategory = votes[field].get(key) ?? new Map<string, number>();
      byCategory.set(categoryId, (byCategory.get(categoryId) ?? 0) + 1);
      votes[field].set(key, byCategory);
    };
    for (const tx of known) {
      const categoryId = String(tx.categoryId ?? '');
      const counterpartyPattern = extractMerchantPattern(String(tx.counterpartyName ?? '')) ?? '';
      const descriptionPattern = extractMerchantPattern(String(tx.transactionTitle ?? tx.description ?? '')) ?? '';
      addVote('COUNTERPARTY', categorizationSuggestionKey(counterpartyPattern), categoryId);
      addVote('DESCRIPTION', categorizationSuggestionKey(descriptionPattern), categoryId);
      addVote('OPERATION_TYPE', normalize(String(tx.operationType ?? '')), categoryId);
    }

    type Group = { id: string; label: string; field: 'COUNTERPARTY' | 'DESCRIPTION' | 'OPERATION_TYPE'; matchType: 'CONTAINS' | 'EQUALS'; pattern: string; rows: AnyRow[]; key: string };
    const groups = new Map<string, Group>();
    for (const tx of unknown) {
      const counterparty = String(tx.counterpartyName ?? '').trim();
      const description = String(tx.transactionTitle ?? tx.description ?? '').trim();
      const operationType = String(tx.operationType ?? '').trim();
      const counterpartyPattern = extractMerchantPattern(counterparty);
      const descriptionPattern = extractMerchantPattern(description);
      const field = counterpartyPattern ? 'COUNTERPARTY' : descriptionPattern ? 'DESCRIPTION' : 'OPERATION_TYPE';
      const pattern = counterpartyPattern ?? descriptionPattern ?? operationType;
      if (!pattern.trim()) continue;
      const key = field === 'OPERATION_TYPE' ? normalize(pattern) : categorizationSuggestionKey(pattern);
      if (!key) continue;
      const id = `${field}:${key}`;
      const group = groups.get(id) ?? { id, label: counterparty || description || operationType, field, matchType: field === 'OPERATION_TYPE' ? 'EQUALS' : 'CONTAINS', pattern, rows: [], key };
      group.rows.push(tx as AnyRow);
      groups.set(id, group);
    }

    return Array.from(groups.values()).map((group) => {
      const byCategory = votes[group.field].get(group.key) ?? new Map<string, number>();
      const ranked = Array.from(byCategory.entries()).sort((a, b) => b[1] - a[1]);
      const totalVotes = ranked.reduce((sum, item) => sum + item[1], 0);
      const top = ranked[0];
      const agreement = top && totalVotes > 0 ? top[1] / totalVotes : 0;
      const enoughEvidence = group.field === 'OPERATION_TYPE' ? (top?.[1] ?? 0) >= 3 : (top?.[1] ?? 0) >= 1;
      const confidenceBase = group.field === 'COUNTERPARTY' ? 0.96 : group.field === 'DESCRIPTION' ? 0.86 : 0.74;
      const evidenceFactor = (top?.[1] ?? 0) >= 3 ? 1 : (top?.[1] ?? 0) === 2 ? 0.88 : 0.75;
      const confidence = top && enoughEvidence ? Math.round(agreement * confidenceBase * evidenceFactor * 100) : 0;
      const suggestedCategoryId = confidence >= 60 ? top?.[0] ?? null : null;
      return {
        id: createHash('sha1').update(group.id).digest('hex'),
        label: group.label,
        transactionIds: group.rows.map((row) => String(row.id)),
        transactionCount: group.rows.length,
        samples: group.rows.slice(0, 3).map((row) => ({
          id: String(row.id),
          date: (row.bookingDate as Date).toISOString(),
          description: String(row.transactionTitle ?? row.description ?? ''),
          counterparty: row.counterpartyName ? String(row.counterpartyName) : null,
          amount: money(BigInt(row.amountMinor as bigint), String(row.currency))
        })),
        suggestedCategoryId,
        suggestedCategoryName: suggestedCategoryId ? categoryNames.get(suggestedCategoryId) ?? null : null,
        confidence,
        reason: suggestedCategoryId
          ? `Podobne, wcześniej sklasyfikowane transakcje wskazują tę kategorię (${top?.[1] ?? 0} trafień).`
          : 'Brak wystarczająco pewnej historii. Wybierz kategorię ręcznie, a asystent może utworzyć regułę.',
        rule: { field: group.field, matchType: group.matchType, pattern: group.pattern }
      } satisfies CategorizationSuggestionGroupDto;
    }).sort((a, b) => b.transactionCount - a.transactionCount || b.confidence - a.confidence).slice(0, 100);
  }

  async applyCategorizationSuggestion(input: { transactionIds: string[]; categoryId: string; createRule: boolean; rule: { field: CategorizationRuleDto['field']; matchType: CategorizationRuleDto['matchType']; pattern: string } }): Promise<{ updatedCount: number; ruleCreated: boolean }> {
    const category = await this.prisma.category.findFirst({ where: { id: input.categoryId, isActive: true } });
    if (!category) throw new Error('Wybrana kategoria nie istnieje albo jest wyłączona.');
    const pattern = input.rule.pattern.trim();
    const existingRules = input.createRule
      ? await this.prisma.categorizationRule.findMany({ where: { field: input.rule.field, matchType: input.rule.matchType } })
      : [];
    const conflicting = existingRules.find((rule) => normalize(rule.pattern) === normalize(pattern));
    if (conflicting && conflicting.categoryId !== category.id) {
      throw new Error('Taki wzorzec jest już przypisany do innej kategorii. Edytuj istniejącą regułę zamiast tworzyć drugą.');
    }
    const result = await this.prisma.transaction.updateMany({
      where: { id: { in: input.transactionIds }, ...visibleTransactionScope, categoryId: null },
      data: {
        categoryId: category.id,
        ...(category.kind === 'TRANSFER' ? { type: 'TRANSFER', isInternalTransfer: true } : {})
      }
    });
    let ruleCreated = false;
    if (input.createRule && result.count > 0) {
      if (conflicting) {
        await this.prisma.categorizationRule.update({ where: { id: conflicting.id }, data: { isEnabled: true, isLearned: true } });
      } else {
        await this.createCategorizationRule({ ...input.rule, categoryId: category.id, isLearned: true });
        ruleCreated = true;
      }
    }
    return { updatedCount: result.count, ruleCreated };
  }


  async categorizeTransactionById(id: string): Promise<TransactionDto> {
    await this.ensureDefaultCategorizationDictionary();
    const tx = await this.prisma.transaction.findUnique({ where: { id } });
    if (!tx || tx.deletedAt) throw new Error('Nie znaleziono transakcji');
    if (tx.categoryId) return transactionRowToDto(tx as AnyRow);
    const [rules, internalTransferCategory] = await Promise.all([
      this.prisma.categorizationRule.findMany({ where: { isEnabled: true }, include: { category: true }, orderBy: [{ priority: 'asc' }] }),
      this.prisma.category.findFirst({ where: { name: 'Transfer wewnętrzny', kind: 'TRANSFER', isActive: true } })
    ]);
    const directInternalTransfer = Boolean(internalTransferCategory && shouldClassifyAsInternalTransfer(tx as AnyRow));
    const matched = directInternalTransfer ? undefined : findMatchingCategorizationRule(tx as AnyRow, rules as AnyRow[]);
    const categoryId = directInternalTransfer ? internalTransferCategory!.id : matched?.categoryId;
    if (!categoryId) return transactionRowToDto(tx as AnyRow);
    const isTransfer = directInternalTransfer || String((matched?.category as AnyRow | undefined)?.kind ?? '') === 'TRANSFER';
    const row = await this.prisma.transaction.update({
      where: { id },
      data: { categoryId: String(categoryId), ...(isTransfer ? { type: 'TRANSFER', isInternalTransfer: true } : {}) }
    });
    if (matched) await this.prisma.categorizationRule.update({ where: { id: String(matched.id) }, data: { hitCount: { increment: 1 } } });
    return transactionRowToDto(row as AnyRow);
  }
  async dashboard(input?: { categoryIds?: string[] | null }): Promise<DashboardSummaryDto> {
    const now = new Date();
    const monthStart = new Date(Date.UTC(now.getFullYear(), now.getMonth(), 1));
    const [dashboardConfig, activeAccounts, hiddenCategoryIds, accountSettings] = await Promise.all([
      this.dashboardSettings(),
      this.prisma.account.findMany({ where: { deletedAt: null, isActive: true, type: { not: 'INVESTMENT' } }, select: { id: true } }),
      this.hiddenReportCategoryIds(),
      this.readAccountSettings()
    ]);
    const dashboardRange = resolveDashboardDateRange(dashboardConfig, now);
    const activeAccountIds = activeAccounts.filter((account) => accountSettings[account.id]?.visibility !== 'SAVINGS').map((account) => account.id);
    const baseTransactionWhere = { ...visibleTransactionScope, accountId: { in: activeAccountIds } };
    const chartDateWhere = {
      ...(dashboardRange.from ? { gte: dashboardRange.from } : {}),
      // Majątek na koniec miesiąca liczymy wstecz od dziś, więc zakres zakończony w przeszłości też potrzebuje późniejszych przepływów.
      lte: dashboardRange.to && dashboardRange.to > now ? dashboardRange.to : now
    };
    const [cashAggregate, monthRows, chartRows] = await Promise.all([
      this.prisma.transaction.groupBy({ by: ['currency'], where: baseTransactionWhere, _sum: { amountMinor: true } }),
      this.prisma.transaction.findMany({
        where: { ...baseTransactionWhere, bookingDate: { gte: monthStart } },
        select: { bookingDate: true, amountMinor: true, amountBaseMinor: true, currency: true, categoryId: true, type: true, isInternalTransfer: true, category: { select: { name: true } } }
      }),
      this.prisma.transaction.findMany({
        where: { ...baseTransactionWhere, bookingDate: chartDateWhere },
        select: { bookingDate: true, amountMinor: true, amountBaseMinor: true, currency: true, categoryId: true, type: true, isInternalTransfer: true, category: { select: { name: true } } }
      })
    ]);
    const [portfolio,bonds,deposits] = await Promise.all([this.portfolioSummary(),this.listBondValuations(),this.listBankDeposits()]);
    const fx = await this.fx.current([
      ...cashAggregate.map(row=>row.currency),...bonds.map(b=>b.currentValue.currency),...deposits.map(d=>d.principal.currency)
    ],portfolio.fxRatesPln);
    fx.include(portfolio.fx);
    await this.fx.historical([...monthRows,...chartRows].filter(tx=>tx.amountBaseMinor == null).map(tx=>({currency:tx.currency,date:tx.bookingDate})),fx);
    const selectedCategoryIds = new Set(input?.categoryIds ?? []);
    const monthTx = monthRows.filter((tx) => !isOwnTransfer(tx) && (!tx.categoryId || !hiddenCategoryIds.has(tx.categoryId))).map(tx=>({...tx,amountMinor:fx.transaction(tx)}));
    const flowTx = chartRows.filter((tx) => !tx.categoryId || !hiddenCategoryIds.has(tx.categoryId)).map(tx=>({...tx,amountMinor:fx.transaction(tx)}));
    // Przelew własny nie jest przychodem ani wydatkiem, ale zmienia saldo kont, więc `flowTx` dla historii majątku go zachowuje.
    const chartTx = flowTx.filter((tx) => !isOwnTransfer(tx) && (!dashboardRange.to || tx.bookingDate <= dashboardRange.to));
    const matchesCategoryFilter = (categoryId: string | null): boolean => {
      if (categoryId && hiddenCategoryIds.has(categoryId)) return false;
      return selectedCategoryIds.size === 0 || (categoryId !== null && selectedCategoryIds.has(categoryId));
    };
    const cash = sumBigInt(cashAggregate.map(row=>fx.convert(row._sum.amountMinor ?? 0n,row.currency)));
    const monthlyIncome = monthTx.filter((tx) => BigInt(tx.amountMinor) > 0n).reduce((sum, tx) => sum + BigInt(tx.amountMinor), 0n);
    const monthlyExpense = monthTx.filter((tx) => BigInt(tx.amountMinor) < 0n).reduce((sum, tx) => sum + BigInt(tx.amountMinor), 0n);
    const seriesOf = (rows: typeof flowTx) => buildMonthlySeries(rows.map((tx) => ({ date: tx.bookingDate, amount: BigInt(tx.amountMinor) })), dashboardRange.months);
    const monthlySeries = seriesOf(chartTx);
    const expenseByCategory = new Map<string, { name: string; amount: bigint }>();
    const dashboardMonthKeys = new Set(monthlySeries.map((item) => item.month));
    const expenseByCategoryMonthly = new Map<string, { month: string; categoryId: string | null; categoryName: string; amount: bigint }>();
    for (const tx of monthTx) {
      const amount = BigInt(tx.amountMinor);
      if (amount >= 0n) continue;
      if (!matchesCategoryFilter(tx.categoryId)) continue;
      const key = tx.categoryId ?? 'uncategorized';
      const prev = expenseByCategory.get(key) ?? { name: tx.category?.name ?? 'Bez kategorii', amount: 0n };
      prev.amount += amount < 0n ? -amount : amount;
      expenseByCategory.set(key, prev);
    }
    for (const tx of chartTx) {
      const amount = BigInt(tx.amountMinor);
      if (amount >= 0n) continue;
      if (!matchesCategoryFilter(tx.categoryId)) continue;
      const month = `${tx.bookingDate.getFullYear()}-${String(tx.bookingDate.getMonth() + 1).padStart(2, '0')}`;
      if (!dashboardMonthKeys.has(month)) continue;
      const key = tx.categoryId ?? 'uncategorized';
      const mapKey = `${month}:${key}`;
      const prev = expenseByCategoryMonthly.get(mapKey) ?? {
        month,
        categoryId: tx.categoryId ?? null,
        categoryName: tx.category?.name ?? 'Bez kategorii',
        amount: 0n
      };
      prev.amount += -amount;
      expenseByCategoryMonthly.set(mapKey, prev);
    }
    const bondsValue = sumBigInt(bonds.filter(b => !b.payout).map((b) => fx.convert(BigInt(b.currentValue.amountMinor),b.currentValue.currency)));
    const bondsNominal = sumBigInt(bonds.filter(b => !b.payout).map((b) => fx.convert(BigInt(b.nominalValue.amountMinor) * BigInt(b.quantity),b.nominalValue.currency)));
    const bondsUnrealizedPnl = bondsValue - bondsNominal;
    const depositsValue = sumBigInt(deposits.filter(d => !d.payout).map((deposit) => fx.convert(BigInt(deposit.principal.amountMinor) + BigInt(deposit.interestToDate.amountMinor),deposit.principal.currency)));
    const depositsUnrealizedPnl = sumBigInt(deposits.filter(d => !d.payout).map((deposit) => fx.convert(BigInt(deposit.interestToDate.amountMinor),deposit.interestToDate.currency)));
    const currentPortfolioMetrics = calculateCurrentPortfolioMetrics(portfolio.positions,(portfolio.xtbAccounts ?? []).map(account=>account.cashBalance),amount=>fx.convert(BigInt(amount.amountMinor),amount.currency));
    const portfolioPnlPln = currentPortfolioMetrics.unrealizedPnlMinor;
    const portfolioCashPln = currentPortfolioMetrics.cashMinor;
    const portfolioNetDepositsPln = sumBigInt((portfolio.xtbAccounts ?? []).map(account => account.netDepositsPln ? BigInt(account.netDepositsPln.amountMinor) : fx.convert(BigInt(account.netDeposits.amountMinor), account.netDeposits.currency)));
    const portfolioValuePln = currentPortfolioMetrics.totalValueMinor;
    const netWorth = calculateDashboardNetWorth(cash, portfolioValuePln, bondsValue, depositsValue);
    return {
      cashBalance: money(cash),
      monthlyIncome: money(monthlyIncome),
      monthlyExpense: money(monthlyExpense),
      monthlyCashflow: money(monthlyIncome + monthlyExpense),
      portfolioValue: money(portfolioValuePln),
      portfolioPnl: money(portfolioPnlPln),
      portfolioValuePln: money(portfolioValuePln),
      portfolioUnrealizedPnlPln: money(portfolioPnlPln),
      portfolioCashPln: money(portfolioCashPln),
      portfolioNetDepositsPln: money(portfolioNetDepositsPln),
      bondsValue: money(bondsValue),
      bondsUnrealizedPnl: money(bondsUnrealizedPnl),
      depositsValue: money(depositsValue),
      depositsUnrealizedPnl: money(depositsUnrealizedPnl),
      netWorth: money(netWorth),
      expensesByCategory: Array.from(expenseByCategory.entries()).map(([categoryId, value]) => ({
        categoryId: categoryId === 'uncategorized' ? null : categoryId,
        categoryName: value.name,
        amountMinor: value.amount.toString(),
        currency: PLN
      })),
      expensesByCategoryMonthly: Array.from(expenseByCategoryMonthly.values())
        .map((item) => ({ month: item.month, categoryId: item.categoryId, categoryName: item.categoryName, amountMinor: item.amount.toString(), currency: PLN }))
        .sort((a, b) => a.month.localeCompare(b.month) || a.categoryName.localeCompare(b.categoryName, 'pl')),
      monthlySeries: buildNetWorthSeries(seriesOf(flowTx), netWorth).map((row, index) => ({ ...monthlySeries[index]!, netWorthMinor: row.netWorthMinor })),
      fx:fx.status()
    };
  }

  async dashboardSettings(): Promise<DashboardSettingsDto> {
    const fallback: DashboardSettingsDto = {
      mode: 'LAST_MONTHS', months: 12, dateFrom: null, dateTo: null, positionRiskProfile: 'BALANCED',
      refreshOnStartup: true,
      attentionCenter: { recurringPayments: true, investmentAnalysis: true, deposits: true, bonds: true, liabilities: true, dataQuality: true, budgetsAndGoals: true },
      hiddenTiles: []
    };
    const setting = await this.prisma.appSetting.findUnique({ where: { key: DASHBOARD_SETTINGS_KEY } });
    if (!setting?.value) return fallback;
    try {
      const parsed = JSON.parse(setting.value) as Partial<DashboardSettingsDto>;
      const mode = parsed.mode === 'ALL' || parsed.mode === 'RANGE' || parsed.mode === 'LAST_MONTHS' ? parsed.mode : fallback.mode;
      const months = Math.max(1, Math.min(120, Number(parsed.months) || fallback.months));
      const positionRiskProfile = parsed.positionRiskProfile === 'DEFENSIVE' || parsed.positionRiskProfile === 'AGGRESSIVE' ? parsed.positionRiskProfile : 'BALANCED';
      return { mode, months, dateFrom: parsed.dateFrom || null, dateTo: parsed.dateTo || null, positionRiskProfile, refreshOnStartup: parsed.refreshOnStartup !== false, attentionCenter: { ...fallback.attentionCenter, ...(parsed.attentionCenter ?? {}) }, hiddenTiles: Array.isArray(parsed.hiddenTiles) ? parsed.hiddenTiles.filter((key): key is string => typeof key === 'string').slice(0, 30) : [] };
    } catch {
      return fallback;
    }
  }

  async saveDashboardSettings(input: Omit<Partial<DashboardSettingsDto>, 'attentionCenter'> & { attentionCenter?: Partial<DashboardSettingsDto['attentionCenter']> }): Promise<DashboardSettingsDto> {
    const current = await this.dashboardSettings();
    const next: DashboardSettingsDto = {
      mode: input.mode === 'ALL' || input.mode === 'RANGE' || input.mode === 'LAST_MONTHS' ? input.mode : current.mode,
      months: Math.max(1, Math.min(120, Number(input.months ?? current.months) || current.months)),
      dateFrom: input.dateFrom === undefined ? current.dateFrom : input.dateFrom || null,
      dateTo: input.dateTo === undefined ? current.dateTo : input.dateTo || null,
      positionRiskProfile: input.positionRiskProfile === 'DEFENSIVE' || input.positionRiskProfile === 'BALANCED' || input.positionRiskProfile === 'AGGRESSIVE' ? input.positionRiskProfile : current.positionRiskProfile,
      refreshOnStartup: input.refreshOnStartup ?? current.refreshOnStartup,
      attentionCenter: { ...current.attentionCenter, ...(input.attentionCenter ?? {}) },
      hiddenTiles: input.hiddenTiles ? [...new Set(input.hiddenTiles)].slice(0, 30) : current.hiddenTiles
    };
    await this.prisma.appSetting.upsert({
      where: { key: DASHBOARD_SETTINGS_KEY },
      create: { key: DASHBOARD_SETTINGS_KEY, value: JSON.stringify(next), updatedAt: new Date() },
      update: { value: JSON.stringify(next), updatedAt: new Date() }
    });
    return next;
  }

  /** Ostatni raport odświeżania. W zaszyfrowanej bazie, nie w pamięci okna, bo wymienia tickery z portfela. */
  async lastRefreshReport(): Promise<RefreshReport | null> {
    const setting = await this.prisma.appSetting.findUnique({ where: { key: REFRESH_REPORT_KEY } });
    if (!setting?.value) return null;
    try {
      const parsed = JSON.parse(setting.value) as Partial<RefreshReport>;
      return typeof parsed.completedAt === 'string' && Array.isArray(parsed.issues) ? { completedAt: parsed.completedAt, issues: parsed.issues as RefreshIssue[] } : null;
    } catch {
      return null;
    }
  }

  async saveRefreshReport(report: RefreshReport): Promise<RefreshReport> {
    const next = { completedAt: report.completedAt, issues: report.issues.slice(0, REFRESH_REPORT_LIMIT) };
    const value = JSON.stringify(next);
    await this.prisma.appSetting.upsert({ where: { key: REFRESH_REPORT_KEY }, create: { key: REFRESH_REPORT_KEY, value, updatedAt: new Date() }, update: { value, updatedAt: new Date() } });
    return next;
  }

  async accountMetrics(input?: { accountId?: string | null }): Promise<{ fx?:FxStatusDto; freeFunds: MoneyDto; monthCashflow: MoneyDto; monthInflow: MoneyDto; monthOutflow: MoneyDto; freeFundsLabel: string; creditCard: { limit: MoneyDto | null; amountDue: MoneyDto; available: MoneyDto | null } | null }> {
    const now = new Date();
    const monthStart = new Date(Date.UTC(now.getFullYear(), now.getMonth(), 1));
    const accountSettings = await this.readAccountSettings();
    const accountIds = input?.accountId
      ? [input.accountId]
      : (await this.prisma.account.findMany({ where: { type: { not: 'INVESTMENT' }, deletedAt: null, isActive: true }, select: { id: true } }))
        .filter((account) => accountSettings[account.id]?.visibility !== 'SAVINGS')
        .map((account) => account.id);
    if (accountIds.length === 0) return { freeFunds: money(0n), monthCashflow: money(0n), monthInflow: money(0n), monthOutflow: money(0n), freeFundsLabel: 'Wolne środki', creditCard: null };
    const baseWhere = { ...visibleTransactionScope, accountId: { in: accountIds } };
    const [allGroups, monthGroups, account] = await Promise.all([
      this.prisma.transaction.groupBy({ by: ['currency', 'amountMinor'], where: baseWhere, _count: { _all: true } }),
      this.prisma.transaction.groupBy({ by: ['currency', 'amountMinor', 'bookingDate'], where: { ...baseWhere, bookingDate: { gte: monthStart } }, _count: { _all: true } }),
      input?.accountId ? this.prisma.account.findUnique({ where: { id: input.accountId } }) : Promise.resolve(null)
    ]);
    const currency = account?.currency ?? PLN;
    const fx = await this.fx.current(allGroups.some(g=>g.currency!==currency) ? [...allGroups.map(g=>g.currency),currency] : []);
    await this.fx.historical(monthGroups.filter(g=>g.currency!==currency && g.bookingDate).flatMap(g=>[g.currency,currency].map(c=>({currency:c,date:g.bookingDate}))),fx);
    const freeFunds = allGroups.reduce((sum,g)=>sum+fx.convert(BigInt(g.amountMinor),g.currency,undefined,currency)*BigInt(g._count._all),0n);
    const monthCashflow = monthGroups.reduce((sum,g)=>sum+fx.convert(BigInt(g.amountMinor),g.currency,g.bookingDate,currency)*BigInt(g._count._all),0n);
    // Rozbicie salda miesiąca na wpływy i wypływy (wszystkie operacje, także przelewy własne): wpływy − wypływy = monthCashflow.
    let monthInflowMinor = 0n;
    let monthOutflowMinor = 0n;
    for (const g of monthGroups) {
      const value = fx.convert(BigInt(g.amountMinor),g.currency,g.bookingDate,currency)*BigInt(g._count._all);
      if (value >= 0n) monthInflowMinor += value; else monthOutflowMinor -= value;
    }
    const monthInflow = money(monthInflowMinor, currency);
    const monthOutflow = money(monthOutflowMinor, currency);
    if (account?.type === 'CREDIT_CARD') {
      const amountDue = freeFunds < 0n ? -freeFunds : 0n;
      const rawLimit = accountSettings[String(account.id)]?.creditLimitMinor;
      const limit = rawLimit && /^\d+$/.test(rawLimit) ? BigInt(rawLimit) : null;
      const available = limit === null ? null : limit > amountDue ? limit - amountDue : 0n;
      return {
        fx:fx.status(),
        freeFunds: money(amountDue, currency),
        monthCashflow: money(monthCashflow, currency),
        monthInflow,
        monthOutflow,
        freeFundsLabel: 'Do spłaty',
        creditCard: { limit: limit === null ? null : money(limit, currency), amountDue: money(amountDue, currency), available: available === null ? null : money(available, currency) }
      };
    }
    return { fx:fx.status(), freeFunds: money(freeFunds, currency), monthCashflow: money(monthCashflow, currency), monthInflow, monthOutflow, freeFundsLabel: 'Wolne środki', creditCard: null };
  }

  /**
   * Saldo każdego konta (bez inwestycyjnych) w jego walucie — ta sama suma co „Wolne środki” w accountMetrics
   * dla jednego konta — oraz liczba przychodów i wydatków bez kategorii (jak w raporcie jakości danych).
   */
  async accountSummaries(): Promise<Array<{ accountId: string; balance: MoneyDto; uncategorizedCount: number }>> {
    const accounts = await this.prisma.account.findMany({ where: { type: { not: 'INVESTMENT' }, deletedAt: null }, select: { id: true, currency: true } });
    if (accounts.length === 0) return [];
    const ids = accounts.map((account) => account.id);
    const [groups, uncategorized] = await Promise.all([
      this.prisma.transaction.groupBy({ by: ['accountId', 'currency', 'amountMinor'], where: { ...visibleTransactionScope, accountId: { in: ids } }, _count: { _all: true } }),
      this.prisma.transaction.groupBy({ by: ['accountId'], where: { ...visibleTransactionScope, accountId: { in: ids }, categoryId: null, type: { in: ['EXPENSE', 'INCOME'] } }, _count: { _all: true } })
    ]);
    const currencyById = new Map(accounts.map((account) => [account.id, account.currency]));
    const needsFx = groups.some((g) => g.currency !== currencyById.get(g.accountId));
    const fx = await this.fx.current(needsFx ? [...new Set([...groups.map((g) => g.currency), ...accounts.map((account) => account.currency)])] : []);
    const balanceById = new Map<string, bigint>();
    for (const g of groups) {
      const target = currencyById.get(g.accountId) ?? PLN;
      balanceById.set(g.accountId, (balanceById.get(g.accountId) ?? 0n) + fx.convert(BigInt(g.amountMinor), g.currency, undefined, target) * BigInt(g._count._all));
    }
    const uncategorizedById = new Map(uncategorized.map((row) => [row.accountId, row._count._all]));
    return accounts.map((account) => ({
      accountId: account.id,
      balance: money(balanceById.get(account.id) ?? 0n, account.currency),
      uncategorizedCount: uncategorizedById.get(account.id) ?? 0
    }));
  }

  async lastAccountImport(accountId: string): Promise<{ fileName: string; importedAt: string; importedCount: number; skippedCount: number } | null> {
    const batch = await this.prisma.importBatch.findFirst({
      where: { transactions: { some: { accountId } } },
      orderBy: { importedAt: 'desc' },
      select: { fileName: true, importedAt: true, importedCount: true, skippedCount: true }
    });
    return batch ? { ...batch, importedAt: batch.importedAt.toISOString() } : null;
  }

  async lastPortfolioImport(accountId: string): Promise<{ fileName: string; importedAt: string; importedCount: number; skippedCount: number } | null> {
    const setting = await this.prisma.appSetting.findUnique({ where: { key: `portfolio.lastImport.${accountId}` } });
    if (!setting) return null;
    try {
      const parsed = JSON.parse(setting.value);
      return typeof parsed?.fileName === 'string' && typeof parsed?.importedAt === 'string' ? parsed : null;
    } catch { return null; }
  }

  private async recordPortfolioImport(accountId: string, data: { fileName: string; importedCount: number; skippedCount: number }): Promise<void> {
    const key = `portfolio.lastImport.${accountId}`;
    const value = JSON.stringify({ ...data, importedAt: new Date().toISOString() });
    await this.prisma.appSetting.upsert({ where: { key }, create: { key, value }, update: { value, updatedAt: new Date() } });
  }

  async clearAccountTransactions(accountId: string, confirmation: string): Promise<{ cleared: true; count: number }> {
    const account = await this.prisma.account.findUnique({ where: { id: accountId } });
    if (!account || account.deletedAt) throw new Error('Nie znaleziono konta');
    if (account.type === 'INVESTMENT') {
      if (confirmation !== 'Potwierdzam wyczyszczenie portfela') throw new Error('Niepoprawna fraza potwierdzająca');
      const [closedPositions, cashOperations, trades, positions] = await this.prisma.$transaction([
        this.prisma.xtbClosedPosition.deleteMany({ where: { accountId } }),
        this.prisma.xtbCashOperation.deleteMany({ where: { accountId } }),
        this.prisma.trade.deleteMany({ where: { accountId } }),
        this.prisma.position.deleteMany({ where: { accountId } })
      ]);
      return { cleared: true, count: closedPositions.count + cashOperations.count + trades.count + positions.count };
    }
    if (confirmation !== 'Potwierdzam usunięcie transakcji') throw new Error('Niepoprawna fraza potwierdzająca');
    const [counterLinks, result] = await this.prisma.$transaction([
      this.prisma.transaction.updateMany({ where: { counterAccountId: accountId }, data: { counterAccountId: null, isInternalTransfer: false, transferGroupId: null } }),
      this.prisma.transaction.deleteMany({ where: { accountId } })
    ]);
    return { cleared: true, count: result.count + counterLinks.count };
  }

  async report(input?: { accountId?: string | null; ownerId?: string | null; year?: number | null; month?: number | null; dateFrom?: string | null; dateTo?: string | null; categoryIds?: string[] | null; excludedCategoryIds?: string[] | null }): Promise<ReportDto> {
    const where: Record<string, unknown> = { ...visibleTransactionScope };
    if (input?.accountId) where.accountId = input.accountId;
    const ownerWhere = accountOwnerRelationWhere(input?.ownerId);
    if (ownerWhere) where.account = { ...(where.account as Record<string, unknown> | undefined), ...ownerWhere };
    const categoryFilter = await this.reportCategoryFilter(input?.categoryIds, input?.excludedCategoryIds);
    if (categoryFilter) where.categoryId = categoryFilter;
    if (input?.dateFrom || input?.dateTo) {
      const range: Record<string, Date> = {};
      if (input.dateFrom) range.gte = new Date(`${input.dateFrom}T00:00:00`);
      if (input.dateTo) range.lte = new Date(`${input.dateTo}T23:59:59`);
      where.bookingDate = range;
    } else if (input?.year && input?.month) {
      const start = new Date(Date.UTC(input.year, input.month - 1, 1));
      const end = new Date(Date.UTC(input.month === 12 ? input.year + 1 : input.year, input.month === 12 ? 0 : input.month, 1));
      where.bookingDate = { gte: start, lt: end };
    } else if (input?.year) {
      where.bookingDate = { gte: new Date(Date.UTC(input.year, 0, 1)), lt: new Date(Date.UTC(input.year + 1, 0, 1)) };
    }
    const sourceTransactions = (await this.prisma.transaction.findMany({ where, include: { category: true, account: true } })).filter((tx) => !isOwnTransfer(tx));
    const fx = await this.fx.historical(sourceTransactions.filter(tx=>tx.amountBaseMinor == null).map(tx=>({currency:tx.currency,date:tx.bookingDate})));
    const txs = sourceTransactions.map(tx=>({...tx,sourceAmountMinor:tx.amountMinor,amountMinor:fx.transaction(tx)}));
    const monthly = buildMonthlySeries(txs.map((tx) => ({ date: tx.bookingDate, amount: BigInt(tx.amountMinor) })), 36).map(({ month, incomeMinor, expenseMinor, cashflowMinor }) => ({ month, incomeMinor, expenseMinor, cashflowMinor }));
    const yearlyMap = new Map<string, { income: bigint; expense: bigint }>();
    const categories = new Map<string, { name: string; amount: bigint }>();
    const categoryMonthly = new Map<string, { month: string; categoryId: string | null; categoryName: string; amount: bigint }>();
    for (const tx of txs) {
      const amount = BigInt(tx.amountMinor);
      const y = `${tx.bookingDate.getFullYear()}`;
      const yr = yearlyMap.get(y) ?? { income: 0n, expense: 0n };
      if (amount > 0n) yr.income += amount;
      if (amount < 0n) yr.expense += amount;
      yearlyMap.set(y, yr);
      if (amount < 0n) {
        const key = tx.categoryId ?? 'uncategorized';
        const categoryName = tx.category?.name ?? 'Bez kategorii';
        const prev = categories.get(key) ?? { name: categoryName, amount: 0n };
        prev.amount += -amount;
        categories.set(key, prev);
        const month = `${tx.bookingDate.getFullYear()}-${String(tx.bookingDate.getMonth() + 1).padStart(2, '0')}`;
        const monthKey = `${month}:${key}`;
        const monthlyPrev = categoryMonthly.get(monthKey) ?? { month, categoryId: tx.categoryId, categoryName, amount: 0n };
        monthlyPrev.amount += -amount;
        categoryMonthly.set(monthKey, monthlyPrev);
      }
    }
    return {
      fx:fx.status(),
      monthly,
      yearly: Array.from(yearlyMap.entries()).sort(([a], [b]) => a.localeCompare(b)).map(([year, v]) => ({ year, incomeMinor: v.income.toString(), expenseMinor: v.expense.toString(), cashflowMinor: (v.income + v.expense).toString() })),
      categories: Array.from(categories.entries()).map(([categoryId, v]) => ({ categoryId: categoryId === 'uncategorized' ? null : categoryId, categoryName: v.name, amountMinor: v.amount.toString() })).sort((a, b) => Number(BigInt(b.amountMinor) - BigInt(a.amountMinor))),
      categoryMonthly: Array.from(categoryMonthly.values()).map((item) => ({ month: item.month, categoryId: item.categoryId, categoryName: item.categoryName, amountMinor: item.amount.toString() })).sort((a, b) => a.month.localeCompare(b.month) || a.categoryName.localeCompare(b.categoryName, 'pl')),
      categoryTransactions: txs
        .filter((tx) => BigInt(tx.sourceAmountMinor) < 0n)
        .map((tx) => ({
          id: tx.id,
          categoryId: tx.categoryId,
          categoryName: tx.category?.name ?? 'Bez kategorii',
          bookingDate: tx.bookingDate.toISOString(),
          accountName: tx.account.name,
          counterpartyName: tx.counterpartyName,
          title: tx.transactionTitle || tx.description,
          operationType: tx.operationType,
          amountMinor: (-BigInt(tx.sourceAmountMinor)).toString(),
          amountPlnMinor: (-BigInt(tx.amountMinor)).toString(),
          currency: tx.currency
        }))
        .sort((a, b) => Number(BigInt(b.amountPlnMinor) - BigInt(a.amountPlnMinor)) || b.bookingDate.localeCompare(a.bookingDate))
    };
  }
  async listCustomAssets(): Promise<CustomAssetDto[]> {
    const rows = await this.prisma.customAsset.findMany({ where: { isActive: true }, orderBy: [{ type: 'asc' }, { name: 'asc' }] });
    const hidden = await this.readDisplaySetting('hiddenAssets') as string[];
    return rows.map((row) => ({ ...customAssetRowToDto(row), includeInDashboard: !hidden.includes(row.id) }));
  }

  async readDisplaySetting(key: string): Promise<any> {
    const store = this.prisma.appSetting;
    if (!store) return key === 'hiddenAssets' ? [] : { mode: 'MANUAL', ids: [] };
    const row = await store.findUnique({ where: { key: `display_${key}_v1` } });
    try {
      const parsed = row ? JSON.parse(row.value) : null;
      if (key === 'hiddenAssets') return Array.isArray(parsed) ? parsed.filter((id) => typeof id === 'string') : [];
      return { mode: parsed?.mode === 'ALPHA' ? 'ALPHA' : 'MANUAL', ids: Array.isArray(parsed?.ids) ? parsed.ids.filter((id: unknown) => typeof id === 'string') : [] };
    }
    catch { return key === 'hiddenAssets' ? [] : { mode: 'MANUAL', ids: [] }; }
  }

  async saveDisplayOrder(input: { key: 'categories' | 'rules'; mode: 'MANUAL' | 'ALPHA'; ids: string[] }): Promise<{ saved: true }> {
    const value = JSON.stringify({ mode: input.mode, ids: [...new Set(input.ids)] });
    const key = `display_${input.key}_v1`;
    await this.prisma.appSetting.upsert({ where: { key }, create: { key, value, updatedAt: new Date() }, update: { value, updatedAt: new Date() } });
    return { saved: true };
  }

  private async orderDisplayRows<T extends { id: string }>(key: string, rows: T[], label: keyof T): Promise<T[]> {
    const setting = await this.readDisplaySetting(key);
    if (setting.mode === 'ALPHA') return rows.sort((a, b) => String(a[label]).localeCompare(String(b[label]), 'pl', { sensitivity: 'base', numeric: true }));
    const ranks = new Map<string, number>((setting.ids ?? []).map((id: string, index: number) => [id, index]));
    return rows.sort((a, b) => (ranks.get(a.id) ?? Infinity) - (ranks.get(b.id) ?? Infinity));
  }

  async setAssetDashboard(input: { id: string; included: boolean }): Promise<{ saved: true }> {
    const asset = await this.prisma.customAsset.findUnique({ where: { id: input.id } });
    if (!asset || !asset.isActive) throw new Error('Nie znaleziono aktywa');
    const hidden = new Set<string>(await this.readDisplaySetting('hiddenAssets'));
    if (input.included) hidden.delete(input.id); else hidden.add(input.id);
    const key = 'display_hiddenAssets_v1';
    const value = JSON.stringify([...hidden]);
    await this.prisma.appSetting.upsert({ where: { key }, create: { key, value, updatedAt: new Date() }, update: { value, updatedAt: new Date() } });
    return { saved: true };
  }

  async categorizeTransactions(input: { ids: string[]; categoryId: string }): Promise<{ count: number }> {
    const ids = [...new Set(input.ids)];
    return this.prisma.$transaction(async (db) => {
      const category = await db.category.findUnique({ where: { id: input.categoryId } });
      if (!category?.isActive) throw new Error('Wybierz aktywną kategorię');
      const count = await db.transaction.count({ where: { id: { in: ids }, ...visibleTransactionScope } });
      if (count !== ids.length) throw new Error('Niektóre transakcje zostały usunięte. Odśwież listę i zaznacz je ponownie.');
      const result = await db.transaction.updateMany({ where: { id: { in: ids }, ...visibleTransactionScope }, data: { categoryId: category.id } });
      return { count: result.count };
    });
  }

  async createCustomAsset(input: CreateCustomAssetInputDto): Promise<CustomAssetDto> {
    const name = input.name?.trim();
    if (!name) throw new Error('Podaj nazwę aktywa');
    const row = await this.prisma.customAsset.create({
      data: {
        id: randomUUID(),
        name,
        type: input.type,
        currentValueMinor: BigInt(input.currentValueMinor),
        purchaseValueMinor: input.purchaseValueMinor ? BigInt(input.purchaseValueMinor) : null,
        currency: input.currency ?? PLN,
        valuationDate: new Date(input.valuationDate),
        note: input.note?.trim() || null,
        isActive: true,
        createdAt: new Date(),
        updatedAt: new Date()
      }
    });
    return customAssetRowToDto(row as AnyRow);
  }

  async updateCustomAsset(input: { id: string; name?: string; type?: CustomAssetTypeDto; currentValueMinor?: string; purchaseValueMinor?: string | null; currency?: string; valuationDate?: string; note?: string | null; isActive?: boolean }): Promise<CustomAssetDto> {
    const row = await this.prisma.customAsset.update({
      where: { id: input.id },
      data: {
        name: input.name?.trim(),
        type: input.type,
        currentValueMinor: input.currentValueMinor === undefined ? undefined : BigInt(input.currentValueMinor),
        purchaseValueMinor: input.purchaseValueMinor === undefined ? undefined : input.purchaseValueMinor === null ? null : BigInt(input.purchaseValueMinor),
        currency: input.currency,
        valuationDate: input.valuationDate === undefined ? undefined : new Date(input.valuationDate),
        note: input.note === undefined ? undefined : input.note,
        isActive: input.isActive,
        updatedAt: new Date()
      }
    });
    return customAssetRowToDto(row as AnyRow);
  }

  async deleteCustomAsset(id: string): Promise<{ deleted: true }> {
    await this.updateCustomAsset({ id, isActive: false });
    return { deleted: true };
  }

  async listLiabilities(): Promise<LiabilityDto[]> {
    const rows = await this.prisma.liability.findMany({ where: { isActive: true }, orderBy: [{ type: 'asc' }, { name: 'asc' }] });
    return rows.map(liabilityRowToDto);
  }

  async createLiability(input: CreateLiabilityInputDto): Promise<LiabilityDto> {
    const name = input.name?.trim();
    if (!name) throw new Error('Podaj nazwę zobowiązania');
    const row = await this.prisma.liability.create({
      data: {
        id: randomUUID(),
        name,
        type: input.type,
        currentBalanceMinor: BigInt(input.currentBalanceMinor),
        currency: input.currency ?? PLN,
        monthlyPaymentMinor: input.monthlyPaymentMinor ? BigInt(input.monthlyPaymentMinor) : null,
        dueDate: input.dueDate ? new Date(input.dueDate) : null,
        note: input.note?.trim() || null,
        isActive: true,
        createdAt: new Date(),
        updatedAt: new Date()
      }
    });
    return liabilityRowToDto(row as AnyRow);
  }

  async updateLiability(input: { id: string; name?: string; type?: LiabilityTypeDto; currentBalanceMinor?: string; currency?: string; interestRateBps?: number | null; monthlyPaymentMinor?: string | null; dueDate?: string | null; note?: string | null; isActive?: boolean }): Promise<LiabilityDto> {
    const row = await this.prisma.liability.update({
      where: { id: input.id },
      data: {
        name: input.name?.trim(),
        type: input.type,
        currentBalanceMinor: input.currentBalanceMinor === undefined ? undefined : BigInt(input.currentBalanceMinor),
        currency: input.currency,
        interestRateBps: input.interestRateBps === undefined ? undefined : input.interestRateBps,
        monthlyPaymentMinor: input.monthlyPaymentMinor === undefined ? undefined : input.monthlyPaymentMinor === null ? null : BigInt(input.monthlyPaymentMinor),
        dueDate: input.dueDate === undefined ? undefined : input.dueDate ? new Date(input.dueDate) : null,
        note: input.note === undefined ? undefined : input.note,
        isActive: input.isActive,
        updatedAt: new Date()
      }
    });
    return liabilityRowToDto(row as AnyRow);
  }

  async deleteLiability(id: string): Promise<{ deleted: true }> {
    await this.updateLiability({ id, isActive: false });
    // Kredyt powiązany z usuniętym zobowiązaniem przestaje je aktualizować (inaczej wróciłoby przy odczycie Kredytów).
    await this.prisma.loan.updateMany({ where: { liabilityId: id }, data: { liabilityId: null, updatedAt: new Date() } });
    return { deleted: true };
  }

  async listFinancialGoals(): Promise<FinancialGoalDto[]> {
    const rows = await this.prisma.financialGoal.findMany({ where: { isArchived: false }, orderBy: [{ type: 'asc' }, { targetDate: 'asc' }] });
    return rows.map(financialGoalRowToDto);
  }

  async createFinancialGoal(input: CreateFinancialGoalInputDto): Promise<FinancialGoalDto> {
    const name = input.name?.trim();
    if (!name) throw new Error('Podaj nazwę celu');
    if (!input.type) throw new Error('Wybierz typ celu');
    if (!input.targetAmountMinor) throw new Error('Podaj kwotę celu');
    const row = await this.prisma.financialGoal.create({
      data: {
        id: randomUUID(),
        name,
        type: input.type,
        targetAmountMinor: BigInt(input.targetAmountMinor),
        currency: input.currency ?? PLN,
        targetDate: input.targetDate ? new Date(input.targetDate) : null,
        note: input.note?.trim() || null,
        isArchived: false,
        createdAt: new Date(),
        updatedAt: new Date()
      }
    });
    return financialGoalRowToDto(row as AnyRow);
  }

  async updateFinancialGoal(input: UpdateFinancialGoalInputDto): Promise<FinancialGoalDto> {
    const current = await this.prisma.financialGoal.findUnique({ where: { id: input.id } });
    if (!current) throw new Error('Nie znaleziono celu');
    const row = await this.prisma.financialGoal.update({
      where: { id: input.id },
      data: {
        name: input.name?.trim() || current.name,
        targetAmountMinor: input.targetAmountMinor ? BigInt(input.targetAmountMinor) : current.targetAmountMinor,
        currentAmountMinor: input.currentAmountMinor ? BigInt(input.currentAmountMinor) : current.currentAmountMinor,
        targetDate: input.targetDate === undefined ? current.targetDate : input.targetDate ? new Date(input.targetDate) : null,
        note: input.note === undefined ? current.note : input.note,
        updatedAt: new Date()
      }
    });
    return financialGoalRowToDto(row as AnyRow);
  }

  async deleteFinancialGoal(id: string): Promise<{ deleted: true }> {
    await this.prisma.financialGoal.delete({ where: { id } });
    return { deleted: true };
  }

  async budgetReport(input?: { accountId?: string | null; ownerId?: string | null; year?: number | null; month?: number | null; dateFrom?: string | null; dateTo?: string | null; categoryIds?: string[] | null; excludedCategoryIds?: string[] | null }): Promise<MonthlyBudgetDto[]> {
    const budgetWhere: Record<string, unknown> = {};
    if (input?.dateFrom || input?.dateTo) {
      const from = input.dateFrom ? new Date(`${input.dateFrom}T00:00:00`) : null;
      const to = input.dateTo ? new Date(`${input.dateTo}T23:59:59`) : null;
      const monthFilters: Array<{ year: number; month: number }> = [];
      const start = from ?? new Date(Date.UTC(1970, 0, 1));
      const end = to ?? new Date(Date.UTC(9999, 11, 31));
      const cursor = new Date(Date.UTC(start.getFullYear(), start.getMonth(), 1));
      const endMonth = new Date(Date.UTC(end.getFullYear(), end.getMonth(), 1));
      while (cursor <= endMonth) {
        monthFilters.push({ year: cursor.getUTCFullYear(), month: cursor.getUTCMonth() + 1 });
        cursor.setUTCMonth(cursor.getUTCMonth() + 1);
      }
      if (monthFilters.length > 0 && monthFilters.length < 240) budgetWhere.OR = monthFilters;
    } else {
      if (input?.year) budgetWhere.year = input.year;
      if (input?.month) budgetWhere.month = input.month;
    }
    const categoryFilter = await this.reportCategoryFilter(input?.categoryIds, input?.excludedCategoryIds);
    if (categoryFilter) budgetWhere.categoryId = categoryFilter;
    const budgets = await this.prisma.monthlyBudget.findMany({ where: budgetWhere, orderBy: [{ categoryName: 'asc' }, { year: 'asc' }, { month: 'asc' }] });
    const txWhere: Record<string, unknown> = { ...visibleTransactionScope };
    if (input?.accountId) txWhere.accountId = input.accountId;
    const ownerWhere = accountOwnerRelationWhere(input?.ownerId);
    if (ownerWhere) txWhere.account = { ...(txWhere.account as Record<string, unknown> | undefined), ...ownerWhere };
    if (categoryFilter) txWhere.categoryId = categoryFilter;
    if (input?.dateFrom || input?.dateTo) {
      const range: Record<string, Date> = {};
      if (input.dateFrom) range.gte = new Date(`${input.dateFrom}T00:00:00`);
      if (input.dateTo) range.lte = new Date(`${input.dateTo}T23:59:59`);
      txWhere.bookingDate = range;
    } else if (input?.year && input?.month) {
      const start = new Date(Date.UTC(input.year, input.month - 1, 1));
      const end = new Date(Date.UTC(input.month === 12 ? input.year + 1 : input.year, input.month === 12 ? 0 : input.month, 1));
      txWhere.bookingDate = { gte: start, lt: end };
    } else if (input?.year) {
      txWhere.bookingDate = { gte: new Date(Date.UTC(input.year, 0, 1)), lt: new Date(Date.UTC(input.year + 1, 0, 1)) };
    }
    const txs = await this.prisma.transaction.findMany({ where: txWhere, include: { category: true } });
    const budgetCurrencies = [...new Set(budgets.map(b=>b.currency))];
    const fx = await this.fx.current(budgetCurrencies);
    await this.fx.historical([
      ...txs.flatMap(tx=>[tx.currency,...budgetCurrencies].map(currency=>({currency,date:tx.bookingDate}))),
      ...budgets.map(b=>({currency:b.currency,date:new Date(Date.UTC(b.year,b.month-1,1))}))
    ],fx);
    const grouped = new Map<string, { id: string; year: number; month: number; categoryId: string | null; categoryName: string; planned: bigint; actual: bigint; rollover: bigint; plannedPln:bigint;actualPln:bigint;rolloverPln:bigint;currency: string }>();
    for (const budget of budgets) {
      const key = `${budget.year}:${budget.month}:${budget.categoryId ?? budget.categoryName}`;
      const current = grouped.get(key) ?? {
        id: budget.id,
        year: budget.year,
        month: budget.month,
        categoryId: budget.categoryId,
        categoryName: budget.categoryName,
        planned: 0n,
        actual: 0n,
        rollover: 0n,
        plannedPln:0n,actualPln:0n,rolloverPln:0n,
        currency: budget.currency
      };
      current.planned += BigInt(budget.plannedMinor as bigint) + BigInt(budget.rolloverMinor as bigint);
      current.rollover += BigInt(budget.rolloverMinor as bigint);
      const plannedDate=new Date(Date.UTC(budget.year,budget.month-1,1));
      const rateDate=fxDate(plannedDate)>fxDate(new Date()) ? undefined : plannedDate;
      current.plannedPln+=fx.convert(BigInt(budget.plannedMinor)+BigInt(budget.rolloverMinor),budget.currency,rateDate);
      current.rolloverPln+=fx.convert(BigInt(budget.rolloverMinor),budget.currency,rateDate);
      grouped.set(key, current);
    }
    for (const tx of txs) {
      const amount = BigInt(tx.amountMinor);
      if (amount >= 0n) continue;
      const month = tx.bookingDate.getUTCMonth() + 1;
      const year = tx.bookingDate.getUTCFullYear();
      const categoryKey = tx.categoryId ?? tx.category?.name ?? 'Bez kategorii';
      const key = `${year}:${month}:${categoryKey}`;
      const current = grouped.get(key);
      if (!current) continue;
      current.actual -= fx.transaction(tx,current.currency);
      current.actualPln-=fx.transaction(tx);
    }
    return Array.from(grouped.values()).map((row) => ({
      id: row.id,
      year: row.year,
      month: row.month,
      categoryId: row.categoryId,
      categoryName: row.categoryName,
      planned: money(row.planned, row.currency),
      actual: money(row.actual, row.currency),
      remaining: money(row.planned - row.actual, row.currency),
      rollover: money(row.rollover, row.currency),
      pln:{planned:money(row.plannedPln),actual:money(row.actualPln),remaining:money(row.plannedPln-row.actualPln),rollover:money(row.rolloverPln)},
      fx:fx.status()
    }));
  }

  async listMonthlyBudgets(input?: { year?: number; month?: number }): Promise<MonthlyBudgetDto[]> {
    const where: { year?: number; month?: number } = {};
    if (input?.year !== undefined) where.year = input.year;
    if (input?.month !== undefined) where.month = input.month;
    const budgets = await this.prisma.monthlyBudget.findMany({
      where,
      orderBy: [{ year: 'desc' }, { month: 'desc' }, { categoryName: 'asc' }]
    });
    if (budgets.length === 0) return [];
    const sortedPeriods = budgets
      .map((budget) => ({ year: budget.year, month: budget.month }))
      .sort((a, b) => a.year - b.year || a.month - b.month);
    const first = sortedPeriods[0]!;
    const last = sortedPeriods[sortedPeriods.length - 1]!;
    const start = new Date(Date.UTC(first.year, first.month - 1, 1));
    const end = new Date(Date.UTC(last.month === 12 ? last.year + 1 : last.year, last.month === 12 ? 0 : last.month, 1));
    const txs = await this.prisma.transaction.findMany({ where: { ...visibleTransactionScope, bookingDate: { gte: start, lt: end } }, include: { category: true } });
    const budgetCurrencies = [...new Set(budgets.map(b=>b.currency))];
    const fx = await this.fx.historical(txs.flatMap(tx=>[tx.currency,...budgetCurrencies].map(currency=>({currency,date:tx.bookingDate}))));
    return budgets.map((budget) => {
      const actual = txs
        .filter((tx) => tx.bookingDate.getUTCFullYear() === budget.year && tx.bookingDate.getUTCMonth() + 1 === budget.month)
        .filter((tx) => (budget.categoryId ? tx.categoryId === budget.categoryId : tx.category?.name === budget.categoryName))
        .filter((tx) => BigInt(tx.amountMinor) < 0n)
        .reduce((sum, tx) => sum - fx.transaction(tx,budget.currency), 0n);
      const planned = BigInt(budget.plannedMinor as bigint) + BigInt(budget.rolloverMinor as bigint);
      return {
        id: budget.id,
        year: budget.year,
        month: budget.month,
        categoryId: budget.categoryId,
        categoryName: budget.categoryName,
        planned: money(planned, budget.currency),
        actual: money(actual, budget.currency),
        remaining: money(planned - actual, budget.currency),
        rollover: money(BigInt(budget.rolloverMinor as bigint), budget.currency),
        fx:fx.status()
      };
    });
  }

  async createMonthlyBudget(input: CreateMonthlyBudgetInputDto): Promise<MonthlyBudgetDto> {
    const categoryName = input.categoryName.trim();
    const existing = await this.prisma.monthlyBudget.findFirst({
      where: input.categoryId
        ? { year: input.year, month: input.month, categoryId: input.categoryId }
        : { year: input.year, month: input.month, categoryId: null, categoryName }
    });
    if (existing) {
      await this.prisma.monthlyBudget.update({
        where: { id: existing.id },
        data: {
          plannedMinor: BigInt(input.plannedMinor),
          categoryName,
          rolloverMinor: input.rolloverMinor ? BigInt(input.rolloverMinor) : existing.rolloverMinor,
          currency: input.currency ?? existing.currency,
          updatedAt: new Date()
        }
      });
    } else {
      await this.prisma.monthlyBudget.create({
        data: {
          id: randomUUID(),
          year: input.year,
          month: input.month,
          categoryId: input.categoryId ?? null,
          categoryName,
          plannedMinor: BigInt(input.plannedMinor),
          rolloverMinor: input.rolloverMinor ? BigInt(input.rolloverMinor) : 0n,
          currency: input.currency ?? PLN,
          createdAt: new Date(),
          updatedAt: new Date()
        }
      });
    }
    const items = await this.listMonthlyBudgets({ year: input.year, month: input.month });
    return items.find((item) => item.categoryId === (input.categoryId ?? null) && item.categoryName === categoryName)
      ?? items.find((item) => item.categoryName === categoryName)
      ?? items[0]!;
  }

  async createAnnualBudget(input: CreateAnnualBudgetInputDto): Promise<MonthlyBudgetDto[]> {
    const categoryName = input.categoryName.trim();
    const annualPlannedMinor = BigInt(input.plannedMinor);
    const monthlyBaseMinor = annualPlannedMinor / 12n;
    const remainderMinor = annualPlannedMinor % 12n;
    for (let month = 1; month <= 12; month += 1) {
      // Budżet roczny jest łącznym limitem. Resztę groszy rozdzielamy po jednym
      // na pierwsze miesiące, dzięki czemu suma 12 miesięcy jest zawsze dokładna.
      const plannedMinor = monthlyBaseMinor + (BigInt(month) <= remainderMinor ? 1n : 0n);
      const existing = await this.prisma.monthlyBudget.findFirst({
        where: input.categoryId
          ? { year: input.year, month, categoryId: input.categoryId }
          : { year: input.year, month, categoryId: null, categoryName }
      });
      if (existing) {
        await this.prisma.monthlyBudget.update({
          where: { id: existing.id },
          data: {
            categoryName,
            plannedMinor,
            rolloverMinor: input.rolloverMinor ? BigInt(input.rolloverMinor) : existing.rolloverMinor,
            currency: input.currency ?? existing.currency,
            updatedAt: new Date()
          }
        });
      } else {
        await this.prisma.monthlyBudget.create({
          data: {
            id: randomUUID(),
            year: input.year,
            month,
            categoryId: input.categoryId ?? null,
            categoryName,
            plannedMinor,
            rolloverMinor: input.rolloverMinor ? BigInt(input.rolloverMinor) : 0n,
            currency: input.currency ?? PLN,
            createdAt: new Date(),
            updatedAt: new Date()
          }
        });
      }
    }
    return this.listMonthlyBudgets({ year: input.year });
  }

  async updateMonthlyBudget(input: UpdateMonthlyBudgetInputDto): Promise<MonthlyBudgetDto> {
    const current = await this.prisma.monthlyBudget.findUnique({ where: { id: input.id } });
    if (!current) throw new Error('Nie znaleziono budżetu');
    const row = await this.prisma.monthlyBudget.update({
      where: { id: input.id },
      data: {
        categoryId: input.categoryId === undefined ? current.categoryId : input.categoryId,
        categoryName: input.categoryName?.trim() || current.categoryName,
        plannedMinor: input.plannedMinor ? BigInt(input.plannedMinor) : current.plannedMinor,
        rolloverMinor: input.rolloverMinor ? BigInt(input.rolloverMinor) : current.rolloverMinor,
        currency: input.currency ?? current.currency,
        updatedAt: new Date()
      }
    });
    const items = await this.listMonthlyBudgets({ year: row.year, month: row.month });
    return items.find((item) => item.id === row.id) ?? items[0]!;
  }

  async deleteMonthlyBudget(id: string): Promise<{ deleted: true }> {
    await this.prisma.monthlyBudget.delete({ where: { id } });
    return { deleted: true };
  }

  async saveBenchmarkSnapshot(input: CreateBenchmarkSnapshotInputDto): Promise<{ saved: true }> {
    const symbol = input.symbol.trim().toUpperCase();
    await this.prisma.benchmarkSnapshot.upsert({
      where: { symbol_date: { symbol, date: normalizeDate(input.date) } },
      create: {
        id: randomUUID(),
        symbol,
        name: input.name?.trim() || symbol,
        date: normalizeDate(input.date),
        valueMinor: BigInt(input.valueMinor),
        createdAt: new Date()
      },
      update: {
        name: input.name?.trim() || symbol,
        valueMinor: BigInt(input.valueMinor)
      }
    });
    return { saved: true };
  }

  async listBankDeposits(): Promise<BankDepositDto[]> {
    const rawDeposits = await this.readBankDepositRows();
    const payouts = await readSavingsPayouts(this.prisma);
    const accountIds = Array.from(new Set(rawDeposits.map((deposit) => deposit.accountId)));
    const accounts = accountIds.length > 0
      ? await this.prisma.account.findMany({ where: { id: { in: accountIds } } })
      : [];
    const accountNames = new Map(accounts.map((account) => [account.id, account.name]));
    const fx = await this.fx.current(rawDeposits.map(row=>row.currency));
    return rawDeposits
      .map((row) => {
        const deposit = bankDepositRowToDto(row, accountNames.get(row.accountId) ?? 'Konto');
        const withdrawals = payouts.filter(p => p.kind === 'DEPOSIT' && p.productId === row.id);
        const payout = withdrawals.find(p => !p.isPartial);
        const total = BigInt(deposit.projectedValue.amountMinor);
        const paid = withdrawals.reduce((sum, p) => sum + BigInt(p.amountMinor), 0n);
        const remaining = payout ? 0n : total > paid ? total - paid : 0n;
        const interest = total > 0n ? BigInt(deposit.accruedInterest.amountMinor) * remaining / total : 0n;
        const interestToDate = total > 0n ? BigInt(deposit.interestToDate.amountMinor) * remaining / total : 0n;
        const result = { ...deposit, originalProjectedValue: deposit.projectedValue, withdrawals, payout,
          ...(withdrawals.length ? { principal: money(remaining - interest, row.currency), accruedInterest: money(interest, row.currency), interestToDate: money(interestToDate, row.currency), projectedValue: money(remaining, row.currency) } : {}) };
        const pln = {principal:money(fx.convert(BigInt(result.principal.amountMinor),row.currency)),accruedInterest:money(fx.convert(BigInt(result.accruedInterest.amountMinor),row.currency)),interestToDate:money(fx.convert(BigInt(result.interestToDate.amountMinor),row.currency)),tax:money(fx.convert(BigInt(result.tax.amountMinor),row.currency)),projectedValue:money(fx.convert(BigInt(result.projectedValue.amountMinor),row.currency))};
        return {...result,pln,fx:fx.status()};
      })
      .sort((a, b) => new Date(a.maturityDate).getTime() - new Date(b.maturityDate).getTime());
  }

  async createBankDeposit(input: CreateBankDepositInputDto): Promise<BankDepositDto> {
    if (!input.accountId) throw new Error('Wybierz konto dla lokaty');
    const name = input.name?.trim();
    if (!name) throw new Error('Podaj nazwę lokaty');
    const account = await this.prisma.account.findUnique({ where: { id: input.accountId } });
    if (!account || account.deletedAt) throw new Error('Nie znaleziono konta dla lokaty');
    const rows = await this.readBankDepositRows();
    const row: BankDepositRow = {
      id: randomUUID(),
      accountId: input.accountId,
      name,
      principalMinor: input.principalMinor,
      currency: input.currency ?? account.currency ?? PLN,
      startDate: new Date(input.startDate).toISOString(),
      months: input.months,
      annualRateBps: input.annualRateBps,
      capitalization: input.capitalization,
      includeBelkaTax: input.includeBelkaTax ?? true,
      createdAt: new Date().toISOString()
    };
    await this.writeBankDepositRows([...rows, row]);
    return bankDepositRowToDto(row, account.name);
  }

  async deleteBankDeposit(id: string): Promise<{ deleted: true }> {
    const rows = await this.readBankDepositRows();
    await this.writeBankDepositRows(rows.filter((row) => row.id !== id));
    return { deleted: true };
  }

  async savingsPayoutCandidates(input: { accountId: string; amountMinor?: string; currency: string }): Promise<Array<{ id: string; date: string; description: string; amountMinor: string }>> {
    const linked = new Set((await readSavingsPayouts(this.prisma)).map(p => p.transactionId));
    const rows = await this.prisma.transaction.findMany({ where: { accountId: input.accountId, amountMinor: input.amountMinor ? BigInt(input.amountMinor) : { gt: 0n }, currency: input.currency, ...visibleTransactionScope }, orderBy: { bookingDate: 'desc' }, take: 500 });
    return rows.filter(row => !linked.has(row.id)).map(row => ({ id: row.id, date: row.bookingDate.toISOString(), description: row.description, amountMinor: row.amountMinor.toString() }));
  }

  async withdrawSaving(input: WithdrawSavingInputDto): Promise<SavingsPayoutDto> {
    if (input.transactionId) {
      const transaction = await this.prisma.transaction.findUnique({ where: { id: input.transactionId } });
      if (!transaction || transaction.deletedAt) throw new Error('Nie znaleziono wybranego przelewu. Odśwież historię konta.');
      input = { ...input, date: transaction.bookingDate.toISOString() };
    }
    const date = new Date(input.date);
    if (input.kind === 'DEPOSIT') {
      const product = (await this.listBankDeposits()).find(p => p.id === input.productId);
      if (!product) throw new Error('Nie znaleziono lokaty.');
      if (dayKey(date) < dayKey(new Date(product.maturityDate))) throw new Error('Lokatę można wypłacić po jej zakończeniu.');
      return settleSaving(this.prisma, input, { name: product.name, currency: product.principal.currency, totalValueMinor: (product.originalProjectedValue ?? product.projectedValue).amountMinor });
    }
    if (input.kind === 'BOND') {
      const product = (await this.listBondValuations()).find(p => p.id === input.productId);
      if (!product) throw new Error('Nie znaleziono obligacji.');
      if (!product.isRedeemed && dayKey(date) < dayKey(new Date(product.maturityDate))) throw new Error('Najpierw wykonaj wcześniejszy wykup obligacji.');
      return settleSaving(this.prisma, input, { name: product.seriesCode, currency: product.currentValue.currency }, tx => tx.bond.update({ where: { id: product.id }, data: { isRedeemed: true, redeemedAt: product.redeemedAt ? new Date(product.redeemedAt) : date } }));
    }
    const product = (await this.listEmployeeSavingsPlans()).find(p => p.id === input.productId);
    if (!product) throw new Error('Nie znaleziono oszczędności.');
    if (product.contributions.some(c => c.amount.currency !== product.currency)) throw new Error('Rozliczenie produktu z wpłatami w różnych walutach wymaga najpierw ujednolicenia waluty.');
    if (product.contributions.some(c => dayKey(new Date(c.contributionDate)) > dayKey(date))) throw new Error('Data wypłaty nie może poprzedzać ostatniej wpłaty.');
    return settleSaving(this.prisma, input, product);
  }

  async listRecurringPayments(): Promise<RecurringPaymentDto[]> {
    const rows = await this.readRecurringPaymentRows();
    return rows.map(recurringPaymentRowToDto).sort((a, b) => a.daysUntilNextPayment - b.daysUntilNextPayment);
  }

  async upsertRecurringPayment(input: UpsertRecurringPaymentInputDto): Promise<RecurringPaymentDto> {
    const account = await this.prisma.account.findUnique({ where: { id: input.accountId } });
    if (!account || account.deletedAt) throw new Error('Nie znaleziono konta dla płatności cyklicznej');
    const frequency = input.frequency === 'YEARLY' ? 'YEARLY' : 'MONTHLY';
    const dayOfMonth = Math.max(1, Math.min(31, Math.trunc(input.dayOfMonth)));
    const monthOfYear = frequency === 'YEARLY'
      ? Math.max(1, Math.min(12, Math.trunc(input.monthOfYear ?? 1)))
      : null;
    const rows = await this.readRecurringPaymentRows();
    const now = new Date().toISOString();
    const existing = input.id ? rows.find((row) => row.id === input.id) : null;
    const row: RecurringPaymentRow = {
      id: existing?.id ?? randomUUID(),
      accountId: input.accountId,
      name: input.name.trim(),
      amountMinor: input.amountMinor,
      currency: input.currency ?? account.currency ?? PLN,
      categoryId: input.categoryId ?? null,
      frequency,
      monthOfYear,
      dayOfMonth,
      reminderDaysBefore: input.reminderDaysBefore === null || input.reminderDaysBefore === undefined ? null : Math.max(0, Math.min(365, Math.trunc(input.reminderDaysBefore))),
      url: input.url?.trim() || null,
      note: input.note?.trim().slice(0, 500) || null,
      isActive: input.isActive ?? true,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now
    };
    if (!row.name) throw new Error('Podaj nazwę płatności');
    if (!/^-?\d+$/.test(row.amountMinor)) throw new Error('Kwota musi być liczbą w groszach');
    const next = existing ? rows.map((item) => item.id === row.id ? row : item) : [...rows, row];
    await this.writeRecurringPaymentRows(next);
    return recurringPaymentRowToDto(row);
  }

  async deleteRecurringPayment(id: string): Promise<{ deleted: true }> {
    const rows = await this.readRecurringPaymentRows();
    await this.writeRecurringPaymentRows(rows.filter((row) => row.id !== id));
    return { deleted: true };
  }

  async listNotes(): Promise<NoteDto[]> {
    const rows = await this.readNoteRows();
    return rows.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  async upsertNote(input: UpsertNoteInputDto): Promise<NoteDto> {
    const rows = await this.readNoteRows();
    const now = new Date().toISOString();
    const existing = input.id ? rows.find((row) => row.id === input.id) : null;
    const row: NoteRow = {
      id: existing?.id ?? randomUUID(),
      title: input.title.trim() || 'Notatka',
      body: input.body,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now
    };
    const next = existing ? rows.map((item) => item.id === row.id ? row : item) : [row, ...rows];
    await this.writeNoteRows(next);
    return row;
  }

  async deleteNote(id: string): Promise<{ deleted: true }> {
    const rows = await this.readNoteRows();
    await this.writeNoteRows(rows.filter((row) => row.id !== id));
    return { deleted: true };
  }

  async listPortfolioAllocationTargets(): Promise<PortfolioAllocationTargetDto[]> {
    return this.readPortfolioAllocationTargetRows();
  }

  async upsertPortfolioAllocationTarget(input: { classKey: string; name: string; targetPct: number }): Promise<PortfolioAllocationTargetDto> {
    const classKey = input.classKey.trim();
    const name = input.name.trim();
    const targetPct = Math.max(0, Math.min(100, Number(input.targetPct)));
    if (!classKey) throw new Error('Brak klasy aktywów dla targetu');
    if (!name) throw new Error('Brak nazwy klasy aktywów');
    if (!Number.isFinite(targetPct)) throw new Error('Target musi być liczbą');
    const rows = await this.readPortfolioAllocationTargetRows();
    const now = new Date().toISOString();
    const row: PortfolioAllocationTargetRow = { classKey, name, targetPct, updatedAt: now };
    const next = rows.some((item) => item.classKey === classKey)
      ? rows.map((item) => item.classKey === classKey ? row : item)
      : [...rows, row];
    await this.writePortfolioAllocationTargetRows(next);
    return row;
  }

  async wealthOverview(): Promise<WealthOverviewDto> {
    const dashboard = await this.dashboard();
    const customAssets = await this.listCustomAssets();
    const liabilities = await this.listLiabilities();
    const goals = await this.listFinancialGoals();
    const fx = await this.fx.current([...customAssets.map(a=>a.currentValue.currency),...liabilities.map(l=>l.currentBalance.currency)]);
    fx.include(dashboard.fx);
    const convertedAssets = customAssets.map(a=>({...a,currentValuePln:money(fx.convert(BigInt(a.currentValue.amountMinor),a.currentValue.currency))}));
    const convertedLiabilities = liabilities.map(l=>({...l,currentBalancePln:money(fx.convert(BigInt(l.currentBalance.amountMinor),l.currentBalance.currency))}));
    const customAssetsValue = sumBigInt(convertedAssets.map((asset) => BigInt(asset.currentValuePln.amountMinor)));
    const liabilitiesValue = sumBigInt(convertedLiabilities.map((liability) => BigInt(liability.currentBalancePln.amountMinor)));
    const cash = BigInt(dashboard.cashBalance.amountMinor);
    const portfolio = BigInt(dashboard.portfolioValue.amountMinor);
    const bonds = BigInt(dashboard.bondsValue.amountMinor);
    const deposits = BigInt(dashboard.depositsValue.amountMinor);
    const assetsTotal = cash + portfolio + bonds + deposits + customAssetsValue;
    const netWorth = assetsTotal - liabilitiesValue;
    const averageMonthlyExpenses = await this.averageMonthlyExpenses(6,fx);
    // Gotówka poza bankiem (aktywo własne) jest płynna i należy do klasy „Gotówka i banki”.
    const outsideCash = sumBigInt(convertedAssets.filter((a) => a.type === 'CASH_OUTSIDE_BANK').map((a) => BigInt(a.currentValuePln.amountMinor)));
    const liquidAssets = cash + outsideCash + portfolio;
    const emergencyFundMonths = averageMonthlyExpenses > 0n ? Number(liquidAssets) / Number(averageMonthlyExpenses) : null;
    const classes = [
      { name: 'Gotówka i banki', value: cash + outsideCash },
      { name: 'Portfel inwestycyjny', value: portfolio },
      { name: 'Obligacje skarbowe', value: bonds },
      { name: 'Lokaty bankowe', value: deposits },
      { name: 'Aktywa własne', value: customAssetsValue - outsideCash }
    ];
    return {
      cashBalance: money(cash),
      portfolioValue: money(portfolio),
      bondsValue: money(bonds),
      depositsValue: money(deposits),
      customAssetsValue: money(customAssetsValue),
      liabilitiesValue: money(liabilitiesValue),
      assetsTotal: money(assetsTotal),
      netWorth: money(netWorth),
      emergencyFundMonths,
      assetsByClass: buildShare(classes),
      fx:fx.status(),
      customAssets:convertedAssets,
      liabilities:convertedLiabilities,
      goals
    };
  }

  async portfolioAnalytics(): Promise<PortfolioAnalyticsDto> {
    const summary = await this.portfolioSummary();
    const investmentAccounts = await this.prisma.account.findMany({ where: { type: 'INVESTMENT', deletedAt: null }, select: { id: true, name: true, currency: true } });
    const accountIds = investmentAccounts.map((account) => account.id);
    const allTrades = accountIds.length > 0
      ? await this.prisma.trade.findMany({ where: { accountId: { in: accountIds } }, include: { instrument: true }, orderBy: { executedAt: 'asc' } })
      : [];
    const activeInstrumentIds = Array.from(new Set([
      ...allTrades.map((trade) => trade.instrumentId),
      ...summary.positions.map((position) => position.instrumentId)
    ]));
    const closedRows = accountIds.length > 0
      ? await this.prisma.xtbClosedPosition.findMany({ where: { accountId: { in: accountIds } }, orderBy: { closeTime: 'desc' } })
      : [];
    const dividends = activeInstrumentIds.length > 0
      ? await this.prisma.dividendEvent.findMany({ where: { instrumentId: { in: activeInstrumentIds } }, orderBy: { paidAt: 'asc' } })
      : [];
    const benchmarkRows = accountIds.length > 0
      ? await this.prisma.benchmarkSnapshot.findMany({ orderBy: [{ symbol: 'asc' }, { date: 'asc' }] })
      : [];
    const cashRows = accountIds.length > 0
      ? await this.prisma.xtbCashOperation.findMany({ where: { accountId: { in: accountIds } }, orderBy: { time: 'asc' } })
      : [];
    const importedClosedInvestments = closedRows.map((row) => closedInvestmentRowToDto(row as AnyRow));
    const reportedClosures = new Set(closedRows.map((row) => `${row.accountId}|${row.instrumentId}|${row.closeTime.toISOString().slice(0, 19)}`));
    const generatedClosedInvestments = buildClosedInvestmentsFromTrades(allTrades as unknown as AnyRow[], reportedClosures);
    const closedInvestments = [
      ...importedClosedInvestments,
      ...generatedClosedInvestments
    ].sort((a, b) => b.closeTime.localeCompare(a.closeTime));
    const fx = await this.fx.current(summary.positions.map(p=>p.value.currency), summary.fxRatesPln);
    fx.include(summary.fx);
    const nativeSeries = buildPortfolioAccountSeriesFromLedger({ accounts: investmentAccounts, summaries: summary.xtbAccounts, cashRows: cashRows as unknown as AnyRow[], trades: allTrades as unknown as AnyRow[], closedInvestments });
    await this.fx.historical([
      ...cashRows.map(row=>({currency:row.currency,date:row.time})),
      ...dividends.map(row=>({currency:row.currency,date:row.paidAt})),
      ...closedInvestments.flatMap(row=>[{currency:row.purchaseValue.currency,date:row.openTime},{currency:row.saleValue.currency,date:row.closeTime}]),
      ...Object.values(nativeSeries).flat().map(row=>({currency:row.currency,date:periodEndDate(row.period)}))
    ],fx);
    for (const row of closedInvestments) row.pln = {
      purchaseValue: money(fx.convert(BigInt(row.purchaseValue.amountMinor),row.purchaseValue.currency,row.openTime),PLN),
      saleValue: money(fx.convert(BigInt(row.saleValue.amountMinor),row.saleValue.currency,row.closeTime),PLN),
      profitLoss: money(fx.convert(BigInt(row.profitLoss.amountMinor),row.profitLoss.currency,row.closeTime),PLN)
    };
    const dividendCashRows = (cashRows as unknown as AnyRow[]).filter((row) => row.type === 'DIVIDEND' || row.type === 'WITHHOLDING_TAX').map(row=>({...row,amountMinor:fx.convert(BigInt(row.amountMinor as bigint),String(row.currency),row.time as Date),currency:PLN}));
    const dividendsByMonth = dividendCashRows.some((row) => (row as AnyRow).type === 'DIVIDEND')
      ? groupCashDividendsByMonth(dividendCashRows)
      : groupDividendsByMonth(dividends.map(row=>({...row,amountMinor:fx.convert(BigInt(row.amountMinor),row.currency,row.paidAt),taxMinor:fx.convert(BigInt(row.taxMinor ?? 0),row.currency,row.paidAt),currency:PLN})) as unknown as AnyRow[]);
    const heatmapByTicker = new Map<string, { name: string; ticker: string; valueMinor: bigint; costMinor: bigint; pnlMinor: bigint; currency: string }>();
    for (const position of summary.positions.filter((item) => item.status === 'OPEN' && BigInt(item.value.amountMinor) > 0n)) {
      const key = position.ticker.toUpperCase();
      const valueMinor = fx.convert(BigInt(position.value.amountMinor),position.value.currency);
      const pnlMinor = fx.convert(BigInt(position.pnl.amountMinor),position.pnl.currency);
      const current = heatmapByTicker.get(key) ?? { name: position.name, ticker: position.ticker, valueMinor: 0n, costMinor: 0n, pnlMinor: 0n, currency: PLN };
      current.valueMinor += valueMinor;
      current.costMinor += valueMinor - pnlMinor;
      current.pnlMinor += pnlMinor;
      heatmapByTicker.set(key, current);
    }
    const heatmap = Array.from(heatmapByTicker.values()).map((item) => ({
      name: item.name,
      ticker: item.ticker,
      valueMinor: item.valueMinor.toString(),
      returnPct: item.costMinor === 0n ? 0 : Number(item.pnlMinor) / Number(item.costMinor) * 100,
      currency: item.currency
    }));    const cost = sumBigInt(summary.positions.filter(p=>p.status==='OPEN').map((p) => fx.convert(BigInt(p.value.amountMinor) - BigInt(p.pnl.amountMinor),p.value.currency)));
    const totalValue = BigInt(summary.totalValue.amountMinor);
    const totalPnl = BigInt(summary.totalPnl.amountMinor);
    const nominalReturnPct = cost === 0n ? null : Number(totalPnl) / Number(cost) * 100;
    const accountSeries = convertPortfolioSeries(nativeSeries,
      cashRows.filter(isExternalCashFlow).map(row=>({accountId:row.accountId,currency:row.currency,amountMinor:row.amountMinor,time:row.time})),
      closedInvestments.map(row=>({accountId:row.accountId ?? '',currency:row.profitLoss.currency,amountMinor:row.profitLoss.amountMinor,time:row.closeTime})),fx);
    return {
      totalValue: summary.totalValue,
      totalPnl: summary.totalPnl,
      fx: fx.status(),
      twrPct: fx.status().complete ? nominalReturnPct : null,
      irrPct: fx.status().complete ? estimateSimpleIrr(summary.positions.map(p=>({...p,value:money(fx.convert(BigInt(p.value.amountMinor),p.value.currency),PLN),pnl:money(fx.convert(BigInt(p.pnl.amountMinor),p.pnl.currency),PLN)}))) : null,
      nominalReturnPct: fx.status().complete ? nominalReturnPct : null,
      heatmap,
      closedInvestments,
      dividendsByMonth,
      benchmarkComparisons: buildBenchmarkComparisons(benchmarkRows as unknown as AnyRow[]),
      accountSeriesByDay: accountSeries.daily,
      accountSeriesByMonth: accountSeries.monthly,
      accountSeriesByWeek: accountSeries.weekly,
      accountSeriesByYear: accountSeries.yearly
    };
  }

  private async averageMonthlyExpenses(months: number, context?:FxContext): Promise<bigint> {
    const from = monthStart(months - 1);
    const txs = await this.prisma.transaction.findMany({ where: { ...visibleTransactionScope, type: 'EXPENSE', isInternalTransfer: false, bookingDate: { gte: from } } });
    const fx = await this.fx.historical(txs.filter(tx=>tx.amountBaseMinor == null).map(tx=>({currency:tx.currency,date:tx.bookingDate})),context);
    const totalExpense = txs.filter((tx) => BigInt(tx.amountMinor) < 0n).reduce((sum, tx) => sum - fx.transaction(tx), 0n);
    if (!fx.status().complete) return 0n; // Do not infer an emergency-fund horizon from an incomplete expense history.
    return months <= 0 ? 0n : totalExpense / BigInt(months);
  }

  async listInstruments(): Promise<InstrumentDto[]> {
    const rows = await this.prisma.instrument.findMany({ orderBy: [{ ticker: 'asc' }] });
    return rows.map((row) => ({
      id: row.id,
      ticker: row.ticker,
      isin: row.isin,
      name: row.name,
      type: row.type as InstrumentDto['type'],
      currency: row.currency,
      exchange: row.exchange,
      providerSymbol: row.providerSymbol,
      quoteProvider: normalizeQuoteProvider(row.quoteProvider)
    }));
  }

  async listEmployeeSavingsPlans(): Promise<EmployeeSavingsPlanDto[]> {
    const rows = await this.readEmployeeSavingsRows();
    const payouts = await readSavingsPayouts(this.prisma);
    const accounts = rows.length ? await this.prisma.account.findMany({ where: { id: { in: [...new Set(rows.map((row) => row.accountId))] } }, select: { id: true, name: true } }) : [];
    const names = new Map(accounts.map((account) => [account.id, account.name]));
    const fx = await this.fx.current(rows.map(row=>row.currency));
    const now = new Date();
    return rows.map((row) => {
      const payout = payouts.find(p => p.kind === 'OTHER' && p.productId === row.id);
      const contributions = row.contributions.map((item) => {
        const amount = BigInt(item.amountMinor);
        const currentValue = calculateIrregularSavingValue(amount, item.contributionDate, row.annualRateBps, payout ? new Date(payout.date) : now);
        return {
          id: item.id,
          amount: money(amount, item.currency),
          contributionDate: item.contributionDate,
          source: item.source,
          accruedInterest: money(currentValue - amount, item.currency),
          currentValue: money(currentValue, item.currency),
          createdAt: item.createdAt
        };
      }).sort((a, b) => new Date(b.contributionDate).getTime() - new Date(a.contributionDate).getTime());
      const principal = contributions.reduce((sum, item) => sum + BigInt(item.amount.amountMinor), 0n);
      const currentValue = contributions.reduce((sum, item) => sum + BigInt(item.currentValue.amountMinor), 0n);
      const converted = fx.convert(payout ? 0n : currentValue,row.currency);
      const interestPln = fx.convert(payout ? 0n : currentValue-principal,row.currency);
      const currentValuePln = row.currency === PLN || fx.rates.has(row.currency) ? money(converted) : null;
      return {
        id: row.id, accountId: row.accountId, accountName: names.get(row.accountId) ?? null, name: row.name, currency: row.currency,
        annualRateBps: row.annualRateBps, principal: money(principal, row.currency), accruedInterest: money(currentValue - principal, row.currency),
        currentValue: money(payout ? 0n : currentValue, row.currency), currentValuePln: payout ? money(0n) : currentValuePln,
        accruedInterestPln:money(interestPln), fx:fx.status(), contributions, createdAt: row.createdAt, payout
      };
    }).sort((a, b) => a.name.localeCompare(b.name, 'pl'));
  }

  async createEmployeeSavingsPlan(input: CreateEmployeeSavingsPlanInputDto): Promise<EmployeeSavingsPlanDto> {
    const account = await this.prisma.account.findUnique({ where: { id: input.accountId } });
    if (!account || account.deletedAt) throw new Error('Nie znaleziono konta dla oszczędności.');
    if (!input.name.trim()) throw new Error('Podaj nazwę oszczędności.');
    const row: EmployeeSavingsPlanRow = {
      id: randomUUID(), accountId: input.accountId, name: input.name.trim(), currency: input.currency,
      annualRateBps: Math.max(0, Math.trunc(input.annualRateBps)), createdAt: new Date().toISOString(),
      contributions: [{ id: randomUUID(), amountMinor: input.initialAmountMinor, currency: input.currency, contributionDate: normalizeDate(input.initialContributionDate).toISOString(), source: input.initialSource, createdAt: new Date().toISOString() }]
    };
    const rows = await this.readEmployeeSavingsRows();
    await this.writeEmployeeSavingsRows([...rows, row]);
    return (await this.listEmployeeSavingsPlans()).find((item) => item.id === row.id)!;
  }

  async addEmployeeSavingsContribution(input: AddEmployeeSavingsContributionInputDto): Promise<EmployeeSavingsPlanDto> {
    if ((await readSavingsPayouts(this.prisma)).some(p => p.kind === 'OTHER' && p.productId === input.planId)) throw new Error('Nie można dodawać wpłat do wypłaconych oszczędności.');
    const rows = await this.readEmployeeSavingsRows();
    const row = rows.find((item) => item.id === input.planId);
    if (!row) throw new Error('Nie znaleziono produktu oszczędnościowego.');
    if (input.currency !== row.currency) throw new Error(`Wpłata musi być w walucie produktu (${row.currency}).`);
    row.contributions.push({ id: randomUUID(), amountMinor: input.amountMinor, currency: input.currency, contributionDate: normalizeDate(input.contributionDate).toISOString(), source: input.source, createdAt: new Date().toISOString() });
    await this.writeEmployeeSavingsRows(rows);
    return (await this.listEmployeeSavingsPlans()).find((item) => item.id === row.id)!;
  }

  async deleteEmployeeSavingsPlan(id: string): Promise<{ deleted: true }> {
    await this.writeEmployeeSavingsRows((await this.readEmployeeSavingsRows()).filter((row) => row.id !== id));
    return { deleted: true };
  }

  async updateInstrument(input: { id: string; ticker?: string; name?: string; exchange?: string | null; providerSymbol?: string | null; quoteProvider?: InstrumentDto['quoteProvider']; currency?: string }): Promise<InstrumentDto> {
    const current = await this.prisma.instrument.findUnique({ where: { id: input.id } });
    if (!current) throw new Error('Nie znaleziono instrumentu');
    const ticker = input.ticker?.trim().toUpperCase();
    const nextCurrency = input.currency === undefined ? current.currency : input.currency.trim().toUpperCase() || current.currency;
    const nextTicker = ticker || current.ticker;
    const rawProviderSymbol = input.providerSymbol === undefined ? current.providerSymbol : input.providerSymbol?.trim().toUpperCase() || null;
    const nextProviderSymbol = rawProviderSymbol && rawProviderSymbol !== nextTicker ? rawProviderSymbol : null;
    const nextQuoteProvider = input.quoteProvider === undefined ? normalizeQuoteProvider(current.quoteProvider) : normalizeQuoteProvider(input.quoteProvider);
    const nextExchange = input.exchange === undefined ? current.exchange : input.exchange?.trim().toUpperCase() || null;
    const nextName = input.name?.trim() || current.name;
    if (nextTicker !== current.ticker || nextCurrency !== current.currency) {
      const duplicate = await this.prisma.instrument.findFirst({ where: { id: { not: input.id }, ticker: nextTicker, currency: nextCurrency } });
      if (duplicate) {
        return this.mergeDuplicateInstrument({
          sourceId: current.id,
          targetId: duplicate.id,
          ticker: nextTicker,
          name: nextName,
          currency: nextCurrency,
          exchange: nextExchange,
          providerSymbol: nextProviderSymbol,
          quoteProvider: nextQuoteProvider
        });
      }
    }
    const quoteSourceChanged = nextTicker !== current.ticker
      || nextCurrency !== current.currency
      || nextProviderSymbol !== current.providerSymbol
      || nextQuoteProvider !== normalizeQuoteProvider(current.quoteProvider)
      || nextExchange !== current.exchange;
    const row = await this.prisma.instrument.update({
      where: { id: input.id },
      data: {
        ticker: nextTicker,
        name: nextName,
        currency: nextCurrency,
        exchange: nextExchange,
        providerSymbol: nextProviderSymbol,
        quoteProvider: nextQuoteProvider,
        updatedAt: new Date()
      }
    });
    if (quoteSourceChanged) {
      await this.prisma.priceQuote.deleteMany({ where: { instrumentId: input.id } });
    }
    return {
      id: row.id,
      ticker: row.ticker,
      isin: row.isin,
      name: row.name,
      type: row.type as InstrumentDto['type'],
      currency: row.currency,
      exchange: row.exchange,
      providerSymbol: row.providerSymbol,
      quoteProvider: normalizeQuoteProvider(row.quoteProvider)
    };
  }


  private async mergeDuplicateInstrument(input: {
    sourceId: string;
    targetId: string;
    ticker: string;
    name: string;
    currency: string;
    exchange: string | null;
    providerSymbol: string | null;
    quoteProvider: InstrumentDto['quoteProvider'];
  }): Promise<InstrumentDto> {
    const sourceTrades = await this.prisma.trade.findMany({ where: { instrumentId: input.sourceId }, select: { accountId: true } });
    const targetTrades = await this.prisma.trade.findMany({ where: { instrumentId: input.targetId }, select: { accountId: true } });
    const sourcePositions = await this.prisma.position.findMany({ where: { instrumentId: input.sourceId }, select: { accountId: true } });
    const targetPositions = await this.prisma.position.findMany({ where: { instrumentId: input.targetId }, select: { accountId: true } });
    const affectedAccountIds = Array.from(new Set([
      ...sourceTrades.map((row) => row.accountId),
      ...targetTrades.map((row) => row.accountId),
      ...sourcePositions.map((row) => row.accountId),
      ...targetPositions.map((row) => row.accountId)
    ]));
    const sourceQuotes = await this.prisma.priceQuote.findMany({ where: { instrumentId: input.sourceId } });
    const sourceAliases = await this.prisma.brokerInstrumentAlias.findMany({ where: { instrumentId: input.sourceId } });

    const row = await this.prisma.$transaction(async (tx) => {
      for (const quote of sourceQuotes) {
        await tx.priceQuote.upsert({
          where: { instrumentId_date: { instrumentId: input.targetId, date: quote.date } },
          create: {
            id: randomUUID(),
            instrumentId: input.targetId,
            date: quote.date,
            closeMinor: quote.closeMinor,
            source: quote.source
          },
          update: {}
        });
      }

      for (const alias of sourceAliases) {
        const existingAlias = await tx.brokerInstrumentAlias.findUnique({
          where: { broker_brokerTicker: { broker: alias.broker, brokerTicker: alias.brokerTicker } }
        });
        if (existingAlias && existingAlias.id !== alias.id) {
          await tx.brokerInstrumentAlias.delete({ where: { id: alias.id } });
        } else {
          await tx.brokerInstrumentAlias.update({
            where: { id: alias.id },
            data: {
              instrumentId: input.targetId,
              exchange: input.exchange ?? alias.exchange,
              providerSymbol: input.providerSymbol ?? alias.providerSymbol
            }
          });
        }
      }

      await tx.position.deleteMany({
        where: {
          instrumentId: { in: [input.sourceId, input.targetId] },
          ...(affectedAccountIds.length > 0 ? { accountId: { in: affectedAccountIds } } : {})
        }
      });
      await tx.trade.updateMany({ where: { instrumentId: input.sourceId }, data: { instrumentId: input.targetId } });
      await tx.dividendEvent.updateMany({ where: { instrumentId: input.sourceId }, data: { instrumentId: input.targetId } });
      await tx.xtbCashOperation.updateMany({ where: { instrumentId: input.sourceId }, data: { instrumentId: input.targetId, ticker: input.ticker, instrumentName: input.name } });
      await tx.xtbClosedPosition.updateMany({ where: { instrumentId: input.sourceId }, data: { instrumentId: input.targetId, ticker: input.ticker, instrumentName: input.name } });
      await tx.priceQuote.deleteMany({ where: { instrumentId: input.sourceId } });
      const updated = await tx.instrument.update({
        where: { id: input.targetId },
        data: {
          ticker: input.ticker,
          name: input.name,
          currency: input.currency,
          exchange: input.exchange,
          providerSymbol: input.providerSymbol,
          quoteProvider: input.quoteProvider,
          updatedAt: new Date()
        }
      });
      await tx.instrument.delete({ where: { id: input.sourceId } });
      return updated;
    });

    for (const accountId of affectedAccountIds) {
      await this.recalculatePosition(accountId, input.targetId);
    }

    return {
      id: row.id,
      ticker: row.ticker,
      isin: row.isin,
      name: row.name,
      type: row.type as InstrumentDto['type'],
      currency: row.currency,
      exchange: row.exchange,
      providerSymbol: row.providerSymbol,
      quoteProvider: normalizeQuoteProvider(row.quoteProvider)
    };
  }

  async createTrade(input: CreateTradeInputDto): Promise<TradeDto> {
    if (!input.accountId) throw new Error('Wybierz konto brokerskie');
    const currency = input.currency ?? PLN;
    const instrument = await this.upsertInstrument(input.ticker, input.instrumentName, input.instrumentType, currency, input.providerSymbol, input.exchange, input.quoteProvider);
    const isManualTrade = !input.externalId;
    const externalId = input.externalId ?? `MANUAL:TRADE:${randomUUID()}`;
    const commissionMinor = BigInt(input.commissionMinor ?? '0');
    const taxMinor = BigInt(input.taxMinor ?? '0');
    const existing = await this.prisma.trade.findFirst({ where: { accountId: input.accountId, externalId }, include: { instrument: true } });
    if (existing) return tradeRowToDto(existing as AnyRow);

    let row: AnyRow | null = null;
    try {
      row = await this.prisma.trade.create({
        data: {
          id: randomUUID(),
          accountId: input.accountId,
          instrumentId: instrument.id,
          side: input.side,
          quantity: input.quantity,
          priceMinor: BigInt(input.priceMinor),
          commissionMinor,
          taxMinor,
          currency,
          executedAt: new Date(input.executedAt),
          externalId
        },
        include: { instrument: true }
      });
      if (isManualTrade) {
        await this.createManualTradeCashOperation({
          accountId: input.accountId,
          instrumentId: instrument.id,
          ticker: instrument.ticker,
          instrumentName: instrument.name,
          side: input.side,
          quantity: input.quantity,
          priceMinor: BigInt(input.priceMinor),
          commissionMinor,
          taxMinor,
          currency,
          executedAt: new Date(input.executedAt),
          tradeId: String(row.id)
        });
        if (input.autoFundCash && input.side === 'BUY') {
          await this.createManualTradeFundingOperation({
            accountId: input.accountId,
            ticker: instrument.ticker,
            quantity: input.quantity,
            priceMinor: BigInt(input.priceMinor),
            commissionMinor,
            taxMinor,
            currency,
            executedAt: new Date(input.executedAt),
            tradeId: String(row.id),
            amountMinor: input.autoFundCashAmountMinor ? BigInt(input.autoFundCashAmountMinor) : undefined
          });
        }
      }
      if (!this.atomicXtbImport) await this.recalculatePosition(input.accountId, instrument.id);
      return tradeRowToDto(row as AnyRow);
    } catch (error) {
      if (row) {
        await this.runBatch([
          this.prisma.xtbCashOperation.deleteMany({
            where: {
              accountId: input.accountId,
              externalId: { in: [`MANUAL:TRADE:${row.id}`, `MANUAL:FUND:${row.id}`, `BROKER:TRADE:${row.id}`, `BROKER:FUND:${row.id}`] }
            }
          }),
          this.prisma.trade.deleteMany({ where: { id: String(row.id) } })
        ]).catch(() => undefined);
        await this.recalculatePosition(input.accountId, instrument.id).catch(() => undefined);
      }
      throw error;
    }
  }

  async deleteOpenPosition(id: string): Promise<{ deleted: true; deletedTrades: number }> {
    const position = await this.prisma.position.findUnique({
      where: { id },
      include: { instrument: true, account: true }
    });
    if (!position) throw new Error('Nie znaleziono pozycji');
    if (position.status !== 'OPEN') throw new Error('Ręcznie można usunąć tylko otwartą pozycję');
    const [deletedTrades] = await this.prisma.$transaction([
      this.prisma.trade.deleteMany({ where: { accountId: position.accountId, instrumentId: position.instrumentId } }),
      this.prisma.position.delete({ where: { id } })
    ]);
    return { deleted: true, deletedTrades: deletedTrades.count };
  }

  async deleteTrade(id: string): Promise<{ deleted: true }> {
    const trade = await this.prisma.trade.findUnique({ where: { id }, include: { instrument: true } });
    if (!trade) throw new Error('Nie znaleziono transakcji');
    const accountId = String(trade.accountId);
    const instrumentId = String(trade.instrumentId);
    await this.prisma.$transaction([
      this.prisma.xtbCashOperation.deleteMany({
        where: {
          accountId,
          externalId: {
            in: [
              `MANUAL:TRADE:${id}`,
              `MANUAL:FUND:${id}`,
              `BROKER:TRADE:${id}`,
              `BROKER:FUND:${id}`
            ]
          }
        }
      }),
      this.prisma.trade.delete({ where: { id } })
    ]);
    const remainingTrades = await this.prisma.trade.count({ where: { accountId, instrumentId } });
    if (remainingTrades === 0) {
      await this.prisma.position.deleteMany({ where: { accountId, instrumentId } });
    } else {
      await this.recalculatePosition(accountId, instrumentId);
    }
    return { deleted: true };
  }

  async saveQuote(input: PriceQuoteInputDto): Promise<{ saved: true }> {
    const instrument = await this.prisma.instrument.findFirst({ where: { ticker: input.ticker.trim().toUpperCase(), currency: input.currency } });
    if (!instrument) throw new Error('Najpierw dodaj instrument/transakcje dla tego tickera');
    await this.prisma.priceQuote.upsert({
      where: { instrumentId_date: { instrumentId: instrument.id, date: normalizeDate(input.date) } },
      create: {
        id: randomUUID(),
        instrumentId: instrument.id,
        date: normalizeDate(input.date),
        closeMinor: BigInt(input.closeMinor),
        source: input.source ?? 'MANUAL'
      },
      update: {
        closeMinor: BigInt(input.closeMinor),
        source: input.source ?? 'MANUAL'
      }
    });
    return { saved: true };
  }

  /** Wiersze bez tickera: jednoznaczne dopasowanie do instrumentów tego konta, potem wszystkich w aplikacji (ISIN, nazwa). */
  private async matchBrokerInstruments(accountId: string, mapping: BrokerTradeImportMappingDto, rows: ParsedBrokerTradeRow[]): Promise<ParsedBrokerTradeRow[]> {
    const typed = Object.entries(mapping.rowTickers ?? {}).filter(([, t]) => cleanTicker(t));
    if (typed.length) {
      const byRow = new Map(typed.map(([n, t]) => [Number(n), cleanTicker(t)]));
      rows = rows.map((row) => { const t = byRow.get(row.rowNumber); return t ? { ...row, ticker: t, errors: row.errors.filter((e) => e !== 'Brak tickera'), autofilled: [...row.autofilled.filter((a) => !a.startsWith('ticker')), 'ticker: wpisany w wierszu'] } : row; });
    }
    if (mapping.matchInstruments === false || !rows.some((r) => !r.ticker && (r.instrumentName || r.isin))) return rows;
    const all = await this.prisma.instrument.findMany({ select: { id: true, ticker: true, name: true, isin: true } });
    const ownIds = new Set((await this.prisma.trade.findMany({ where: { accountId }, select: { instrumentId: true }, distinct: ['instrumentId'] })).map((t) => t.instrumentId));
    const own = all.filter((i) => ownIds.has(i.id));
    return rows.map((row) => {
      if (row.ticker) return row;
      const hit = matchInstrument(row.instrumentName, row.isin, own) ?? matchInstrument(row.instrumentName, row.isin, all);
      if (!hit) return row;
      return { ...row, ticker: hit.ticker, errors: row.errors.filter((e) => e !== 'Brak tickera'), autofilled: [...row.autofilled, `ticker: ${hit.how}`] };
    });
  }

  async previewBrokerTradeImport(input: BrokerTradeImportInput): Promise<BrokerTradeImportPreviewDto> {
    const table = parseRawTable(input, { headerRowIndex: 0 });
    const savedProfile = input.mapping ? null : await this.getDefaultBrokerTradeMapping(input.accountId, input.format);
    const mapping = input.mapping ?? savedProfile?.mapping ?? inferBrokerTradeMapping(table.columns);
    const rows = mapping ? (await this.matchBrokerInstruments(input.accountId, mapping, parseBrokerTradeRows(table.rows, mapping, input.fileName, input.fallbackTicker))).slice(0, 1000).map(toBrokerTradePreviewRow) : [];
    const columnValues = Object.fromEntries(table.columns.map((column) => [column, [...new Set(table.rows.map((r) => readMapped(r, column)).filter(Boolean))].slice(0, 20)]));
    return {
      columnValues,
      totalRows: table.rows.length,
      status: mapping && isBrokerTradeMappingReady(mapping, input.fallbackTicker) ? 'READY' : 'NEEDS_MAPPING',
      parserName: input.profileName?.trim() || savedProfile?.name || 'Ręczne mapowanie brokera',
      format: input.format,
      columns: table.columns,
      mapping,
      rows,
      errors: mapping && isBrokerTradeMappingReady(mapping, input.fallbackTicker) ? [] : ['Wybierz wymagane kolumny. Jeżeli plik nie zawiera tickera, wpisz go ręcznie.']
    };
  }

  async importBrokerTrades(input: BrokerTradeImportInput): Promise<BrokerTradeImportResultDto> {
    const account = await this.prisma.account.findUnique({ where: { id: input.accountId } });
    if (!account) throw new Error('Nie znaleziono konta brokerskiego');
    if (account.type !== 'INVESTMENT') throw new Error('Import brokera wymaga konta inwestycyjnego');
    const table = parseRawTable(input, { headerRowIndex: 0 });
    const savedProfile = input.mapping ? null : await this.getDefaultBrokerTradeMapping(input.accountId, input.format);
    const mapping = input.mapping ?? savedProfile?.mapping ?? inferBrokerTradeMapping(table.columns);
    if (!mapping || !isBrokerTradeMappingReady(mapping, input.fallbackTicker)) {
      throw new Error('Import brokera wymaga daty, operacji, ilości, ceny oraz tickera z pliku lub wpisanego ręcznie.');
    }
    const parsedRows = await this.matchBrokerInstruments(input.accountId, mapping, parseBrokerTradeRows(table.rows, mapping, input.fileName, input.fallbackTicker));
    const fileHash = brokerTradeImportFileHash(input, mapping);
    const skippedRows: BrokerTradeImportResultDto['skippedRows'] = [];
    const errors: string[] = [];
    let importedTrades = 0;

    if (input.mapping || input.profileName) {
      await this.saveDefaultBrokerTradeMapping(input, mapping);
    }

    const previousImport = await this.prisma.importBatch.findFirst({
      where: { fileHash, status: { in: ['COMPLETED', 'PARTIAL'] } },
      orderBy: { importedAt: 'desc' }
    });
    if (previousImport) {
      const reason = `Ten plik był już importowany (${dateOnly(previousImport.importedAt)}). Pominięto cały import.`;
      return {
        accountId: input.accountId,
        fileName: input.fileName,
        rowCount: parsedRows.length,
        importedTrades: 0,
        skippedCount: parsedRows.length,
        skippedRows: parsedRows.map((row) => ({ ...toBrokerTradePreviewRow(row), reason })),
        errors: [reason]
      };
    }

    const rowOccurrenceCounter = new Map<string, number>();
    const importStartedAt = new Date();

    for (const row of parsedRows) {
      if (row.errors.length > 0) {
        const reason = row.errors.join(', ');
        skippedRows.push({ ...toBrokerTradePreviewRow(row), reason });
        errors.push(`Wiersz ${row.rowNumber}: ${reason}`);
        continue;
      }
      const currency = row.currency || account.currency || xtbFileCurrency(input.fileName) || PLN;
      const rowFingerprint = brokerTradeRowFingerprint(row, currency);
      const occurrence = (rowOccurrenceCounter.get(rowFingerprint) ?? 0) + 1;
      rowOccurrenceCounter.set(rowFingerprint, occurrence);
      const externalId = brokerTradeExternalId(input.accountId, row, currency, occurrence);
      const duplicate = await this.findExistingBrokerTrade({
        accountId: input.accountId,
        row,
        currency,
        externalId,
        importStartedAt
      });
      if (duplicate) {
        skippedRows.push({ ...toBrokerTradePreviewRow(row), reason: 'Duplikat - transakcja z tego wiersza była już importowana' });
        continue;
      }
      const trade = await this.createTrade({
        accountId: input.accountId,
        ticker: row.ticker!,
        instrumentName: row.instrumentName || row.ticker!,
        instrumentType: row.instrumentType,
        providerSymbol: row.providerSymbol,
        exchange: row.exchange,
        currency,
        side: row.side!,
        quantity: row.quantity!,
        priceMinor: row.priceMinor!.toString(),
        commissionMinor: row.commissionMinor.toString(),
        taxMinor: row.taxMinor.toString(),
        executedAt: row.executedAt!.toISOString(),
        externalId
      });
      await this.createManualTradeCashOperation({
        accountId: input.accountId,
        instrumentId: trade.instrumentId,
        ticker: trade.ticker,
        instrumentName: row.instrumentName || trade.ticker,
        side: row.side!,
        quantity: row.quantity!,
        priceMinor: row.priceMinor!,
        commissionMinor: row.commissionMinor,
        taxMinor: row.taxMinor,
        currency,
        executedAt: row.executedAt!,
        tradeId: trade.id,
        externalPrefix: 'BROKER'
      });
      if (input.autoFundCash && row.side === 'BUY') {
        await this.createManualTradeFundingOperation({
          accountId: input.accountId,
          ticker: trade.ticker,
          quantity: row.quantity!,
          priceMinor: row.priceMinor!,
          commissionMinor: row.commissionMinor,
          taxMinor: row.taxMinor,
          currency,
          executedAt: row.executedAt!,
          tradeId: trade.id,
          externalPrefix: 'BROKER'
        });
      }
      importedTrades++;
    }

    await this.prisma.importBatch.create({
      data: {
        id: randomUUID(),
        profileId: null,
        fileName: input.fileName,
        fileHash,
        rowCount: parsedRows.length,
        importedCount: importedTrades,
        skippedCount: parsedRows.length - importedTrades,
        status: errors.length > 0 && importedTrades > 0 ? 'PARTIAL' : errors.length > 0 ? 'FAILED' : 'COMPLETED'
      }
    });
    await this.recordPortfolioImport(input.accountId, {
      fileName: input.fileName,
      importedCount: importedTrades,
      skippedCount: parsedRows.length - importedTrades
    });

    return {
      accountId: input.accountId,
      fileName: input.fileName,
      rowCount: parsedRows.length,
      importedTrades,
      skippedCount: parsedRows.length - importedTrades,
      skippedRows,
      errors
    };
  }

  private async findExistingBrokerTrade(input: {
    accountId: string;
    row: ParsedBrokerTradeRow;
    currency: string;
    externalId: string;
    importStartedAt: Date;
  }): Promise<AnyRow | null> {
    const externalDuplicate = await this.prisma.trade.findFirst({
      where: { accountId: input.accountId, externalId: input.externalId },
      include: { instrument: true }
    });
    if (externalDuplicate) return externalDuplicate as AnyRow;

    const instrument = await this.prisma.instrument.findFirst({
      where: { ticker: input.row.ticker!, currency: input.currency }
    });
    if (!instrument) return null;

    const candidates = await this.prisma.trade.findMany({
      where: {
        accountId: input.accountId,
        instrumentId: instrument.id,
        side: input.row.side!,
        priceMinor: input.row.priceMinor!,
        commissionMinor: input.row.commissionMinor,
        taxMinor: input.row.taxMinor,
        currency: input.currency,
        executedAt: input.row.executedAt!,
        createdAt: { lt: input.importStartedAt }
      },
      include: { instrument: true }
    });
    const quantity = normalizeQuantityForFingerprint(input.row.quantity!);
    return (candidates as AnyRow[]).find((candidate) => normalizeQuantityForFingerprint(String(candidate.quantity)) === quantity) ?? null;
  }

  async quoteIntegrityAudit() {
    const rows=await this.prisma.instrument.findMany({include:{quotes:{orderBy:{date:'desc'},take:1}},orderBy:{id:'asc'},take:1001});
    const items=rows.slice(0,1000).flatMap(instrument=>{
      const quote=instrument.quotes[0];if(!quote)return [];
      const reason=quoteIntegrityReason({...instrument,source:quote.source??''});
      return reason?[{instrumentId:instrument.id,ticker:instrument.ticker,name:instrument.name,currency:instrument.currency,providerSymbol:instrument.providerSymbol??null,exchange:instrument.exchange??null,quoteProvider:String((instrument as {quoteProvider?:string}).quoteProvider??'AUTO'),closeMinor:String(quote.closeMinor),source:quote.source??'',quoteDate:quote.date.toISOString(),reason}]:[];
    });
    return {readOnly:true as const,scope:'LATEST_QUOTE_ONLY' as const,checked:Math.min(rows.length,1000),complete:rows.length<=1000,items};
  }

  async refreshMarketPrices(input?: { instrumentIds?: string[]; accountIds?: string[]; source?: 'STOOQ' | 'MANUAL' }): Promise<MarketQuoteRefreshResultDto> {
    const instruments = await this.prisma.instrument.findMany({
      where: input?.instrumentIds?.length ? { id: { in: input.instrumentIds } } : undefined,
      orderBy: { ticker: 'asc' }
    });
    const items: MarketQuoteRefreshResultDto['items'] = [];
    let refreshedCount = 0;
    const openPositions = await this.prisma.position.findMany({
      where: {
        status: 'OPEN',
        ...(input?.accountIds?.length ? { accountId: { in: input.accountIds } } : {})
      }
    });
    const quantityByInstrumentId = new Map<string, number>();
    for (const position of openPositions) {
      quantityByInstrumentId.set(position.instrumentId, (quantityByInstrumentId.get(position.instrumentId) ?? 0) + Number(position.quantity));
    }
    const fx = await this.fx.current(instruments.map(instrument=>instrument.currency));
    let currentOpenValuePln = 0n;
    let previousOpenValuePln = 0n;
    for (const instrument of instruments) {
      const configuredProvider = input?.source === 'MANUAL' ? 'MANUAL' : normalizeQuoteProvider(instrument.quoteProvider);
      const stooqCandidates = stooqSymbolCandidates({ ticker: instrument.ticker, exchange: instrument.exchange, providerSymbol: instrument.providerSymbol, allowUs: configuredProvider === 'STOOQ' });
      const yahooCandidates = yahooSymbolCandidates({ ticker: instrument.ticker, exchange: instrument.exchange, providerSymbol: instrument.providerSymbol });
      const biznesRadarCandidates = biznesRadarSymbolCandidates({ ticker: instrument.ticker, providerSymbol: instrument.providerSymbol, allowEquities: configuredProvider === 'BIZNESRADAR' });
      const providerCandidates = configuredProvider === 'YAHOO'
        ? yahooCandidates
        : configuredProvider === 'STOOQ'
          ? stooqCandidates
          : configuredProvider === 'BIZNESRADAR'
            ? biznesRadarCandidates
            : configuredProvider === 'MANUAL'
              ? []
              : [...biznesRadarCandidates, ...yahooCandidates, ...stooqCandidates];
      const providerSymbol = providerCandidates.join(', ') || instrument.providerSymbol || instrument.ticker;
      const source = configuredProvider;
      const quantity = quantityByInstrumentId.get(instrument.id) ?? 0;
      try {
        let quote: { closeMinor: bigint; previousCloseMinor?: bigint | null; previousCloseDate?: Date | null; date: Date; symbol: string; source: string; currency: string } | null = null;
        const errors: string[] = [];
        if (source === 'AUTO' || source === 'BIZNESRADAR') {
          for (const candidate of biznesRadarCandidates) {
            try {
              const candidateQuote = await fetchLatestBiznesRadarQuote(candidate);
              if (candidateQuote) {
                quote = { ...candidateQuote, symbol: candidate, source: 'BIZNESRADAR', currency: 'PLN' };
                break;
              }
            } catch (error) {
              errors.push(`${candidate}: ${error instanceof Error ? error.message : 'błąd BiznesRadar'}`);
            }
          }
        }
        if (!quote && (source === 'AUTO' || source === 'YAHOO')) {
          for (const candidate of yahooCandidates) {
            if (quote) break;
            try {
              const candidateQuote = await fetchLatestYahooQuote(candidate);
              if (candidateQuote) {
                quote = { ...candidateQuote, symbol: candidate, source: candidateQuote.unitNormalized ? 'YAHOO:UNIT' : 'YAHOO' };
                break;
              }
            } catch (error) {
              errors.push(`${candidate}: ${error instanceof Error ? error.message : 'błąd Yahoo'}`);
            }
          }
        }
        if (!quote && (source === 'AUTO' || source === 'STOOQ')) {
          for (const candidate of stooqCandidates) {
            if (quote) break;
            try {
              const candidateQuote = await fetchLatestStooqQuote(candidate);
              if (candidateQuote) {
                const currency = /\.us$/i.test(candidate) ? 'USD' : /^(?:[a-z0-9]+|[a-z0-9]+\.pl)$/i.test(candidate) ? 'PLN' : '';
                if (!currency) throw new Error('Nie można potwierdzić waluty tego notowania Stooq. Wybierz inne źródło ceny.');
                quote = { ...candidateQuote, symbol: candidate, source: 'STOOQ', currency };
                break;
              }
            } catch (error) {
              errors.push(`${candidate}: ${error instanceof Error ? error.message : 'błąd Stooq'}`);
            }
          }
        }
        if (!quote) {
          const message = source === 'MANUAL'
            ? 'Dla instrumentu wybrano cenę ręczną. Wprowadź notowanie ręcznie albo zmień źródło danych.'
            : errors.length > 0
              ? errors.slice(0, 3).join('; ')
              : `Nie znaleziono ceny w źródle ${quoteProviderLabel(source)}. Sprawdź symbol dostawcy albo wybierz inne źródło.`;
          items.push({ instrumentId: instrument.id, ticker: instrument.ticker, providerSymbol, source, status: errors.length > 0 ? 'ERROR' : 'NOT_FOUND', price: null, dailyChangePct: null, message });
          continue;
        }
        let dailyChangePct: number | null = quote.previousCloseMinor && quote.previousCloseMinor > 0n ? Number(quote.closeMinor - quote.previousCloseMinor) / Number(quote.previousCloseMinor) * 100 : null;
        if (quote.currency !== instrument.currency) {
          const quoteFx = await this.fx.current([quote.currency, instrument.currency]);
          const closeMinor = quoteFx.convert(quote.closeMinor, quote.currency, undefined, instrument.currency);
          const previousCloseMinor = quote.previousCloseMinor == null ? null : quoteFx.convert(quote.previousCloseMinor, quote.currency, undefined, instrument.currency);
          if (!quoteFx.status().complete || closeMinor <= 0n) throw new Error(`Brak kursu do przeliczenia ${quote.currency}/${instrument.currency}. Nie zapisano ceny w niewłaściwej walucie.`);
          quote = { ...quote, closeMinor, previousCloseMinor, source: `${quote.source}:FX:${quote.currency}/${instrument.currency}:${quoteFx.currentDates.get(quote.currency) ?? quoteFx.currentDates.get(instrument.currency) ?? ''}` };
        }
        if (quote.previousCloseMinor && quote.previousCloseMinor > 0n) {
          if (quantity > 0) {
            currentOpenValuePln += fx.convert(BigInt(Math.round(Number(quote.closeMinor) * quantity)), instrument.currency);
            previousOpenValuePln += fx.convert(BigInt(Math.round(Number(quote.previousCloseMinor) * quantity)), instrument.currency);
          }
        }
        const date = normalizeDate(quote.date.toISOString());
        // Usuwamy tylko późniejsze notowania tego samego dostawcy (np. błędnie datowane); spóźniony inny dostawca nie kasuje nowszej ceny.
        await this.prisma.priceQuote.deleteMany({ where: { instrumentId: instrument.id, date: { gt: date }, source: { startsWith: quote.source.split(':')[0]! } } });
        await this.prisma.priceQuote.upsert({
          where: { instrumentId_date: { instrumentId: instrument.id, date } },
          create: { id: randomUUID(), instrumentId: instrument.id, date, closeMinor: quote.closeMinor, source: quote.source },
          update: { closeMinor: quote.closeMinor, source: quote.source }
        });
        if (quote.previousCloseMinor && quote.previousCloseMinor > 0n) {
          // Prawdziwa data poprzedniej sesji od dostawcy; inaczej poprzedni dzień roboczy, nigdy weekend (audyt U-16).
          const previousDate = quote.previousCloseDate && quote.previousCloseDate < date ? normalizeDate(quote.previousCloseDate.toISOString()) : previousQuoteDate(date, instrument.exchange || (quote.source.startsWith('BIZNESRADAR') || /\.WA$/i.test(instrument.providerSymbol ?? '') ? 'GPW' : null));
          await this.prisma.priceQuote.upsert({
            where: { instrumentId_date: { instrumentId: instrument.id, date: previousDate } },
            create: { id: randomUUID(), instrumentId: instrument.id, date: previousDate, closeMinor: quote.previousCloseMinor, source: `${quote.source}:PREVIOUS_CLOSE` },
            update: { closeMinor: quote.previousCloseMinor, source: `${quote.source}:PREVIOUS_CLOSE` }
          });
        }
        const quotedProviderSymbol = quote.symbol.toUpperCase();
        if (quote.symbol && source !== 'AUTO' && instrument.providerSymbol !== quotedProviderSymbol) {
          await this.prisma.instrument.update({ where: { id: instrument.id }, data: { providerSymbol: quotedProviderSymbol, updatedAt: new Date() } });
        }
        refreshedCount++;
        items.push({ instrumentId: instrument.id, ticker: instrument.ticker, providerSymbol: quote.symbol, source: quote.source, status: 'OK', price: money(quote.closeMinor, instrument.currency), dailyChangePct, message: null });
      } catch (error) {
        items.push({
          instrumentId: instrument.id,
          ticker: instrument.ticker,
          providerSymbol,
          source,
          status: 'ERROR',
          price: null,
          dailyChangePct: null,
          message: marketRefreshErrorMessage(error)
        });
      }
    }
    const dailyChangePct = fx.status().complete && previousOpenValuePln > 0n ? Number(currentOpenValuePln - previousOpenValuePln) / Number(previousOpenValuePln) * 100 : null;
    return { refreshedCount, dailyChangePct, items, updatedAt: new Date().toISOString() };
  }

  async portfolioSummary(): Promise<PortfolioSummaryDto> {
    const positions = await this.prisma.position.findMany({
      where: {account:{type:'INVESTMENT',deletedAt:null}},
      include: { account: true, instrument: { include: { quotes: { orderBy: { date: 'desc' }, take: 2 } } } },
      orderBy: [{ status: 'asc' }, { openedAt: 'desc' }]
    });
    const positionCosts = await this.openPositionCostBasis(positions.map((position) => ({
      accountId: String(position.accountId),
      instrumentId: String(position.instrumentId)
    })));
    const positionLots = await this.openPositionLots(positions.map((position) => ({
      accountId: String(position.accountId),
      instrumentId: String(position.instrumentId)
    })));
    const dtos = positions.map((position) => positionRowToDto({
      ...(position as AnyRow),
      openCostMinor: positionCosts.get(positionKey(String(position.accountId), String(position.instrumentId))),
      lots: positionLots.get(positionKey(String(position.accountId), String(position.instrumentId))) ?? []
    }));
    const recentTrades = await this.prisma.trade.findMany({ include: { instrument: true }, orderBy: { executedAt: 'desc' }, take: 25 });
    const xtbAccounts = await this.xtbAccountSummaries(dtos);
    const fx = await this.fx.current([...dtos.map(p=>p.value.currency),...xtbAccounts.map(a=>a.cashBalance.currency)]);
    for (const account of xtbAccounts) { fx.include(account.fx); fx.convert(BigInt(account.totalValue.amountMinor),account.totalValue.currency); }
    const valued = dtos.map(p=>({...p,value:money(fx.convert(BigInt(p.value.amountMinor),p.value.currency)),pnl:money(fx.convert(BigInt(p.pnl.amountMinor),p.pnl.currency))}));
    const totalValue = sumBigInt(valued.filter(p=>p.status==='OPEN').map(p=>BigInt(p.value.amountMinor)));
    const totalPnl = sumBigInt(valued.filter(p=>p.status==='OPEN').map(p=>BigInt(p.pnl.amountMinor)));
    const instrumentTypes = new Map<string, InstrumentDto['type']>();
    for (const position of positions) instrumentTypes.set(position.instrumentId, position.instrument.type as InstrumentDto['type']);
    const currencyById = new Map(dtos.map(p=>[p.id,p.value.currency]));
    const allocationByCurrency = buildAllocation(valued, (p) => currencyById.get(p.id) ?? 'PLN')
      .map((item) => ({ currency: item.key, valueMinor: item.valueMinor, sharePct: item.sharePct }));
    const allocationByAssetType = buildAllocation(valued, (p) => instrumentTypes.get(p.instrumentId) ?? 'OTHER')
      .map((item) => ({ type: item.key as InstrumentTypeDto, valueMinor: item.valueMinor, sharePct: item.sharePct }));
    return {
      totalValue: money(totalValue),
      totalPnl: money(totalPnl),
      positions: dtos,
      recentTrades: recentTrades.map((row) => tradeRowToDto(row as AnyRow)),
      xtbAccounts,
      fx:fx.status(),
      fxRatesPln: Array.from(fx.rates.entries()).map(([currency, rate]) => ({ currency, rate, date:fx.currentDates.get(currency) })),
      allocationByCurrency,
      allocationByAssetType
    };
  }

  private async reconcilePositionsFromTrades(): Promise<void> {
    const pairs = await this.prisma.trade.findMany({
      select: { accountId: true, instrumentId: true },
      distinct: ['accountId', 'instrumentId']
    });
    for (const pair of pairs) {
      await this.recalculatePosition(pair.accountId, pair.instrumentId);
    }
  }

  private async openPositionCostBasis(pairs: Array<{ accountId: string; instrumentId: string }>): Promise<Map<string, bigint>> {
    const uniquePairs = Array.from(new Map(pairs.map((pair) => [positionKey(pair.accountId, pair.instrumentId), pair])).values());
    const output = new Map<string, bigint>();
    if (uniquePairs.length === 0) return output;
    const instruments = await this.prisma.instrument.findMany({ where: { id: { in: uniquePairs.map((pair) => pair.instrumentId) } } });
    const instrumentById = new Map(instruments.map((instrument) => [String(instrument.id), instrument]));
    const validPositionKeys = new Set(uniquePairs.map((pair) => positionKey(pair.accountId, pair.instrumentId)));
    const tickerKeys = new Map<string, string>();
    for (const pair of uniquePairs) {
      const ticker = instrumentById.get(pair.instrumentId)?.ticker;
      if (ticker) tickerKeys.set(positionTickerKey(pair.accountId, ticker), positionKey(pair.accountId, pair.instrumentId));
    }
    const trades = await this.prisma.trade.findMany({
      where: { OR: uniquePairs.map((pair) => ({ accountId: pair.accountId, instrumentId: pair.instrumentId })) },
      orderBy: { executedAt: 'asc' }
    });
    const closedLots = await this.prisma.xtbClosedPosition.findMany({
      where: {
        OR: uniquePairs.flatMap((pair) => {
          const ticker = instrumentById.get(pair.instrumentId)?.ticker;
          return [
            { accountId: pair.accountId, instrumentId: pair.instrumentId },
            ...(ticker ? [{ accountId: pair.accountId, ticker }] : [])
          ];
        })
      }
    });
    const grouped = new Map<string, PositionTradeSnapshotInput[]>();
    for (const trade of trades) {
      const key = positionKey(String(trade.accountId), String(trade.instrumentId));
      const bucket = grouped.get(key) ?? [];
      bucket.push(trade as PositionTradeSnapshotInput);
      grouped.set(key, bucket);
    }
    const closedGrouped = new Map<string, XtbClosedLotSnapshotInput[]>();
    for (const closedLot of closedLots) {
      const directKey = closedLot.instrumentId ? positionKey(String(closedLot.accountId), String(closedLot.instrumentId)) : null;
      const key = directKey && validPositionKeys.has(directKey)
        ? directKey
        : tickerKeys.get(positionTickerKey(String(closedLot.accountId), String(closedLot.ticker))) ?? positionKey(String(closedLot.accountId), '');
      const bucket = closedGrouped.get(key) ?? [];
      bucket.push(closedLot as XtbClosedLotSnapshotInput);
      closedGrouped.set(key, bucket);
    }
    for (const [key, rows] of grouped.entries()) {
      const closedRows = closedGrouped.get(key) ?? [];
      output.set(key, (closedRows.length > 0 ? calculatePositionSnapshotFromXtbClosedLots(rows, closedRows) : calculatePositionSnapshotFromTrades(rows)).costMinor);
    }
    return output;
  }

  private async openPositionLots(pairs: Array<{ accountId: string; instrumentId: string }>): Promise<Map<string, PortfolioPositionDto['lots']>> {
    const uniquePairs = Array.from(new Map(pairs.map((pair) => [positionKey(pair.accountId, pair.instrumentId), pair])).values());
    const output = new Map<string, NonNullable<PortfolioPositionDto['lots']>>();
    if (uniquePairs.length === 0) return output;
    const trades = await this.prisma.trade.findMany({
      where: {
        OR: uniquePairs.map((pair) => ({ accountId: pair.accountId, instrumentId: pair.instrumentId }))
      },
      orderBy: { executedAt: 'asc' }
    });
    const instruments = await this.prisma.instrument.findMany({ where: { id: { in: uniquePairs.map(p => p.instrumentId) } } });
    const tickerById = new Map(instruments.map(row => [row.id, row.ticker]));
    const closed = await this.prisma.xtbClosedPosition.findMany({ where: { accountId: { in: [...new Set(uniquePairs.map(p => p.accountId))] } } });
    const remainingTrades = uniquePairs.flatMap(pair => calculateRemainingOpenLots(
      trades.filter(trade => trade.accountId === pair.accountId && trade.instrumentId === pair.instrumentId),
      closed.filter(row => row.accountId === pair.accountId && (row.instrumentId === pair.instrumentId || cleanTicker(row.ticker) === cleanTicker(tickerById.get(pair.instrumentId) ?? '')))
    ));
    for (const trade of remainingTrades) {
      const key = positionKey(String(trade.accountId), String(trade.instrumentId));
      const quantityScaled = decimalToScaled(String(trade.quantity));
      const priceMinor = BigInt(trade.priceMinor as bigint);
      const commissionMinor = BigInt(trade.commissionMinor as bigint);
      const taxMinor = BigInt(trade.taxMinor as bigint);
      const valueMinor = quantityScaled * priceMinor / POSITION_QUANTITY_SCALE + commissionMinor + taxMinor;
      const bucket = output.get(key) ?? [];
      bucket.push({
        id: String(trade.id),
        executedAt: (trade.executedAt as Date).toISOString(),
        side: trade.side as TradeDto['side'],
        quantity: String(trade.quantity),
        originalQuantity: String(trade.originalQuantity ?? trade.quantity),
        price: money(priceMinor, String(trade.currency)),
        commission: money(commissionMinor, String(trade.currency)),
        tax: money(taxMinor, String(trade.currency)),
        value: money(valueMinor, String(trade.currency))
      });
      output.set(key, bucket);
    }
    return output;
  }

  async createBrokerCashOperation(input: { accountId: string; amountMinor: string; currency: string; time: string; comment?: string | null }): Promise<XtbCashOperationDto> {
    const account = await this.prisma.account.findUnique({ where: { id: input.accountId } });
    if (!account || account.deletedAt || account.type !== 'INVESTMENT') throw new Error('Nie znaleziono konta brokerskiego');
    const time = new Date(input.time);
    const amountMinor = BigInt(input.amountMinor);
    const externalId = `MANUAL:CASH:${randomUUID()}`;
    const sourceRowHash = createHash('sha1').update(externalId).digest('hex');
    const row = await this.prisma.xtbCashOperation.create({
      data: {
        id: randomUUID(),
        accountId: input.accountId,
        instrumentId: null,
        type: amountMinor >= 0n ? 'DEPOSIT' as never : 'WITHDRAWAL' as never,
        rawType: amountMinor >= 0n ? 'Ręczna wpłata' : 'Ręczna wypłata',
        ticker: null,
        instrumentName: null,
        time,
        amountMinor,
        currency: input.currency || account.currency,
        externalId,
        comment: input.comment?.trim() || null,
        product: 'MANUAL',
        sourceFile: 'MANUAL',
        sourceRowHash,
        createdAt: new Date()
      }
    });
    return xtbCashOperationRowToDto(row as AnyRow);
  }

  /** Raport z pliku: odczyt w packages/core, zapis tutaj. */
  async importXtb(input: ImportFileInputDto): Promise<XtbImportResultDto> {
    if (!input.accountId) throw new Error('Wybierz konto brokerskie do importu');
    const { cash: cashTable, closed: closedTable } = xtbTables(parseRawWorkbook(input));
    if (!cashTable && !closedTable) {
      throw new Error('Nie rozpoznano pliku XTB. Oczekiwane arkusze: Closed Positions oraz Cash Operations.');
    }
    const cash = cashTable ? parseXtbCash(cashTable) : { records: [], errors: [] };
    const closed = closedTable ? parseXtbClosed(closedTable) : { records: [], errors: [] };
    const cashRange = xtbReportRange(input.fileName, cash.records.map((record) => record.time));
    const closedRange = xtbReportRange(input.fileName, closed.records.map((record) => record.closeTime));
    return this.importXtbRecords(input.accountId, {
      source: input.fileName,
      currency: xtbFileCurrency(input.fileName),
      cash: cash.records,
      closed: closed.records,
      ranges: { cash: cashRange ? [cashRange] : [], closed: closedRange ? [closedRange] : [] },
      errors: [...cash.errors, ...closed.errors]
    });
  }

  /** Zapis odczytanych rekordów XTB w jednej transakcji: albo wszystko, albo nic. */
  async importXtbRecords(accountId: string, report: XtbRecordSet): Promise<XtbImportResultDto> {
    return this.prisma.$transaction(async (transaction) => {
      const service = new FinanceService(transaction as PrismaClient, true);
      return service.storeXtbRecords(accountId, report);
    }, { maxWait: 10000, timeout: 120000 });
  }

  private async storeXtbRecords(accountId: string, report: XtbRecordSet): Promise<XtbImportResultDto> {
    const stats: XtbImportStats = {
      importedCashOperations: 0,
      importedClosedPositions: 0,
      importedTrades: 0,
      importedDividends: 0,
      aliasesCreated: 0,
      warnings: [],
      errors: [...report.errors]
    };

    const account = await this.prisma.account.findUnique({ where: { id: accountId } });
    if (!account || account.deletedAt) throw new Error('Nie znaleziono konta brokerskiego do importu');
    const currency = account.currency || report.currency || PLN;

    const affectedCashInstrumentIds = await this.importXtbCashOperations(accountId, report, currency, stats);
    await this.importXtbClosedPositions(accountId, report, currency, stats);
    if (stats.errors.length > 0) {
      throw new Error(`Nie zapisano importu. Poprzednie dane pozostają bez zmian. ${stats.errors.slice(0, 5).join(' ')}`);
    }
    await this.cleanupXtbClosedSyntheticTrades(accountId);

    const distinctInstrumentIds = await this.prisma.trade.findMany({ where: { accountId }, select: { instrumentId: true }, distinct: ['instrumentId'] });
    const instrumentIdsToRecalculate = new Set([
      ...distinctInstrumentIds.map((item) => item.instrumentId),
      ...affectedCashInstrumentIds
    ]);
    for (const instrumentId of instrumentIdsToRecalculate) {
      const remainingTrades = await this.prisma.trade.count({ where: { accountId, instrumentId } });
      if (remainingTrades > 0) await this.recalculatePosition(accountId, instrumentId);
      else await this.prisma.position.deleteMany({ where: { accountId, instrumentId } });
    }

    await this.recordPortfolioImport(accountId, {
      fileName: report.source,
      importedCount: stats.importedCashOperations + stats.importedClosedPositions + stats.importedTrades + stats.importedDividends,
      skippedCount: stats.errors.length
    });

    return {
      importedCashOperations: stats.importedCashOperations,
      importedClosedPositions: stats.importedClosedPositions,
      importedTrades: stats.importedTrades,
      importedDividends: stats.importedDividends,
      aliasesCreated: stats.aliasesCreated,
      warnings: stats.warnings,
      errors: stats.errors
    };
  }

  private async cleanupXtbClosedSyntheticTrades(accountId?: string): Promise<void> {
    const where = { ...(accountId ? { accountId } : {}), externalId: { startsWith: 'XTB:CLOSED:' } };
    const syntheticTrades = await this.prisma.trade.findMany({
      where,
      select: { accountId: true, instrumentId: true }
    });
    if (syntheticTrades.length === 0) return;
    const pairs = Array.from(new Set(syntheticTrades.map((trade) => `${trade.accountId}|${trade.instrumentId}`)))
      .map((key) => {
        const [pairAccountId, instrumentId] = key.split('|');
        return { accountId: pairAccountId!, instrumentId: instrumentId! };
      });
    await this.prisma.trade.deleteMany({ where });
    for (const pair of pairs) {
      const remainingTrades = await this.prisma.trade.count({ where: pair });
      if (remainingTrades > 0) {
        await this.recalculatePosition(pair.accountId, pair.instrumentId);
      } else {
        await this.prisma.position.deleteMany({ where: pair });
      }
    }
  }

  private async xtbAccountSummaries(allPositions: PortfolioPositionDto[]): Promise<XtbPortfolioAccountSummaryDto[]> {
    const accounts = await this.prisma.account.findMany({
      where: { type: 'INVESTMENT', deletedAt: null },
      orderBy: [{ institution: 'asc' }, { brokerAccountKind: 'asc' }, { name: 'asc' }]
    });
    if (accounts.length === 0) return [];
    const accountIds = accounts.map((account) => account.id);
    const [allCashRows, allManualTradeRows, closedRowsEntries] = await Promise.all([
      this.prisma.xtbCashOperation.findMany({ where: { accountId: { in: accountIds } }, orderBy: { time: 'desc' } }),
      this.prisma.trade.findMany({
        where: { accountId: { in: accountIds } },
        include: { instrument: true },
        orderBy: { executedAt: 'desc' }
      }),
      Promise.all(accounts.map(async (account) => [
        account.id,
        await this.prisma.xtbClosedPosition.findMany({ where: { accountId: account.id }, orderBy: { closeTime: 'desc' } })
      ] as const))
    ]);
    const positionsByAccount = new Map<string, PortfolioPositionDto[]>();
    for (const position of allPositions) {
      const rows = positionsByAccount.get(position.accountId) ?? [];
      rows.push(position);
      positionsByAccount.set(position.accountId, rows);
    }
    const cashByAccount = new Map<string, typeof allCashRows>();
    for (const operation of allCashRows) {
      const rows = cashByAccount.get(operation.accountId) ?? [];
      rows.push(operation);
      cashByAccount.set(operation.accountId, rows);
    }
    const manualTradesByAccount = new Map<string, typeof allManualTradeRows>();
    for (const trade of allManualTradeRows) {
      if (!shouldShowTradeAsCashOperation(trade as AnyRow)) continue;
      const rows = manualTradesByAccount.get(trade.accountId) ?? [];
      rows.push(trade);
      manualTradesByAccount.set(trade.accountId, rows);
    }
    const closedRowsByAccount = new Map(closedRowsEntries);
    const accountCurrency = new Map(accounts.map((account) => [account.id, account.currency]));
    const fundingFx = await this.fx.historical([
      ...allCashRows.filter(isExternalCashFlow).map(row=>({currency:row.currency,date:row.time})),
      // Operacje w innej walucie niż rachunek (np. ręczny zakup w USD na rachunku PLN) przeliczamy kursem z dnia operacji.
      ...allCashRows.filter(row=>row.currency!==accountCurrency.get(row.accountId)).flatMap(row=>[{currency:row.currency,date:row.time},{currency:accountCurrency.get(row.accountId),date:row.time}]),
      ...allManualTradeRows.filter(row=>row.currency!==accountCurrency.get(row.accountId)).flatMap(row=>[{currency:row.currency,date:row.executedAt},{currency:accountCurrency.get(row.accountId),date:row.executedAt}]),
      ...closedRowsEntries.flatMap(([,rows])=>rows.flatMap(row=>[{currency:row.currency,date:row.openTime},{currency:row.currency,date:row.closeTime}]))
    ]);
    const valueFx = await this.fx.current([...accounts.map((account) => account.currency), ...allPositions.map((p) => p.value.currency)]);
    const output: XtbPortfolioAccountSummaryDto[] = [];
    for (const account of accounts) {
      const inAccount = (amount: bigint, currency: string, date?: Date | string) => currency === account.currency ? amount
        : date === undefined ? valueFx.convert(amount, currency, undefined, account.currency) : fundingFx.convert(amount, currency, date, account.currency);
      const positions = positionsByAccount.get(account.id) ?? [];
      const allCash = cashByAccount.get(account.id) ?? [];
      const cashOperations = allCash.slice(0, 500);
      const manualTrades = manualTradesByAccount.get(account.id) ?? [];
      const cashExternalIds = new Set(allCash.map((operation) => operation.externalId));
      const missingManualCashOperations = manualTrades
        .filter((trade) => !cashExternalIds.has(tradeCashOperationExternalId(trade as AnyRow)))
        .map((trade) => manualTradeCashOperationDto(trade as AnyRow));
      const closedRows = closedRowsByAccount.get(account.id) ?? [];
      const closedCount = closedRows.length;
      const cashBalance = allCash.reduce((sum, op) => sum + inAccount(BigInt(op.amountMinor), op.currency, op.time), 0n)
        + missingManualCashOperations.reduce((sum, op) => sum + inAccount(BigInt(op.amount.amountMinor), op.amount.currency, op.time), 0n);
      const portfolioValue = sumBigInt(positions.filter((p) => p.status === 'OPEN').map((p) => inAccount(BigInt(p.value.amountMinor), p.value.currency)));
      const totalPnl = sumBigInt(positions.map((p) => inAccount(BigInt(p.pnl.amountMinor), p.pnl.currency)));
      const externalNetDeposits = allCash.reduce((sum, operation) => {
        const amount = BigInt(operation.amountMinor);
        if (isExternalCashFlow(operation)) return sum + amount;
        return sum;
      }, 0n);
      const netDeposits = externalNetDeposits;
      const netDepositsPln = allCash.filter(isExternalCashFlow).reduce((sum,op)=>sum+fundingFx.convert(BigInt(op.amountMinor),op.currency,op.time),0n);
      const dividendGross = allCash.filter((op) => op.type === 'DIVIDEND' || op.type === 'FREE_FUNDS_INTEREST').reduce((sum, op) => sum + BigInt(op.amountMinor), 0n);
      const taxAndFees = allCash.filter((op) => op.type === 'WITHHOLDING_TAX' || op.type === 'FREE_FUNDS_INTEREST_TAX').reduce((sum, op) => sum + BigInt(op.amountMinor), 0n);
      const recentCashOperations = [
        ...cashOperations.map((row) => xtbCashOperationRowToDto(row as AnyRow)),
        ...missingManualCashOperations
      ].sort((a, b) => new Date(b.time).getTime() - new Date(a.time).getTime()).slice(0, 500);
      output.push({
        accountId: account.id,
        accountName: account.name,
        kind: account.brokerAccountKind as BrokerAccountKindDto | null,
        currency: account.currency,
        cashBalance: money(cashBalance, account.currency),
        portfolioValue: money(portfolioValue, account.currency),
        totalValue: money(cashBalance + portfolioValue, account.currency),
        totalPnl: money(totalPnl, account.currency),
        netDeposits: money(netDeposits, account.currency),
        netDepositsPln: money(netDepositsPln),
        dividendNet: money(dividendGross + taxAndFees, account.currency),
        taxAndFees: money(taxAndFees, account.currency),
        openPositionsCount: positions.filter((p) => p.status === 'OPEN').length,
        closedPositionsCount: closedCount,
        cashOperationsCount: allCash.length + missingManualCashOperations.length,
        positions,
        recentCashOperations,
        closedPositions: closedRows.map((row) => {
          const dto=xtbClosedPositionRowToDto(row as AnyRow);
          return {...dto,pln:{
            purchaseValue:money(fundingFx.convert(BigInt(dto.purchaseValue.amountMinor),dto.purchaseValue.currency,dto.openTime)),
            saleValue:money(fundingFx.convert(BigInt(dto.saleValue.amountMinor),dto.saleValue.currency,dto.closeTime)),
            profitLoss:money(fundingFx.convert(BigInt(dto.profitLoss.amountMinor),dto.profitLoss.currency,dto.closeTime))
          }};
        }),
        fx: (fundingFx.include(valueFx.status()), fundingFx.status())
      });
    }
    return output;
  }

  private async importXtbCashOperations(accountId: string, report: XtbRecordSet, currency: string, stats: XtbImportStats): Promise<string[]> {
    const errorCountBefore = stats.errors.length;
    const occurrenceByFingerprint = new Map<string, number>();
    const currentCashExternalIds: string[] = [];
    const currentTradeExternalIds: string[] = [];
    const currentDividendExternalIds: string[] = [];
    const movedInstrumentIds = new Set<string>();
    const tradeMoments: Array<{ ticker: string; time: Date; externalId: string }> = [];
    const commissionRows: Array<{ ticker: string; time: Date; amountMinor: bigint }> = [];
    for (const record of report.cash) {
      try {
        const { type, rawType, ticker, instrumentName, comment, product } = record;
        const time = new Date(record.time);
        const amountMinor = BigInt(record.amountMinor);
        const fingerprint = xtbCashOperationFingerprint({ rawType, ticker, instrumentName, time, amountMinor, currency, comment, product });
        const occurrence = (occurrenceByFingerprint.get(fingerprint) ?? 0) + 1;
        occurrenceByFingerprint.set(fingerprint, occurrence);
        const externalId = xtbCashOperationStableExternalId(fingerprint, occurrence);
        const instrument = ticker ? await this.upsertXtbInstrument(ticker, instrumentName || ticker, currency, stats) : null;
        const sourceRowHash = createHash('sha1').update(externalId).digest('hex');
        const existing = await this.prisma.xtbCashOperation.findFirst({ where: { accountId, externalId } });
        if (!existing) {
          await this.prisma.xtbCashOperation.create({
            data: {
              id: randomUUID(),
              accountId,
              instrumentId: instrument?.id ?? null,
              type: type as never,
              rawType,
              ticker: ticker || null,
              instrumentName: instrumentName || null,
              time,
              amountMinor,
              currency,
              externalId,
              comment: comment || null,
              product: product || null,
              sourceFile: report.source,
              sourceRowHash,
              createdAt: new Date()
            }
          });
          stats.importedCashOperations++;
        } else {
          await this.prisma.xtbCashOperation.update({
            where: { id: existing.id },
            data: {
              instrumentId: instrument?.id ?? null,
              type: type as never,
              rawType,
              ticker: ticker || null,
              instrumentName: instrumentName || null,
              time,
              amountMinor,
              currency,
              comment: comment || null,
              product: product || null,
              sourceFile: report.source,
              sourceRowHash
            }
          });
        }

        currentCashExternalIds.push(externalId);
        if (ticker && isXtbCommission(rawType)) commissionRows.push({ ticker, time, amountMinor: amountMinor < 0n ? -amountMinor : amountMinor });

        if (instrument && (type === 'STOCK_PURCHASE' || type === 'STOCK_SELL')) {
          const parsed = parseTradeFromXtbCashComment(comment, amountMinor);
          if (!parsed) {
            stats.warnings.push(`Cash Operations wiersz ${record.row}: nie odczytano ilości/ceny z komentarza: ${comment || '(brak)'}`);
            continue;
          }
          const side = type === 'STOCK_SELL' ? 'SELL' : 'BUY';
          const tradeExternalId = `XTB:CASH:${externalId}`;
          currentTradeExternalIds.push(tradeExternalId);
          tradeMoments.push({ ticker, time, externalId: tradeExternalId });
          const existingTrade = await this.prisma.trade.findFirst({ where: { accountId, externalId: tradeExternalId } });
          if (existingTrade) {
            if (existingTrade.instrumentId !== instrument.id) movedInstrumentIds.add(existingTrade.instrumentId);
            await this.prisma.trade.update({ where: { id: existingTrade.id }, data: { quantity: parsed.quantity, priceMinor: parsed.priceMinor, executedAt: time, side, currency, instrumentId: instrument.id } });
          } else await this.prisma.trade.create({ data: {
            id: randomUUID(), accountId, instrumentId: instrument.id, currency, side,
            quantity: parsed.quantity, priceMinor: parsed.priceMinor,
            commissionMinor: 0n, taxMinor: 0n, executedAt: time, externalId: tradeExternalId
          } });
          if (!existingTrade) stats.importedTrades++;
        }

        if (instrument && type === 'DIVIDEND') {
          const externalDividendId = `XTB:DIV:${accountId}:${externalId}`;
          currentDividendExternalIds.push(externalDividendId);
          const dividendExists = await this.prisma.dividendEvent.findFirst({ where: { externalId: externalDividendId } });
          if (!dividendExists) {
            await this.prisma.dividendEvent.create({
              data: { id: randomUUID(), instrumentId: instrument.id, amountMinor, taxMinor: 0n, currency, paidAt: time, externalId: externalDividendId }
            });
            stats.importedDividends++;
          }
        }
      } catch (e) {
        stats.errors.push(`Cash Operations wiersz ${record.row}: ${e instanceof Error ? e.message : 'błąd importu'}`);
      }
    }

    if (stats.errors.length > errorCountBefore || currentCashExternalIds.length === 0) {
      if (stats.errors.length > errorCountBefore) {
        stats.warnings.push('Nie zsynchronizowano wcześniejszych operacji gotówkowych, ponieważ część wierszy nowego raportu zawiera błędy.');
      }
      return [];
    }

    // Prowizja raportowana osobnym wierszem (ten sam instrument, ta sama minuta) trafia do transakcji jako koszt PIT-38.
    // Bez takich wierszy prowizja jest już zawarta w kwocie operacji, więc zostaje 0 (nie liczymy jej podwójnie).
    const commissionByTrade = assignXtbCommissions(tradeMoments, commissionRows);
    for (const moment of tradeMoments) {
      await this.prisma.trade.updateMany({ where: { accountId, externalId: moment.externalId }, data: { commissionMinor: commissionByTrade.get(moment.externalId) ?? 0n } });
    }
    const staleInstrumentIds: string[] = [];
    for (const range of report.ranges.cash) {
      staleInstrumentIds.push(...await this.cleanupReplacedXtbCashReport({ accountId, range, currentCashExternalIds, currentTradeExternalIds, currentDividendExternalIds }));
    }
    return Array.from(new Set([...staleInstrumentIds, ...movedInstrumentIds]));
  }

  private async cleanupReplacedXtbCashReport(input: {
    accountId: string;
    range: XtbRange;
    currentCashExternalIds: string[];
    currentTradeExternalIds: string[];
    currentDividendExternalIds: string[];
  }): Promise<string[]> {
    const inRange = { gte: new Date(input.range.from), lt: new Date(input.range.toExclusive) };
    const currentCashIds = new Set(input.currentCashExternalIds);
    const currentTradeIds = new Set(input.currentTradeExternalIds);
    const currentDividendIds = new Set(input.currentDividendExternalIds);
    const cashCandidates = await this.prisma.xtbCashOperation.findMany({
      where: { accountId: input.accountId, time: inRange, sourceFile: { notIn: ['MANUAL', 'BROKER'] } },
      select: { id: true, externalId: true }
    });
    const staleCashRows = cashCandidates.filter((row) => !currentCashIds.has(row.externalId));
    const tradeCandidates = await this.prisma.trade.findMany({
      where: { accountId: input.accountId, executedAt: inRange, externalId: { startsWith: 'XTB:CASH:' } },
      select: { id: true, externalId: true, instrumentId: true }
    });
    const staleTradeRows = tradeCandidates.filter((row) => row.externalId !== null && !currentTradeIds.has(row.externalId));
    const staleDividendExternalIds = staleCashRows
      .flatMap((row) => [`XTB:DIV:${row.externalId}`, `XTB:DIV:${input.accountId}:${row.externalId}`])
      .filter((externalId) => !currentDividendIds.has(externalId));
    const operations = [
      ...chunks(staleCashRows.map((row) => row.id), 300).map((ids) => this.prisma.xtbCashOperation.deleteMany({ where: { id: { in: ids } } })),
      ...chunks(staleTradeRows.map((row) => row.id), 300).map((ids) => this.prisma.trade.deleteMany({ where: { id: { in: ids } } })),
      ...chunks(staleDividendExternalIds, 300).map((externalIds) => this.prisma.dividendEvent.deleteMany({ where: { externalId: { in: externalIds } } }))
    ];
    if (operations.length > 0) await this.runBatch(operations);
    return Array.from(new Set(staleTradeRows.map((row) => row.instrumentId)));
  }

  private async createManualTradeCashOperation(input: {
    accountId: string;
    instrumentId: string;
    ticker: string;
    instrumentName: string;
    side: TradeDto['side'];
    quantity: string;
    priceMinor: bigint;
    commissionMinor: bigint;
    taxMinor: bigint;
    currency: string;
    executedAt: Date;
    tradeId: string;
    externalPrefix?: 'MANUAL' | 'BROKER';
  }): Promise<void> {
    const scale = 1000000n;
    const quantityScaled = BigInt(Math.round(Number(input.quantity) * Number(scale)));
    const grossMinor = quantityScaled * input.priceMinor / scale;
    const amountMinor = input.side === 'BUY'
      ? -(grossMinor + input.commissionMinor + input.taxMinor)
      : grossMinor - input.commissionMinor - input.taxMinor;
    const rawType = input.side === 'BUY' ? 'Ręczny zakup' : 'Ręczna sprzedaż';
    const externalId = `${input.externalPrefix ?? 'MANUAL'}:TRADE:${input.tradeId}`;
    const sourceRowHash = createHash('sha1').update(externalId).digest('hex');
    await this.prisma.xtbCashOperation.upsert({
      where: { accountId_externalId: { accountId: input.accountId, externalId } },
      create: {
        id: randomUUID(),
        accountId: input.accountId,
        instrumentId: input.instrumentId,
        type: (input.side === 'BUY' ? 'STOCK_PURCHASE' : 'STOCK_SELL') as never,
        rawType,
        ticker: input.ticker,
        instrumentName: input.instrumentName,
        time: input.executedAt,
        amountMinor,
        currency: input.currency,
        externalId,
        comment: `${rawType}: ${input.quantity} x ${input.ticker}`,
        product: 'MANUAL',
        sourceFile: 'MANUAL',
        sourceRowHash,
        createdAt: new Date()
      },
      update: {
        instrumentId: input.instrumentId,
        rawType,
        ticker: input.ticker,
        instrumentName: input.instrumentName,
        time: input.executedAt,
        amountMinor,
        currency: input.currency,
        comment: `${rawType}: ${input.quantity} x ${input.ticker}`,
        product: 'MANUAL',
        sourceRowHash
      }
    });
  }

  private async createManualTradeFundingOperation(input: {
    accountId: string;
    ticker: string;
    quantity: string;
    priceMinor: bigint;
    commissionMinor: bigint;
    taxMinor: bigint;
    currency: string;
    executedAt: Date;
    tradeId: string;
    amountMinor?: bigint;
    externalPrefix?: 'MANUAL' | 'BROKER';
  }): Promise<void> {
    const scale = 1000000n;
    const quantityScaled = BigInt(Math.round(Number(input.quantity) * Number(scale)));
    const amountMinor = input.amountMinor ?? (quantityScaled * input.priceMinor / scale + input.commissionMinor + input.taxMinor);
    const externalId = `${input.externalPrefix ?? 'MANUAL'}:FUND:${input.tradeId}`;
    const sourceRowHash = createHash('sha1').update(externalId).digest('hex');
    await this.prisma.xtbCashOperation.upsert({
      where: { accountId_externalId: { accountId: input.accountId, externalId } },
      create: {
        id: randomUUID(),
        accountId: input.accountId,
        instrumentId: null,
        type: 'DEPOSIT' as never,
        rawType: 'Zasilenie pod zakup',
        ticker: null,
        instrumentName: null,
        time: input.executedAt,
        amountMinor,
        currency: input.currency,
        externalId,
        comment: `Zasilenie pod zakup: ${input.quantity} x ${input.ticker}`,
        product: 'MANUAL',
        sourceFile: 'MANUAL',
        sourceRowHash,
        createdAt: new Date()
      },
      update: {
        time: input.executedAt,
        amountMinor,
        currency: input.currency,
        comment: `Zasilenie pod zakup: ${input.quantity} x ${input.ticker}`,
        sourceRowHash
      }
    });
  }

  private async importXtbClosedPositions(accountId: string, report: XtbRecordSet, currency: string, stats: XtbImportStats): Promise<void> {
    const errorCountBefore = stats.errors.length;
    const occurrences = new Map<string, number>();
    const currentHashes = new Set<string>();
    for (const record of report.closed) {
      try {
        const { ticker: rawTicker, instrumentName, volume, side } = record;
        const volumeScaled = decimalToScaledQuantity(volume);
        if (volumeScaled <= 0n) throw new Error('Nieprawidłowa ilość zamkniętej pozycji.');
        const positionId = record.positionId ?? createHash('sha1').update(xtbClosedIdentity(record)).digest('hex').slice(0, 16);
        const instrument = await this.upsertXtbInstrument(rawTicker, instrumentName, currency, stats);
        const openTime = new Date(record.openTime);
        const closeTime = new Date(record.closeTime);
        const purchaseValueMinor = minorOrNull(record.purchaseValueMinor) ?? multiplyDecimalByMinor(volume, xtbMinor(record.openPrice ?? '0'));
        const saleValueMinor = minorOrNull(record.saleValueMinor) ?? multiplyDecimalByMinor(volume, xtbMinor(record.closePrice ?? '0'));
        // Ceny liczymy z kwot rozliczenia: w raporcie są w walucie instrumentu, a konto bywa w innej.
        const openPriceMinor = (purchaseValueMinor * POSITION_QUANTITY_SCALE + volumeScaled / 2n) / volumeScaled;
        const closePriceMinor = (saleValueMinor * POSITION_QUANTITY_SCALE + volumeScaled / 2n) / volumeScaled;
        const profitLossMinor = BigInt(record.profitLossMinor ?? 0);
        const commissionMinor = BigInt(record.commissionMinor ?? 0);
        // Jeden identyfikator pozycji może wystąpić przy wielu częściowych sprzedażach.
        const fingerprint = createHash('sha1').update(stableStringify({
          ticker: rawTicker, side, volume, openTime: openTime.toISOString(), closeTime: closeTime.toISOString(),
          purchaseValueMinor: purchaseValueMinor.toString(), saleValueMinor: saleValueMinor.toString(),
          profitLossMinor: profitLossMinor.toString(), commissionMinor: commissionMinor.toString(), currency
        })).digest('hex');
        const occurrence = (occurrences.get(fingerprint) ?? 0) + 1;
        occurrences.set(fingerprint, occurrence);
        const sourceRowHash = createHash('sha1').update(`xtb:closed:v2:${fingerprint}:${occurrence}`).digest('hex');
        currentHashes.add(sourceRowHash);
        const existing = await this.prisma.xtbClosedPosition.findFirst({ where: { accountId, sourceRowHash } });
        const data = {
          instrumentId: instrument.id,
          positionId,
          ticker: rawTicker,
          instrumentName,
          category: record.category || null,
          rawType: record.rawType || null,
          side: side as never,
          volume,
          openPriceMinor,
          openTime,
          closePriceMinor,
          closeTime,
          purchaseValueMinor,
          saleValueMinor,
          profitLossMinor,
          grossProfitMinor: BigInt(record.grossProfitMinor ?? 0),
          commissionMinor,
          stopLossMinor: minorOrNull(record.stopLossMinor),
          takeProfitMinor: minorOrNull(record.takeProfitMinor),
          marginMinor: minorOrNull(record.marginMinor),
          swapMinor: minorOrNull(record.swapMinor),
          rolloverMinor: minorOrNull(record.rolloverMinor),
          openConversionRate: record.openConversionRate || null,
          closeConversionRate: record.closeConversionRate || null,
          closeOrigin: record.closeOrigin || null,
          currency,
          comment: record.comment || null,
          product: record.product || null,
          sourceFile: report.source,
          sourceRowHash
        };
        if (!existing) {
          await this.prisma.xtbClosedPosition.create({
            data: {
              id: randomUUID(),
              accountId,
              ...data,
              createdAt: new Date()
            }
          });
          stats.importedClosedPositions++;
        } else {
          await this.prisma.xtbClosedPosition.update({
            where: { id: existing.id },
            data
          });
        }
      } catch (e) {
        stats.errors.push(`Closed Positions wiersz ${record.row}: ${e instanceof Error ? e.message : 'błąd importu'}`);
      }
    }
    if (currentHashes.size === 0 || stats.errors.length > errorCountBefore) return;
    for (const range of report.ranges.closed) {
      const candidates = await this.prisma.xtbClosedPosition.findMany({
        where: { accountId, closeTime: { gte: new Date(range.from), lt: new Date(range.toExclusive) } },
        select: { id: true, sourceRowHash: true }
      });
      for (const ids of chunks(candidates.filter(row => !currentHashes.has(row.sourceRowHash)).map(row => row.id), 300)) {
        await this.prisma.xtbClosedPosition.deleteMany({ where: { id: { in: ids } } });
      }
    }
  }

  private async upsertXtbInstrument(brokerTicker: string, name: string, currency: string, stats?: XtbImportStats) {
    const mapped = xtbInstrument(brokerTicker);
    const current = await this.prisma.instrument.findUnique({ where: { ticker_currency: { ticker: mapped.ticker, currency } } });
    // Istniejący instrument zachowuje typ, nazwę i symbol notowań poprawione przez użytkownika; uzupełniamy tylko braki.
    // Wyjątek: symbol zapisany starą mapą jako surowy ticker XTB (np. NOVOB.DK) — to nie poprawka użytkownika;
    // zamieniamy na symbol Yahoo (NOVOB.CO), a stare notowania (z innych prób symbolu) kasujemy, jak przy zmianie źródła.
    const staleMapping = !!current && isStaleXtbProviderSymbol(current, brokerTicker);
    const instrument = current
      ? (current.exchange && current.providerSymbol && !staleMapping ? current : await this.prisma.instrument.update({ where: { id: current.id }, data: staleMapping
        ? { exchange: mapped.exchange, providerSymbol: mapped.providerSymbol }
        : { exchange: current.exchange ?? mapped.exchange, providerSymbol: current.providerSymbol ?? mapped.providerSymbol } }))
      : await this.prisma.instrument.create({ data: {
        id: randomUUID(),
        ticker: mapped.ticker,
        name: name.trim() || mapped.ticker,
        type: inferInstrumentType(brokerTicker),
        currency,
        exchange: mapped.exchange,
        providerSymbol: mapped.providerSymbol
      } });
    if (staleMapping && normalizeQuoteProvider(instrument.quoteProvider) !== 'MANUAL') {
      await this.prisma.priceQuote.deleteMany({ where: { instrumentId: instrument.id } });
    }
    const existingAlias = await this.prisma.brokerInstrumentAlias.findFirst({ where: { broker: 'XTB', brokerTicker } });
    if (!existingAlias) {
      await this.prisma.brokerInstrumentAlias.create({
        data: {
          id: randomUUID(),
          broker: 'XTB',
          brokerTicker,
          brokerName: name || null,
          exchange: mapped.exchange,
          providerSymbol: mapped.providerSymbol,
          instrumentId: instrument.id,
          confidence: mapped.confidence,
          lastSeenAt: new Date(),
          createdAt: new Date(),
          updatedAt: new Date()
        }
      });
      if (stats) stats.aliasesCreated++;
    } else {
      await this.prisma.brokerInstrumentAlias.update({ where: { id: existingAlias.id }, data: { lastSeenAt: new Date(), brokerName: name || existingAlias.brokerName } });
    }
    return instrument;
  }
  async createBond(input: CreateBondInputDto): Promise<BondValuationDto> {
    const row = await this.prisma.bond.create({
      data: {
        id: randomUUID(),
        accountId: input.accountId ?? null,
        type: input.type,
        seriesCode: input.seriesCode.trim().toUpperCase(),
        purchaseDate: new Date(input.purchaseDate),
        maturityDate: new Date(input.maturityDate),
        nominalValueMinor: BigInt(input.nominalValueMinor),
        quantity: input.quantity,
        firstPeriodRateBps: input.firstPeriodRateBps,
        marginBps: input.marginBps ?? 0,
        indexation: input.indexation ?? (input.type === 'COI' || input.type === 'EDO' ? 'CPI' : input.type === 'ROR' || input.type === 'DOR' ? 'REFERENCE_RATE' : 'NONE'),
        interestHandling: input.interestHandling ?? (bondTerms(input.type).paysOut ? 'PAYOUT' : 'CAPITALIZED'),
        payoutFrequency: input.payoutFrequency ?? (input.type === 'ROR' || input.type === 'DOR' ? 'MONTHLY' : input.type === 'TOS' ? 'AT_MATURITY' : 'ANNUAL'),
        earlyRedemptionFeeMinor: input.earlyRedemptionFeeMinor === undefined ? 0n : BigInt(input.earlyRedemptionFeeMinor)
      }
    });
    await this.ensureBondInterestPeriods(row as AnyRow);
    const synced = await this.prisma.bond.findUnique({ where: { id: row.id }, include: { periods: { orderBy: { periodIndex: 'asc' } } } });
    return this.bondValuation((synced ?? row) as AnyRow);
  }

  async listBondValuations(options?: { readOnly?: boolean }): Promise<BondValuationDto[]> {
    const rows = await this.prisma.bond.findMany({ orderBy: [{ isRedeemed: 'asc' }, { maturityDate: 'asc' }], include: { periods: { orderBy: { periodIndex: 'asc' } } } });
    const missingRows = options?.readOnly ? [] : rows.filter((row) => !Array.isArray(row.periods) || row.periods.length === 0
      || needsBondRates(row as AnyRow, new Date()));
    if (missingRows.length > 0) {
      await Promise.all(missingRows.map((row) => this.ensureBondInterestPeriods(row as AnyRow, { keepStored: true })));
    }
    const syncedRows = missingRows.length > 0
      ? await this.prisma.bond.findMany({ orderBy: [{ isRedeemed: 'asc' }, { maturityDate: 'asc' }], include: { periods: { orderBy: { periodIndex: 'asc' } } } })
      : rows;
    const payouts = await readSavingsPayouts(this.prisma);
    const fx = await this.fx.current(); // Treasury bonds are denominated in PLN.
    return syncedRows.map((row) => {
      const payout = payouts.find(p => p.kind === 'BOND' && p.productId === row.id);
      const valuation = this.bondValuation(row as AnyRow);
      const result = { ...valuation, payout, ...(payout ? { currentValue: money(0n, valuation.currentValue.currency), realizedProfit: money(BigInt(payout.amountMinor) - BigInt(valuation.nominalValue.amountMinor) * BigInt(valuation.quantity), payout.currency) } : {}) };
      const converted = (value:MoneyDto | null | undefined) => money(fx.convert(BigInt(value?.amountMinor ?? '0'),value?.currency));
      return {...result,pln:{nominalValue:converted(result.nominalValue),accruedInterest:converted(result.accruedInterest),earlyRedemptionFee:converted(result.earlyRedemptionFee),currentValue:converted(result.currentValue),projectedRedemptionValue:converted(result.projectedRedemptionValue),realizedProfit:converted(result.realizedProfit)},fx:fx.status()};
    });
  }

  async refreshBondRates(): Promise<BondValuationDto[]> {
    // Bez obligacji nie ma czego odświeżać, a niedostępne dane.gov.pl dawałoby „Odświeżono częściowo” bez powodu.
    if ((await this.prisma.bond.findMany({ select: { id: true }, take: 1 })).length === 0) return this.listBondValuations();
    if ((await publishedBondRates()).size === 0) throw new Error('Nie udało się pobrać oprocentowania z dane.gov.pl. Zostały poprzednie wartości, spróbuj za kilka minut.');
    const rows = await this.prisma.bond.findMany({ orderBy: [{ isRedeemed: 'asc' }, { maturityDate: 'asc' }], include: { periods: { orderBy: { periodIndex: 'asc' } } } });
    await Promise.all(rows.map((row) => this.ensureBondInterestPeriods(row as AnyRow, { keepStored: true })));
    return this.listBondValuations();
  }

  async redeemBond(id: string, earlyRedemptionFeePerBondMinor = '0'): Promise<BondValuationDto> {
    const current = await this.prisma.bond.findUnique({ where: { id } });
    if (!current) throw new Error('Nie znaleziono obligacji');
    const feePerBond = BigInt(earlyRedemptionFeePerBondMinor || '0');
    const totalFee = feePerBond * BigInt(current.quantity);
    const row = await this.prisma.bond.update({
      where: { id },
      data: { isRedeemed: true, redeemedAt: new Date(), earlyRedemptionFeeMinor: totalFee < 0n ? 0n : totalFee }
    });
    const synced = await this.prisma.bond.findUnique({ where: { id }, include: { periods: { orderBy: { periodIndex: 'asc' } } } });
    return this.bondValuation((synced ?? row) as AnyRow);
  }

  async updateBond(input: UpdateBondInputDto): Promise<BondValuationDto> {
    const current = await this.prisma.bond.findUnique({ where: { id: input.id } });
    if (!current) throw new Error('Nie znaleziono obligacji');
    const nextSeriesCode = input.seriesCode?.trim().toUpperCase() || current.seriesCode;
    if (!nextSeriesCode) throw new Error('Podaj serię obligacji');
    // Zmiana konta czy liczby sztuk nie może zastąpić pobranych stawek szacunkiem, gdy nie ma internetu.
    const sameTerms = nextSeriesCode === current.seriesCode
      && (input.type ?? current.type) === current.type
      && (input.firstPeriodRateBps ?? current.firstPeriodRateBps) === current.firstPeriodRateBps
      && (!input.purchaseDate || new Date(input.purchaseDate).toDateString() === current.purchaseDate.toDateString());
    const row = await this.prisma.bond.update({
      where: { id: input.id },
      data: {
        accountId: input.accountId === undefined ? current.accountId : input.accountId,
        type: input.type ?? current.type,
        seriesCode: nextSeriesCode,
        purchaseDate: input.purchaseDate ? new Date(input.purchaseDate) : current.purchaseDate,
        maturityDate: input.maturityDate ? new Date(input.maturityDate) : current.maturityDate,
        nominalValueMinor: input.nominalValueMinor ? BigInt(input.nominalValueMinor) : current.nominalValueMinor,
        quantity: input.quantity ?? current.quantity,
        firstPeriodRateBps: input.firstPeriodRateBps ?? current.firstPeriodRateBps,
        marginBps: input.marginBps ?? current.marginBps,
        indexation: input.indexation ?? current.indexation,
        interestHandling: input.interestHandling ?? current.interestHandling,
        payoutFrequency: input.payoutFrequency ?? current.payoutFrequency,
        isRedeemed: input.isRedeemed ?? current.isRedeemed,
        earlyRedemptionFeeMinor: input.earlyRedemptionFeeMinor === undefined ? current.earlyRedemptionFeeMinor : BigInt(input.earlyRedemptionFeeMinor),
        updatedAt: new Date()
      }
    });
    const stored = await this.prisma.bondInterestPeriod.findMany({ where: { bondId: row.id }, orderBy: { periodIndex: 'asc' } });
    await this.ensureBondInterestPeriods({ ...row, periods: stored } as AnyRow, { keepStored: sameTerms });
    const synced = await this.prisma.bond.findUnique({ where: { id: row.id }, include: { periods: { orderBy: { periodIndex: 'asc' } } } });
    return this.bondValuation((synced ?? row) as AnyRow);
  }

  async deleteBond(id: string): Promise<{ deleted: true }> {
    await this.prisma.bond.delete({ where: { id } });
    return { deleted: true };
  }

  async resetAllData(confirmation: string): Promise<{ reset: true }> {
    if (confirmation !== 'Potwierdzam reset danych') throw new Error('Niepoprawna fraza potwierdzająca reset');
    await this.prisma.$transaction([
      this.prisma.taxIncomeEntry.deleteMany(),
      this.prisma.taxAnnualData.deleteMany(),
      this.prisma.fundingScenario.deleteMany(),
      this.prisma.taxAccountMetadata.deleteMany(),
      this.prisma.taxPerson.deleteMany(),
      this.prisma.taxHousehold.deleteMany(),
      this.prisma.bondInterestPeriod.deleteMany(),
      this.prisma.bond.deleteMany(),
      this.prisma.dividendEvent.deleteMany(),
      this.prisma.priceQuote.deleteMany(),
      this.prisma.xtbClosedPosition.deleteMany(),
      this.prisma.xtbCashOperation.deleteMany(),
      this.prisma.position.deleteMany(),
      this.prisma.trade.deleteMany(),
      this.prisma.brokerInstrumentAlias.deleteMany(),
      this.prisma.instrument.deleteMany(),
      this.prisma.transaction.deleteMany(),
      this.prisma.importBatch.deleteMany(),
      this.prisma.importProfile.deleteMany(),
      this.prisma.monthlyBudget.deleteMany(),
      this.prisma.financialGoal.deleteMany(),
      this.prisma.loanEvent.deleteMany(),
      this.prisma.loan.deleteMany(),
      this.prisma.liability.deleteMany(),
      this.prisma.customAsset.deleteMany(),
      this.prisma.benchmarkSnapshot.deleteMany(),
      this.prisma.netWorthSnapshot.deleteMany(),
      this.prisma.monthlySummary.deleteMany(),
      this.prisma.appSetting.deleteMany(),
      this.prisma.categorizationRule.deleteMany(),
      this.prisma.category.deleteMany(),
      this.prisma.account.deleteMany()
    ]);
    await this.ensureDefaultCategorizationDictionary();
    return { reset: true };
  }
  private async upsertInstrument(ticker: string, name: string | null | undefined, type: InstrumentDto['type'], currency: string, providerSymbol?: string | null, exchange?: string | null, quoteProvider?: InstrumentDto['quoteProvider']) {
    const normalizedTicker = String(ticker ?? '').trim().toUpperCase();
    if (!normalizedTicker) throw new Error('Nie można zapisać instrumentu bez tickera');
    const normalizedName = String(name ?? '').trim() || normalizedTicker;
    const normalizedProviderSymbol = providerSymbol?.trim().toUpperCase() || null;
    const normalizedExchange = exchange?.trim().toUpperCase() || null;
    const normalizedQuoteProvider = normalizeQuoteProvider(quoteProvider);
    const existing = await this.prisma.instrument.findUnique({ where: { ticker_currency: { ticker: normalizedTicker, currency } } });
    if (!existing) {
      return this.prisma.instrument.create({
        data: { id: randomUUID(), ticker: normalizedTicker, name: normalizedName, type, currency, providerSymbol: normalizedProviderSymbol, exchange: normalizedExchange, quoteProvider: normalizedQuoteProvider }
      });
    }
    const nextProviderSymbol = normalizedProviderSymbol ?? existing.providerSymbol;
    const nextExchange = normalizedExchange ?? existing.exchange;
    const nextQuoteProvider = quoteProvider === undefined ? normalizeQuoteProvider(existing.quoteProvider) : normalizedQuoteProvider;
    const quoteSourceChanged = nextProviderSymbol !== existing.providerSymbol || nextExchange !== existing.exchange || nextQuoteProvider !== normalizeQuoteProvider(existing.quoteProvider);
    const updated = await this.prisma.instrument.update({
      where: { id: existing.id },
      data: { name: normalizedName, type, providerSymbol: nextProviderSymbol, exchange: nextExchange, quoteProvider: nextQuoteProvider }
    });
    if (quoteSourceChanged) await this.prisma.priceQuote.deleteMany({ where: { instrumentId: existing.id } });
    return updated;
  }

  private async recalculatePosition(accountId: string, instrumentId: string): Promise<void> {
    const trades = await this.prisma.trade.findMany({ where: { accountId, instrumentId }, orderBy: { executedAt: 'asc' } });
    const instrument = await this.prisma.instrument.findUnique({ where: { id: instrumentId } });
    const closedLots = await this.prisma.xtbClosedPosition.findMany({
      where: {
        accountId,
        OR: [
          { instrumentId },
          ...(instrument?.ticker ? [{ ticker: instrument.ticker }] : [])
        ]
      }
    });
    const snapshot = closedLots.length > 0
      ? calculatePositionSnapshotFromXtbClosedLots(trades as PositionTradeSnapshotInput[], closedLots as XtbClosedLotSnapshotInput[])
      : calculatePositionSnapshotFromTrades(trades as PositionTradeSnapshotInput[]);
    const qty = Number(snapshot.quantityScaled) / Number(POSITION_QUANTITY_SCALE);
    const existing = await this.prisma.position.findFirst({ where: { accountId, instrumentId }, orderBy: [{ status: 'asc' }, { openedAt: 'desc' }] });
    const data = {
      quantity: String(Math.max(0, qty)),
      avgPriceMinor: snapshot.avgPriceMinor,
      status: snapshot.status,
      openedAt: snapshot.openedAt ?? snapshot.lastTradeAt ?? new Date(),
      closedAt: snapshot.status === 'OPEN' ? null : snapshot.lastTradeAt ?? new Date(),
      realizedPnlMinor: snapshot.status === 'OPEN' ? null : snapshot.realizedPnlMinor
    };
    if (existing) {
      await this.prisma.position.update({ where: { id: existing.id }, data });
    } else if (trades.length > 0) {
      await this.prisma.position.create({ data: { id: randomUUID(), accountId, instrumentId, ...data } });
    }
  }

  private async readBankDepositRows(): Promise<BankDepositRow[]> {
    const setting = await this.prisma.appSetting.findUnique({ where: { key: BANK_DEPOSITS_SETTING_KEY } });
    if (!setting?.value) return [];
    try {
      const parsed = JSON.parse(setting.value) as BankDepositRow[];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  private async writeBankDepositRows(rows: BankDepositRow[]): Promise<void> {
    await this.prisma.appSetting.upsert({
      where: { key: BANK_DEPOSITS_SETTING_KEY },
      create: { key: BANK_DEPOSITS_SETTING_KEY, value: JSON.stringify(rows), updatedAt: new Date() },
      update: { value: JSON.stringify(rows), updatedAt: new Date() }
    });
  }

  private async readRecurringPaymentRows(): Promise<RecurringPaymentRow[]> {
    const setting = await this.prisma.appSetting.findUnique({ where: { key: RECURRING_PAYMENTS_SETTING_KEY } });
    if (!setting?.value) return [];
    try {
      const parsed = JSON.parse(setting.value) as RecurringPaymentRow[];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  private async writeRecurringPaymentRows(rows: RecurringPaymentRow[]): Promise<void> {
    await this.prisma.appSetting.upsert({
      where: { key: RECURRING_PAYMENTS_SETTING_KEY },
      create: { key: RECURRING_PAYMENTS_SETTING_KEY, value: JSON.stringify(rows), updatedAt: new Date() },
      update: { value: JSON.stringify(rows), updatedAt: new Date() }
    });
  }

  private async readNoteRows(): Promise<NoteRow[]> {
    const setting = await this.prisma.appSetting.findUnique({ where: { key: NOTES_SETTING_KEY } });
    if (!setting?.value) return [];
    try {
      const parsed = JSON.parse(setting.value) as NoteRow[];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  private async writeNoteRows(rows: NoteRow[]): Promise<void> {
    await this.prisma.appSetting.upsert({
      where: { key: NOTES_SETTING_KEY },
      create: { key: NOTES_SETTING_KEY, value: JSON.stringify(rows), updatedAt: new Date() },
      update: { value: JSON.stringify(rows), updatedAt: new Date() }
    });
  }

  private async readPortfolioAllocationTargetRows(): Promise<PortfolioAllocationTargetRow[]> {
    const setting = await this.prisma.appSetting.findUnique({ where: { key: PORTFOLIO_ALLOCATION_TARGETS_SETTING_KEY } });
    if (!setting?.value) return [];
    try {
      const parsed = JSON.parse(setting.value) as PortfolioAllocationTargetRow[];
      return Array.isArray(parsed)
        ? parsed
            .filter((row) => row && typeof row.classKey === 'string' && typeof row.name === 'string')
            .map((row) => ({
              classKey: row.classKey,
              name: row.name,
              targetPct: Number.isFinite(Number(row.targetPct)) ? Math.max(0, Math.min(100, Number(row.targetPct))) : 0,
              updatedAt: row.updatedAt || new Date(0).toISOString()
            }))
        : [];
    } catch {
      return [];
    }
  }

  private async writePortfolioAllocationTargetRows(rows: PortfolioAllocationTargetRow[]): Promise<void> {
    await this.prisma.appSetting.upsert({
      where: { key: PORTFOLIO_ALLOCATION_TARGETS_SETTING_KEY },
      create: { key: PORTFOLIO_ALLOCATION_TARGETS_SETTING_KEY, value: JSON.stringify(rows), updatedAt: new Date() },
      update: { value: JSON.stringify(rows), updatedAt: new Date() }
    });
  }

  private async getDefaultBrokerTradeMapping(accountId: string, format: ImportFileFormatDto): Promise<{ mapping: BrokerTradeImportMappingDto; name: string } | null> {
    const accountInstitution = `${BROKER_IMPORT_PROFILE_INSTITUTION}:${accountId}`;
    const profile = await this.prisma.importProfile.findFirst({
      where: { institution: accountInstitution, format: format as never, isDefault: true },
      orderBy: { updatedAt: 'desc' }
    }) ?? await this.prisma.importProfile.findFirst({
      where: { institution: BROKER_IMPORT_PROFILE_INSTITUTION, format: format as never, isDefault: true },
      orderBy: { updatedAt: 'desc' }
    });
    if (!profile) return null;
    try {
      const parsed = JSON.parse(profile.columnMapping) as unknown;
      return isBrokerTradeImportMapping(parsed) ? { mapping: parsed, name: profile.name } : null;
    } catch {
      return null;
    }
  }

  private async saveDefaultBrokerTradeMapping(input: BrokerTradeImportInput, fullMapping: BrokerTradeImportMappingDto): Promise<void> {
    const { rowTickers: _rowTickers, ...mapping } = fullMapping;
    const institution = `${BROKER_IMPORT_PROFILE_INSTITUTION}:${input.accountId}`;
    const name = input.profileName?.trim() || `Broker ${input.format}`;
    const existing = await this.prisma.importProfile.findFirst({ where: { institution, format: input.format as never, name } });
    await this.prisma.importProfile.updateMany({
      where: { institution, format: input.format as never, isDefault: true },
      data: { isDefault: false }
    });
    if (existing) {
      await this.prisma.importProfile.update({ where: { id: existing.id }, data: { columnMapping: JSON.stringify(mapping), isDefault: true } });
      return;
    }
    await this.prisma.importProfile.create({
      data: {
        id: randomUUID(),
        institution,
        name,
        format: input.format as never,
        delimiter: input.format === 'CSV' ? ';' : null,
        encoding: 'utf-8',
        dateFormat: 'auto',
        decimalSeparator: ',',
        columnMapping: JSON.stringify(mapping),
        isDefault: true
      }
    });
  }

  private async ensureBondInterestPeriods(row: AnyRow, options: { keepStored?: boolean } = {}): Promise<void> {
    const periods = await resolveBondInterestPeriods(row, Boolean(options.keepStored));
    if (periods.length === 0 || sameBondPeriods(row.periods, periods)) return;
    const bondId = String(row.id);
    await this.prisma.$transaction(periods.map((period) => this.prisma.bondInterestPeriod.upsert({
      where: { bondId_periodIndex: { bondId, periodIndex: period.periodIndex } },
      create: {
        id: randomUUID(),
        bondId,
        periodIndex: period.periodIndex,
        startDate: period.startDate,
        endDate: period.endDate,
        rateBps: period.rateBps,
        isProjected: period.isProjected,
        accruedInterestMinor: 0n
      },
      update: {
        startDate: period.startDate,
        endDate: period.endDate,
        rateBps: period.rateBps,
        isProjected: period.isProjected
      }
    })));
  }

  private bondValuation(row: AnyRow): BondValuationDto {
    const purchaseDate = row.purchaseDate as Date;
    const maturityDate = row.maturityDate as Date;
    const nominal = BigInt(row.nominalValueMinor as bigint) * BigInt(row.quantity as number);
    const now = new Date();
    const redeemedAt = row.redeemedAt ? row.redeemedAt as Date : null;
    const valuationDate = redeemedAt ?? now;
    const firstRateBps = Number(row.firstPeriodRateBps ?? 0);
    const marginBps = Number(row.marginBps ?? 0);
    const earlyRedemptionFee = BigInt((row.earlyRedemptionFeeMinor as bigint | number | string | null | undefined) ?? 0);
    const type = String(row.type);
    const seriesCode = String(row.seriesCode);
    // COI zapisywaliśmy wcześniej jako kapitalizowane, choć wypłaca odsetki co rok; typ obligacji rozstrzyga.
    const interestHandling: BondDto['interestHandling'] = bondTerms(type).paysOut ? 'PAYOUT' : 'CAPITALIZED';
    const storedRates = Array.isArray(row.periods) ? (row.periods as AnyRow[])
      .map((period) => Number(period.rateBps ?? 0))
      .filter((rate) => Number.isFinite(rate))
      : [];
    const fallbackRates = bondAnnualRatesBps(seriesCode, type, firstRateBps);
    const valuationRates = type === 'TOS'
      ? fallbackRates
      : storedRates.some((rate) => rate > 0) ? storedRates : fallbackRates;
    const valuation = interestHandling === 'CAPITALIZED'
      ? { ...calculateCapitalizedBondValuation(nominal, purchaseDate, maturityDate, valuationDate, valuationRates), paidInterest: 0n }
      : payoutBondValuation(type, nominal, purchaseDate, valuationDate, valuationRates);
    const grossAccrued = valuation.currentValue - nominal;
    const accrued = Boolean(row.isRedeemed) ? maxBigInt(grossAccrued - earlyRedemptionFee, 0n) : grossAccrued;
    const redemption = valuation.projectedRedemptionValue;
    const maturedOrRedeemed = Boolean(row.isRedeemed) || now >= maturityDate;
    const currentValue = Boolean(row.isRedeemed) ? nominal + accrued : maturedOrRedeemed ? redemption : valuation.currentValue;
    const projectedRedemptionValue = Boolean(row.isRedeemed) ? currentValue : redemption;
    return {
      id: String(row.id),
      accountId: row.accountId === null || row.accountId === undefined ? null : String(row.accountId),
      type: row.type as BondDto['type'],
      seriesCode,
      purchaseDate: purchaseDate.toISOString(),
      maturityDate: maturityDate.toISOString(),
      nominalValue: money(BigInt(row.nominalValueMinor as bigint)),
      quantity: Number(row.quantity),
      firstPeriodRateBps: firstRateBps,
      marginBps,
      indexation: row.indexation as BondDto['indexation'],
      interestHandling,
      payoutFrequency: row.payoutFrequency as BondDto['payoutFrequency'],
      isRedeemed: Boolean(row.isRedeemed),
      redeemedAt: redeemedAt ? redeemedAt.toISOString() : null,
      earlyRedemptionFee: money(earlyRedemptionFee),
      currentValue: money(currentValue),
      accruedInterest: money(accrued),
      grossAccruedInterest: money(grossAccrued),
      projectedRedemptionValue: money(projectedRedemptionValue),
      realizedProfit: Boolean(row.isRedeemed) ? money(accrued) : null,
      returnPct: Number(nominal === 0n ? 0 : Number(accrued) / Number(nominal) * 100),
      currentRateBps: valuation.currentRateBps,
      paidInterest: money(valuation.paidInterest)
    };

  }

  private async hiddenReportCategoryIds(): Promise<Set<string>> {
    const setting = await this.prisma.appSetting.findUnique({ where: { key: HIDDEN_REPORT_CATEGORY_IDS_SETTING_KEY } });
    if (!setting?.value) return new Set();
    try {
      const parsed = JSON.parse(setting.value);
      return new Set(Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string' && id.length > 0) : []);
    } catch {
      return new Set();
    }
  }

  private async readAccountSettings(): Promise<Record<string, AccountSettingsRow>> {
    const store = (this.prisma as unknown as { appSetting?: { findUnique: (input: AnyRow) => Promise<{ value: string } | null> } }).appSetting;
    if (!store) return {};
    const setting = await store.findUnique({ where: { key: ACCOUNT_SETTINGS_KEY } });
    if (!setting) return {};
    try {
      const parsed = JSON.parse(setting.value);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed as Record<string, AccountSettingsRow> : {};
    } catch { return {}; }
  }

  private async writeAccountSettings(settings: Record<string, AccountSettingsRow>): Promise<void> {
    await this.prisma.appSetting.upsert({
      where: { key: ACCOUNT_SETTINGS_KEY },
      create: { key: ACCOUNT_SETTINGS_KEY, value: JSON.stringify(settings), updatedAt: new Date() },
      update: { value: JSON.stringify(settings), updatedAt: new Date() }
    });
  }

  private async readEmployeeSavingsRows(): Promise<EmployeeSavingsPlanRow[]> {
    const setting = await this.prisma.appSetting.findUnique({ where: { key: EMPLOYEE_SAVINGS_KEY } });
    if (!setting) return [];
    try {
      const parsed = JSON.parse(setting.value);
      return Array.isArray(parsed) ? parsed as EmployeeSavingsPlanRow[] : [];
    } catch { return []; }
  }

  private async writeEmployeeSavingsRows(rows: EmployeeSavingsPlanRow[]): Promise<void> {
    await this.prisma.appSetting.upsert({
      where: { key: EMPLOYEE_SAVINGS_KEY },
      create: { key: EMPLOYEE_SAVINGS_KEY, value: JSON.stringify(rows), updatedAt: new Date() },
      update: { value: JSON.stringify(rows), updatedAt: new Date() }
    });
  }

  private accountDtoWithSettings(row: AnyRow, settings?: AccountSettingsRow): AccountDto {
    const base = accountRowToDto(row);
    const treatment = (row.taxMetadata as { taxTreatment?: string } | undefined)?.taxTreatment;
    if (treatment === 'IKE' || treatment === 'IKZE') base.brokerAccountKind = treatment;
    else if (treatment === 'STANDARD') base.brokerAccountKind = base.type === 'INVESTMENT' ? base.currency === 'PLN' ? 'STANDARD_PLN' : base.currency === 'USD' ? 'STANDARD_USD' : null : null;
    if (treatment === 'PPK' || treatment === 'OKI') base.brokerAccountKind = null;
    base.ownerId = (row.taxMetadata as { ownerId?: string | null } | null | undefined)?.ownerId ?? null;
    base.taxTreatment = treatment === 'STANDARD' || treatment === 'IKE' || treatment === 'IKZE' || treatment === 'PPK' || treatment === 'OKI' ? treatment : base.brokerAccountKind === 'IKE' || base.brokerAccountKind === 'IKZE' ? base.brokerAccountKind : base.brokerAccountKind ? 'STANDARD' : 'UNKNOWN';
    const visibility = settings?.visibility === 'ACCOUNTS' || settings?.visibility === 'SAVINGS' ? settings.visibility : 'BOTH';
    const limit = settings?.creditLimitMinor && /^\d+$/.test(settings.creditLimitMinor) ? settings.creditLimitMinor : null;
    return {
      ...base,
      defaultImportInstitution: settings?.defaultImportInstitution ?? null,
      creditLimit: limit ? money(BigInt(limit), base.currency) : null,
      visibility
    };
  }

  private async writeHiddenReportCategoryIds(ids: string[]): Promise<void> {
    const uniqueIds = [...new Set(ids.filter((id) => typeof id === 'string' && id.length > 0))];
    await this.prisma.appSetting.upsert({
      where: { key: HIDDEN_REPORT_CATEGORY_IDS_SETTING_KEY },
      create: { key: HIDDEN_REPORT_CATEGORY_IDS_SETTING_KEY, value: JSON.stringify(uniqueIds), updatedAt: new Date() },
      update: { value: JSON.stringify(uniqueIds), updatedAt: new Date() }
    });
  }

  private async reportCategoryFilter(categoryIds?: string[] | null, excludedCategoryIds?: string[] | null): Promise<{ in?: string[]; notIn?: string[] } | undefined> {
    const hidden = await this.hiddenReportCategoryIds();
    const selected = (categoryIds ?? []).filter((id) => id && !hidden.has(id));
    const excluded = new Set([...(excludedCategoryIds ?? []), ...hidden]);
    if (selected.length > 0) {
      const visibleSelected = selected.filter((id) => !excluded.has(id));
      return { in: visibleSelected.length > 0 ? visibleSelected : ['__none__'] };
    }
    if (excluded.size > 0) return { notIn: [...excluded] };
    return undefined;
  }

  async ensureDefaultCategorizationDictionary(): Promise<void> {
    const deletedRules = await this.readDeletedCategorizationRuleSignatures();
    const deletedCategories = await this.readDeletedDefaultCategorySignatures();
    const categoryIds = new Map<string, string>();
    for (const item of DEFAULT_CATEGORIES) {
      const signature = categorySignature(item);
      if (deletedCategories.has(signature)) continue;
      const category = await this.findOrCreateCategory(item.name, item.kind, item.color, item.icon);
      if (category.isActive) categoryIds.set(signature, category.id);
    }
    for (const rule of DEFAULT_CATEGORIZATION_RULES) {
      const categoryId = categoryIds.get(categorySignature({ name: rule.categoryName, kind: rule.categoryKind }));
      if (categoryId) await this.ensureDefaultCategorizationRule(categoryId, rule, deletedRules);
    }
  }

  private async ensureDefaultCategorizationRule(categoryId: string, rule: DefaultCategorizationRule, deletedRules: Set<string>): Promise<void> {
    if (deletedRules.has(categorizationRuleSignature(rule))) return;
    const exists = await this.prisma.categorizationRule.findFirst({
      where: { categoryId, pattern: rule.pattern, field: rule.field, matchType: rule.matchType }
    });
    if (exists) return;
    await this.prisma.categorizationRule.create({
      data: {
        id: randomUUID(),
        priority: rule.priority,
        field: rule.field,
        matchType: rule.matchType,
        pattern: rule.pattern,
        categoryId,
        isLearned: false,
        isEnabled: true
      }
    });
  }

  private async findOrCreateCategory(name: string, kind: CategoryDto['kind'], color: string, icon: string): Promise<{ id: string; isActive: boolean }> {
    const existing = await this.prisma.category.findFirst({ where: { name, kind } });
    if (existing) {
      return { id: existing.id, isActive: Boolean(existing.isActive) };
    }
    const created = await this.prisma.category.create({ data: { id: randomUUID(), name, kind, color, icon, isActive: true } });
    return { id: created.id, isActive: true };
  }

  private async readIgnoredDuplicateGroups(): Promise<Set<string>> {
    const setting = await this.prisma.appSetting.findUnique({ where: { key: IGNORED_DUPLICATE_GROUPS_SETTING_KEY } });
    if (!setting?.value) return new Set();
    try {
      const parsed = JSON.parse(setting.value) as unknown;
      if (!Array.isArray(parsed)) return new Set();
      return new Set(parsed.filter((item): item is string => typeof item === 'string'));
    } catch {
      return new Set();
    }
  }

  private async writeIgnoredDuplicateGroups(ids: Set<string>): Promise<void> {
    await this.prisma.appSetting.upsert({
      where: { key: IGNORED_DUPLICATE_GROUPS_SETTING_KEY },
      create: { key: IGNORED_DUPLICATE_GROUPS_SETTING_KEY, value: JSON.stringify([...ids].sort()), updatedAt: new Date() },
      update: { value: JSON.stringify([...ids].sort()), updatedAt: new Date() }
    });
  }

  private async readDeletedDefaultCategorySignatures(): Promise<Set<string>> {
    const setting = await this.prisma.appSetting.findUnique({ where: { key: DELETED_DEFAULT_CATEGORIES_SETTING_KEY } });
    if (!setting?.value) return new Set();
    try {
      const parsed = JSON.parse(setting.value) as unknown;
      if (!Array.isArray(parsed)) return new Set();
      return new Set(parsed.filter((item): item is string => typeof item === 'string'));
    } catch {
      return new Set();
    }
  }

  private async writeDeletedDefaultCategorySignatures(signatures: Set<string>): Promise<void> {
    await this.prisma.appSetting.upsert({
      where: { key: DELETED_DEFAULT_CATEGORIES_SETTING_KEY },
      create: { key: DELETED_DEFAULT_CATEGORIES_SETTING_KEY, value: JSON.stringify([...signatures].sort()), updatedAt: new Date() },
      update: { value: JSON.stringify([...signatures].sort()), updatedAt: new Date() }
    });
  }

  private async rememberDeletedDefaultCategory(input: { name: string; kind: string }): Promise<void> {
    const signatures = await this.readDeletedDefaultCategorySignatures();
    signatures.add(categorySignature(input));
    await this.writeDeletedDefaultCategorySignatures(signatures);
  }

  private async forgetDeletedDefaultCategory(name: string, kind: string): Promise<void> {
    const signatures = await this.readDeletedDefaultCategorySignatures();
    if (!signatures.delete(categorySignature({ name, kind }))) return;
    await this.writeDeletedDefaultCategorySignatures(signatures);
  }

  private async readDeletedCategorizationRuleSignatures(): Promise<Set<string>> {
    const setting = await this.prisma.appSetting.findUnique({ where: { key: DELETED_CATEGORIZATION_RULES_SETTING_KEY } });
    if (!setting?.value) return new Set();
    try {
      const parsed = JSON.parse(setting.value) as unknown;
      if (!Array.isArray(parsed)) return new Set();
      return new Set(parsed.filter((item): item is string => typeof item === 'string'));
    } catch {
      return new Set();
    }
  }

  private async writeDeletedCategorizationRuleSignatures(signatures: Set<string>): Promise<void> {
    await this.prisma.appSetting.upsert({
      where: { key: DELETED_CATEGORIZATION_RULES_SETTING_KEY },
      create: { key: DELETED_CATEGORIZATION_RULES_SETTING_KEY, value: JSON.stringify([...signatures].sort()), updatedAt: new Date() },
      update: { value: JSON.stringify([...signatures].sort()), updatedAt: new Date() }
    });
  }

  private async rememberDeletedCategorizationRule(input: { categoryName: string; categoryKind: string; field: string; matchType: string; pattern: string }): Promise<void> {
    const signatures = await this.readDeletedCategorizationRuleSignatures();
    signatures.add(categorizationRuleSignature(input));
    await this.writeDeletedCategorizationRuleSignatures(signatures);
  }

  private async forgetDeletedCategorizationRule(categoryId: string, field: string, matchType: string, pattern: string): Promise<void> {
    const category = await this.prisma.category.findUnique({ where: { id: categoryId } });
    if (!category) return;
    const signature = categorizationRuleSignature({
      categoryName: category.name,
      categoryKind: category.kind,
      field,
      matchType,
      pattern
    });
    const signatures = await this.readDeletedCategorizationRuleSignatures();
    if (!signatures.delete(signature)) return;
    await this.writeDeletedCategorizationRuleSignatures(signatures);
  }

  private async learnRuleFromTransaction(tx: AnyRow, categoryId: string): Promise<void> {
    const counterpartyPattern = String(tx.counterpartyName ?? '').trim();
    const descriptionPattern = String(tx.transactionTitle ?? tx.description ?? '').trim();
    const pattern = counterpartyPattern || descriptionPattern;
    const field = counterpartyPattern ? 'COUNTERPARTY' : 'DESCRIPTION';
    if (!pattern) return;
    const category = await this.prisma.category.findUnique({ where: { id: categoryId } });
    if (!category) return;
    const deletedRules = await this.readDeletedCategorizationRuleSignatures();
    if (deletedRules.has(categorizationRuleSignature({ categoryName: category.name, categoryKind: category.kind, field, matchType: 'CONTAINS', pattern }))) return;
    const existing = await this.prisma.categorizationRule.findFirst({
      where: { pattern, field, matchType: 'CONTAINS', categoryId }
    });
    if (existing) {
      await this.prisma.categorizationRule.update({ where: { id: existing.id }, data: { hitCount: { increment: 1 }, isEnabled: true } });
      return;
    }
    await this.prisma.categorizationRule.create({
      data: {
        id: randomUUID(),
        priority: defaultRulePriority(field),
        field,
        matchType: 'CONTAINS',
        pattern,
        categoryId,
        isLearned: true,
        isEnabled: true,
        hitCount: 1
      }
    });

  }
}

export function money(amountMinor: bigint, currency = PLN): MoneyDto {
  return { amountMinor: amountMinor.toString(), currency };
}


function accountRowToDto(row: AnyRow): AccountDto {
  return {
    id: String(row.id),
    name: String(row.name),
    institution: String(row.institution),
    type: row.type as AccountDto['type'],
    currency: String(row.currency),
    isActive: Boolean(row.isActive),
    brokerAccountKind: (row.brokerAccountKind as BrokerAccountKindDto | null | undefined) ?? null,
    defaultImportInstitution: null,
    creditLimit: null,
    visibility: 'BOTH',
    createdAt: (row.createdAt as Date).toISOString(),
    updatedAt: (row.updatedAt as Date).toISOString()
  };
}

function categoryRowToDto(row: AnyRow): CategoryDto {
  const count = row._count as AnyRow | undefined;
  return {
    id: String(row.id),
    name: String(row.name),
    kind: row.kind as CategoryDto['kind'],
    isActive: row.isActive === undefined ? true : Boolean(row.isActive),
    transactionCount: Number(count?.transactions ?? row.transactionCount ?? 0)
  };
}

function transactionRowToDto(row: AnyRow): TransactionDto {
  return {
    id: String(row.id),
    accountId: String(row.accountId),
    operationDate: (row.operationDate as Date).toISOString(),
    bookingDate: (row.bookingDate as Date).toISOString(),
    description: String(row.description),
    rawDescription: row.rawDescription === undefined || row.rawDescription === null ? null : String(row.rawDescription),
    counterpartyName: row.counterpartyName === undefined || row.counterpartyName === null ? null : String(row.counterpartyName),
    transactionTitle: row.transactionTitle === undefined || row.transactionTitle === null ? null : String(row.transactionTitle),
    operationType: row.operationType === undefined || row.operationType === null ? null : String(row.operationType),
    amount: money(BigInt(row.amountMinor as bigint), String(row.currency)),
    amountBase: row.amountBaseMinor === null || row.amountBaseMinor === undefined ? null : money(BigInt(row.amountBaseMinor as bigint), PLN),
    type: row.type as TransactionDto['type'],
    categoryId: row.categoryId as string | null,
    counterAccountId: row.counterAccountId as string | null,
    isInternalTransfer: Boolean(row.isInternalTransfer),
    transferGroupId: row.transferGroupId as string | null,
    note: row.note as string | null,
    createdAt: (row.createdAt as Date).toISOString()
  };
}

function ruleRowToDto(row: AnyRow): CategorizationRuleDto {
  return {
    id: String(row.id),
    priority: Number(row.priority),
    field: row.field as CategorizationRuleDto['field'],
    matchType: row.matchType as CategorizationRuleDto['matchType'],
    pattern: String(row.pattern),
    categoryId: String(row.categoryId),
    isLearned: Boolean(row.isLearned),
    isEnabled: Boolean(row.isEnabled),
    hitCount: Number(row.hitCount)
  };
}

function tradeRowToDto(row: AnyRow): TradeDto {
  const instrument = row.instrument as AnyRow | undefined;
  return {
    id: String(row.id),
    accountId: String(row.accountId),
    instrumentId: String(row.instrumentId),
    ticker: String(instrument?.ticker ?? row.ticker ?? ''),
    side: row.side as TradeDto['side'],
    quantity: String(row.quantity),
    price: money(BigInt(row.priceMinor as bigint), String(row.currency)),
    commission: money(BigInt(row.commissionMinor as bigint), String(row.currency)),
    tax: money(BigInt(row.taxMinor as bigint), String(row.currency)),
    currency: String(row.currency),
    executedAt: (row.executedAt as Date).toISOString()
  };
}

const POSITION_QUANTITY_SCALE = 1000000n;

type PositionTradeSnapshotInput = {
  accountId?: unknown;
  instrumentId?: unknown;
  side: 'BUY' | 'SELL' | string;
  quantity: unknown;
  priceMinor: unknown;
  commissionMinor?: unknown;
  taxMinor?: unknown;
  executedAt?: Date;
};

type AccountSettingsRow = {
  defaultImportInstitution?: BankInstitutionDto | null;
  creditLimitMinor?: string | null;
  visibility?: AccountVisibilityDto;
};

type EmployeeSavingsPlanRow = {
  id: string;
  accountId: string;
  name: string;
  currency: string;
  annualRateBps: number;
  createdAt: string;
  contributions: Array<{ id: string; amountMinor: string; currency: string; contributionDate: string; source: 'USER' | 'EMPLOYER'; createdAt: string }>;
};

type XtbClosedLotSnapshotInput = {
  accountId?: unknown;
  instrumentId?: unknown;
  ticker?: unknown;
  volume: unknown;
  purchaseValueMinor: unknown;
  saleValueMinor?: unknown;
  profitLossMinor?: unknown;
  closeTime?: Date;
};

// XTB can report a sale both in cash operations and in closed positions.
// Use the closed-position lots first, then only SELL volume not covered by them.
export function calculateRemainingOpenLots(trades: AnyRow[], closed: AnyRow[]): AnyRow[] {
  const quantity = (value: unknown): bigint => decimalToScaled(String(value ?? '0'));
  const ordered = [...trades].sort((a, b) => (a.executedAt as Date).getTime() - (b.executedAt as Date).getTime());
  let coveredSell = closed.reduce((sum, row) => sum + quantity(row.volume), 0n);
  const events: Array<{ date: Date; buy?: AnyRow; sell?: bigint; closure?: AnyRow }> = [];
  for (const trade of ordered) {
    if (trade.side === 'BUY') events.push({ date: trade.executedAt as Date, buy: trade });
    else if (trade.side === 'SELL') {
      let sold = quantity(trade.quantity);
      const covered = coveredSell < sold ? coveredSell : sold;
      coveredSell -= covered; sold -= covered;
      if (sold > 0n) events.push({ date: trade.executedAt as Date, sell: sold });
    }
  }
  for (const row of closed) events.push({ date: row.closeTime as Date, sell: quantity(row.volume), closure: row });
  events.sort((a, b) => a.date.getTime() - b.date.getTime() || Number(!a.buy) - Number(!b.buy));
  const lots: Array<{ trade: AnyRow; original: bigint; remaining: bigint }> = [];
  for (const event of events) {
    if (event.buy) {
      const size = quantity(event.buy.quantity);
      if (size > 0n) lots.push({ trade: event.buy, original: size, remaining: size });
      continue;
    }
    let sold = event.sell ?? 0n;
    const candidates = [...lots];
    const closure = event.closure;
    if (closure?.openTime instanceof Date) {
      const rank = (lot: typeof lots[number]): number => {
        const date = lot.trade.executedAt as Date;
        if (date.getTime() === (closure.openTime as Date).getTime() && lot.trade.priceMinor === closure.openPriceMinor) return 0;
        if (date.getTime() === (closure.openTime as Date).getTime()) return 1;
        if (date.toISOString().slice(0, 10) === (closure.openTime as Date).toISOString().slice(0, 10) && lot.trade.priceMinor === closure.openPriceMinor) return 2;
        return 3;
      };
      candidates.sort((a, b) => rank(a) - rank(b));
    }
    for (const lot of candidates) {
      const removed = sold < lot.remaining ? sold : lot.remaining;
      lot.remaining -= removed; sold -= removed;
      if (sold === 0n) break;
    }
  }
  return lots.filter(lot => lot.remaining > 0n).map(({ trade, remaining, original }) => ({
    ...trade,
    originalQuantity: String(trade.quantity),
    quantity: `${remaining / POSITION_QUANTITY_SCALE}.${(remaining % POSITION_QUANTITY_SCALE).toString().padStart(6, '0')}`.replace(/\.?0+$/, ''),
    commissionMinor: BigInt((trade.commissionMinor ?? 0n) as bigint) * remaining / original,
    taxMinor: BigInt((trade.taxMinor ?? 0n) as bigint) * remaining / original
  }));
}

export function calculatePositionSnapshotFromTrades(trades: PositionTradeSnapshotInput[]): {
  quantityScaled: bigint;
  costMinor: bigint;
  avgPriceMinor: bigint;
  realizedPnlMinor: bigint;
  status: 'OPEN' | 'CLOSED';
  openedAt: Date | null;
  lastTradeAt: Date | null;
} {
  let quantityScaled = 0n;
  let costMinor = 0n;
  let realizedPnlMinor = 0n;
  let openedAt: Date | null = null;
  let lastTradeAt: Date | null = null;
  let lastAvgPriceMinor = 0n;

  for (const trade of trades) {
    const tradeQuantityScaled = decimalToScaled(String(trade.quantity ?? '0'));
    if (tradeQuantityScaled <= 0n) continue;
    const priceMinor = BigInt(trade.priceMinor as bigint);
    const commissionMinor = BigInt((trade.commissionMinor ?? 0n) as bigint);
    const taxMinor = BigInt((trade.taxMinor ?? 0n) as bigint);
    const lineValueMinor = tradeQuantityScaled * priceMinor / POSITION_QUANTITY_SCALE;
    if (trade.executedAt) lastTradeAt = trade.executedAt;

    if (trade.side === 'BUY') {
      if (!openedAt && trade.executedAt) openedAt = trade.executedAt;
      quantityScaled += tradeQuantityScaled;
      costMinor += lineValueMinor + commissionMinor + taxMinor;
      lastAvgPriceMinor = averagePriceMinor(costMinor, quantityScaled);
      continue;
    }

    const avgPriceMinor = quantityScaled > 0n ? averagePriceMinor(costMinor, quantityScaled) : priceMinor;
    const soldQuantityScaled = tradeQuantityScaled > quantityScaled ? quantityScaled : tradeQuantityScaled;
    const costSoldMinor = quantityScaled > 0n ? costMinor * soldQuantityScaled / quantityScaled : 0n;
    realizedPnlMinor += lineValueMinor - costSoldMinor - commissionMinor - taxMinor;
    quantityScaled -= soldQuantityScaled;
    costMinor -= costSoldMinor;
    lastAvgPriceMinor = avgPriceMinor;
    if (quantityScaled <= 0n) {
      quantityScaled = 0n;
      costMinor = 0n;
    }
  }

  return {
    quantityScaled,
    costMinor,
    avgPriceMinor: quantityScaled > 0n ? averagePriceMinor(costMinor, quantityScaled) : lastAvgPriceMinor,
    realizedPnlMinor,
    status: quantityScaled > 0n ? 'OPEN' : 'CLOSED',
    openedAt,
    lastTradeAt
  };
}

export function calculatePositionSnapshotFromXtbClosedLots(trades: PositionTradeSnapshotInput[], closedLots: XtbClosedLotSnapshotInput[]): ReturnType<typeof calculatePositionSnapshotFromTrades> {
  const generic = calculatePositionSnapshotFromTrades(trades);
  const buyTrades = trades.filter((trade) => trade.side === 'BUY');
  if (buyTrades.length === 0 || closedLots.length === 0) return generic;

  const buyQuantityScaled = sumBigInt(buyTrades.map((trade) => decimalToScaled(String(trade.quantity ?? '0'))));
  const buyCostMinor = sumBigInt(buyTrades.map((trade) => {
    const quantityScaled = decimalToScaled(String(trade.quantity ?? '0'));
    const priceMinor = BigInt(trade.priceMinor as bigint);
    return quantityScaled * priceMinor / POSITION_QUANTITY_SCALE
      + BigInt((trade.commissionMinor ?? 0n) as bigint)
      + BigInt((trade.taxMinor ?? 0n) as bigint);
  }));
  const sellQuantityScaled = sumBigInt(trades.filter((trade) => trade.side === 'SELL').map((trade) => decimalToScaled(String(trade.quantity ?? '0'))));
  const closedQuantityScaled = sumBigInt(closedLots.map((lot) => decimalToScaled(String(lot.volume ?? '0'))));
  const closedPurchaseMinor = sumBigInt(closedLots.map((lot) => BigInt(lot.purchaseValueMinor as bigint)));
  const closedRealizedPnlMinor = sumBigInt(closedLots.map((lot) => BigInt((lot.profitLossMinor ?? 0n) as bigint)));
  const extraSellQuantityScaled = sellQuantityScaled > closedQuantityScaled ? sellQuantityScaled - closedQuantityScaled : 0n;

  let quantityScaled = buyQuantityScaled > closedQuantityScaled ? buyQuantityScaled - closedQuantityScaled : 0n;
  let costMinor = buyCostMinor > closedPurchaseMinor ? buyCostMinor - closedPurchaseMinor : 0n;
  let realizedPnlMinor = closedRealizedPnlMinor;
  if (extraSellQuantityScaled > 0n && quantityScaled > 0n) {
    const quantityToRemove = extraSellQuantityScaled > quantityScaled ? quantityScaled : extraSellQuantityScaled;
    const extraCostSoldMinor = costMinor * quantityToRemove / quantityScaled;
    // Przychód sprzedaży spoza raportu = przychód wszystkich sprzedaży minus wartość sprzedaży z raportu XTB
    // (bez wartości w raporcie: proporcjonalna część przychodu wszystkich sprzedaży).
    const sellNetMinor = sumBigInt(trades.filter((trade) => trade.side === 'SELL').map((trade) => decimalToScaled(String(trade.quantity ?? '0')) * BigInt(trade.priceMinor as bigint) / POSITION_QUANTITY_SCALE
      - BigInt((trade.commissionMinor ?? 0n) as bigint) - BigInt((trade.taxMinor ?? 0n) as bigint)));
    const haveSaleValues = closedLots.every((lot) => lot.saleValueMinor !== null && lot.saleValueMinor !== undefined);
    const extraRevenueMinor = haveSaleValues
      ? (sellNetMinor - sumBigInt(closedLots.map((lot) => BigInt(lot.saleValueMinor as bigint)))) * quantityToRemove / extraSellQuantityScaled
      : sellQuantityScaled > 0n ? sellNetMinor * quantityToRemove / sellQuantityScaled : 0n;
    costMinor -= extraCostSoldMinor;
    quantityScaled -= quantityToRemove;
    realizedPnlMinor += extraRevenueMinor - extraCostSoldMinor;
  }
  if (quantityScaled <= 0n) {
    quantityScaled = 0n;
    costMinor = 0n;
  }

  const openedAt = buyTrades.find((trade) => trade.executedAt)?.executedAt ?? generic.openedAt;
  const lastClosedAt = closedLots
    .map((lot) => lot.closeTime)
    .filter((date): date is Date => date instanceof Date)
    .sort((a, b) => b.getTime() - a.getTime())[0] ?? null;
  return {
    quantityScaled,
    costMinor,
    avgPriceMinor: quantityScaled > 0n ? averagePriceMinor(costMinor, quantityScaled) : generic.avgPriceMinor,
    realizedPnlMinor,
    status: quantityScaled > 0n ? 'OPEN' : 'CLOSED',
    openedAt,
    lastTradeAt: generic.lastTradeAt ?? lastClosedAt
  };
}

function averagePriceMinor(costMinor: bigint, quantityScaled: bigint): bigint {
  if (quantityScaled <= 0n) return 0n;
  return (costMinor * POSITION_QUANTITY_SCALE + quantityScaled / 2n) / quantityScaled;
}

function decimalToScaled(value: string): bigint {
  const raw = value.trim().replace(',', '.');
  const sign = raw.startsWith('-') ? -1n : 1n;
  const normalized = raw.replace(/^[+-]/, '');
  const [wholeRaw, fractionRaw = ''] = normalized.split('.');
  const whole = wholeRaw ? BigInt(wholeRaw) : 0n;
  const fraction = (fractionRaw + '000000').slice(0, 6);
  return sign * (whole * POSITION_QUANTITY_SCALE + BigInt(fraction || '0'));
}

function positionKey(accountId: string, instrumentId: string): string {
  return `${accountId}|${instrumentId}`;
}

function positionTickerKey(accountId: string, ticker: string): string {
  return `${accountId}|${cleanTicker(ticker)}`;
}

function positionRowToDto(row: AnyRow): PortfolioPositionDto {
  const instrument = row.instrument as AnyRow;
  const quotes = (instrument.quotes as AnyRow[] | undefined) ?? [];
  const latestQuote = quotes[0];
  const previousQuote = quotes.find((quote) => latestQuote && (quote.date as Date).getTime() < (latestQuote.date as Date).getTime());
  const quantity = Number(String(row.quantity));
  const qtyScaled = decimalToScaled(String(row.quantity));
  const avg = BigInt(row.avgPriceMinor as bigint);
  const current = latestQuote ? BigInt(latestQuote.closeMinor as bigint) : avg;
  const previousClose = previousQuote ? BigInt(previousQuote.closeMinor as bigint) : null;
  const value = qtyScaled * current / POSITION_QUANTITY_SCALE;
  const fallbackCost = qtyScaled * avg / POSITION_QUANTITY_SCALE;
  const cost = row.openCostMinor === null || row.openCostMinor === undefined ? fallbackCost : BigInt(row.openCostMinor as bigint);
  const realized = row.realizedPnlMinor === null || row.realizedPnlMinor === undefined ? null : BigInt(row.realizedPnlMinor as bigint);
  const pnl = row.status === 'CLOSED' && realized !== null ? realized : value - cost;
  return {
    id: String(row.id),
    accountId: String(row.accountId),
    instrumentId: String(row.instrumentId),
    ticker: String(instrument.ticker),
    name: String(instrument.name),
    instrumentType: instrument.type as InstrumentDto['type'],
    providerSymbol: instrument.providerSymbol === null || instrument.providerSymbol === undefined ? null : String(instrument.providerSymbol),
    quoteProvider: normalizeQuoteProvider(instrument.quoteProvider),
    quoteSource: latestQuote?.source ? String(latestQuote.source).replace(/:PREVIOUS_CLOSE$/, '') : null,
    quoteDate: latestQuote?.date ? (latestQuote.date as Date).toISOString() : null,
    quantity: String(row.quantity),
    avgPrice: money(avg, String(instrument.currency)),
    currentPrice: latestQuote ? money(current, String(instrument.currency)) : null,
    value: money(row.status === 'CLOSED' ? 0n : value, String(instrument.currency)),
    pnl: money(pnl, String(instrument.currency)),
    realizedPnl: realized === null ? null : money(realized, String(instrument.currency)),
    returnPct: cost === 0n ? 0 : Number(pnl) / Number(cost) * 100,
    dailyChangePct: row.status === 'OPEN' && latestQuote && previousClose && previousClose > 0n ? Number(current - previousClose) / Number(previousClose) * 100 : null,
    status: row.status as PortfolioPositionDto['status'],
    openedAt: (row.openedAt as Date).toISOString(),
    closedAt: row.closedAt ? (row.closedAt as Date).toISOString() : null,
    lots: Array.isArray(row.lots) ? row.lots : []
  };
}


function extractMerchantPattern(description: string): string | null {
  const tokens = description
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9\s.-]/g, ' ')
    .split(/\s+/)
    .map((t) => t.trim())
    .filter(Boolean)
    .filter((t) => t.length >= 3)
    .filter((t) => !/^\d+$/.test(t))
    .filter((t) => !STOP_WORDS.has(t));
  if (tokens.length === 0) return null;
  return tokens.slice(0, 2).join(' ');
}

function matchesRule(value: string, pattern: string, matchType: string): boolean {
  // „ł” nie rozkłada się w NFD — bez zamiany „Wpłata” w regule nie pasowałaby do „WPLATA” w opisie.
  const v = normalize(value.replace(/ł/g, 'l').replace(/Ł/g, 'L'));
  const p = normalize(pattern.replace(/ł/g, 'l').replace(/Ł/g, 'L'));
  if (matchType === 'STARTS_WITH') return v.startsWith(p);
  if (matchType === 'EQUALS') return v === p;
  if (matchType === 'REGEX') {
    const regex = compileCategorizationRegex(pattern);
    return regex ? regex.test(value) : false;
  }
  return v.includes(p);
}

function categorizationRuleSignature(input: { categoryName: string; categoryKind: string; field: string; matchType: string; pattern: string }): string {
  return [
    normalize(input.categoryName),
    normalize(input.categoryKind),
    normalize(input.field),
    normalize(input.matchType),
    normalize(input.pattern)
  ].join('|');
}

function categorySignature(input: { name: string; kind: string }): string {
  return [normalize(input.name), normalize(input.kind)].join('|');
}

function parseCategoryKind(value?: string | null): CategoryDto['kind'] {
  const normalized = normalize(value ?? '');
  if (normalized.startsWith('przych') || normalized === 'income') return 'INCOME';
  if (normalized.startsWith('transfer') || normalized === 'transfer') return 'TRANSFER';
  return 'EXPENSE';
}

function parseRuleField(value?: string | null): CategorizationRuleDto['field'] {
  const normalized = normalize(value ?? '');
  if (normalized.includes('odbior') || normalized.includes('nadawc') || normalized.includes('counterparty') || normalized.includes('payee')) return 'COUNTERPARTY';
  if (normalized.includes('typ operacji') || normalized.includes('operation type')) return 'OPERATION_TYPE';
  if (normalized.includes('kwot') || normalized.includes('amount')) return 'AMOUNT';
  return 'DESCRIPTION';
}

function parseMatchType(value?: string | null): CategorizationRuleDto['matchType'] {
  const normalized = normalize(value ?? '');
  if (normalized.includes('zaczyna') || normalized.includes('starts')) return 'STARTS_WITH';
  if (normalized.includes('rowna') || normalized.includes('equals') || normalized.includes('doklad')) return 'EQUALS';
  if (normalized.includes('regex') || normalized.includes('wyrazenie')) return 'REGEX';
  return 'CONTAINS';
}

function parseBooleanCell(value: string | null, fallback: boolean): boolean {
  if (!value) return fallback;
  const normalized = normalize(value);
  if (['tak', 'true', '1', 'yes', 'y', 'aktywna', 'aktywny', 'active'].includes(normalized)) return true;
  if (['nie', 'false', '0', 'no', 'n', 'wylaczona', 'wylaczony', 'inactive'].includes(normalized)) return false;
  return fallback;
}

function parseIntegerCell(value: string | null, fallback: number): number {
  const parsed = Number.parseInt(String(value ?? ''), 10);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function categorizationSuggestionKey(value: string): string {
  return normalize(value)
    .split(' ')
    .filter((token) => token.length >= 3 && !/^\d+$/.test(token))
    .slice(0, 3)
    .join(' ');
}

function findMatchingCategorizationRule(tx: AnyRow, rules: AnyRow[]): AnyRow | undefined {
  const ordered = [...rules].sort((a, b) => {
    const fieldDiff = ruleFieldPriority(String(a.field)) - ruleFieldPriority(String(b.field));
    if (fieldDiff !== 0) return fieldDiff;
    return Number(a.priority) - Number(b.priority);
  });
  return ordered.find((rule) => categorizationRuleMatchesTransaction(tx, rule));
}

function ruleFieldPriority(field: string): number {
  if (field === 'COUNTERPARTY') return 0;
  if (field === 'OPERATION_TYPE') return 1;
  if (field === 'DESCRIPTION') return 2;
  return 3;
}

function defaultRulePriority(field: CategorizationRuleDto['field']): number {
  if (field === 'COUNTERPARTY') return 10;
  if (field === 'OPERATION_TYPE') return 30;
  if (field === 'DESCRIPTION') return 60;
  return 100;
}

function ruleValueForTransaction(tx: AnyRow, field: string): string {
  if (field === 'COUNTERPARTY') return String(tx.counterpartyName ?? '');
  if (field === 'OPERATION_TYPE') return String(tx.operationType ?? '');
  if (field === 'AMOUNT') return amountMinorForRule(tx.amountMinor);
  return [tx.transactionTitle, tx.description].filter(Boolean).map(String).join(' ');
}

export function shouldClassifyAsInternalTransfer(tx: AnyRow): boolean {
  const counterparty = String(tx.counterpartyName ?? '').trim();
  const labels = [tx.operationType, tx.transactionTitle, tx.description]
    .filter((value) => value !== null && value !== undefined)
    .map((value) => normalize(String(value)));
  return counterparty.length === 0 && labels.includes('przelew srodkow');
}

export function categorizationRuleMatchesTransaction(tx: AnyRow, rule: AnyRow): boolean {
  const field = String(rule.field);
  const value = ruleValueForTransaction(tx, field);
  return field === 'AMOUNT'
    ? matchesAmountRule(value, String(rule.pattern), String(rule.matchType))
    : matchesRule(value, String(rule.pattern), String(rule.matchType));
}

function amountMinorForRule(value: unknown): string {
  const minor = BigInt(String(value ?? '0'));
  const sign = minor < 0n ? '-' : '';
  const absolute = minor < 0n ? -minor : minor;
  return `${sign}${absolute / 100n}.${String(absolute % 100n).padStart(2, '0')}`;
}

function normalizeAmountRuleValue(value: string): string {
  return value.trim().replace(/\s+/g, '').replace(',', '.').replace(/[^0-9.-]/g, '');
}

function matchesAmountRule(value: string, pattern: string, matchType: string): boolean {
  if (matchType === 'REGEX') {
    const regex = compileCategorizationRegex(pattern);
    return regex ? regex.test(value) : false;
  }
  const normalizedValue = normalizeAmountRuleValue(value);
  const normalizedPattern = normalizeAmountRuleValue(pattern);
  if (!normalizedPattern) return false;
  if (matchType === 'STARTS_WITH') return normalizedValue.startsWith(normalizedPattern);
  if (matchType === 'EQUALS') return parseMoneyMinor(normalizedValue, 2) === parseMoneyMinor(normalizedPattern, 2);
  return normalizedValue.includes(normalizedPattern);
}

function assertSafeCategorizationPattern(pattern: string, matchType: string): void {
  if (pattern.length > 300) throw new Error('Wzorzec reguły może mieć maksymalnie 300 znaków.');
  if (matchType !== 'REGEX') return;
  if (!compileCategorizationRegex(pattern)) {
    throw new Error('Ten wzorzec zaawansowany jest nieprawidłowy albo może zbyt mocno obciążyć aplikację. Uprość go lub wybierz zwykłe dopasowanie.');
  }
}

function compileCategorizationRegex(pattern: string): RegExp | null {
  if (!pattern || pattern.length > 300) return null;
  // Odrzucamy konstrukcje, które mogą powodować bardzo długie dopasowywanie
  // na opisach tysięcy transakcji. Zwykłe grupy, klasy znaków i kotwice pozostają dostępne.
  const hasBackreference = /\\[1-9]/.test(pattern);
  const hasLookaround = /\(\?(?:[=!]|<[=!])/.test(pattern);
  const hasNestedQuantifier = /\((?:[^()\\]|\\.)*[*+{](?:[^()\\]|\\.)*\)\s*(?:[*+{])/.test(pattern);
  const hasRepeatedWildcard = /\.\*(?:[^|)]{0,40})\.\*/.test(pattern);
  const hasQuantifiedAlternation = /\((?:[^()\\]|\\.)*\|(?:[^()\\]|\\.)*\)\s*(?:[*+{])/.test(pattern);
  if (hasBackreference || hasLookaround || hasNestedQuantifier || hasRepeatedWildcard || hasQuantifiedAlternation) return null;
  try {
    return new RegExp(pattern, 'i');
  } catch {
    return null;
  }
}


function customAssetRowToDto(row: AnyRow): CustomAssetDto {
  const purchase = row.purchaseValueMinor === null || row.purchaseValueMinor === undefined ? null : money(BigInt(row.purchaseValueMinor as bigint), String(row.currency));
  return {
    id: String(row.id),
    name: String(row.name),
    type: row.type as CustomAssetDto['type'],
    currentValue: money(BigInt(row.currentValueMinor as bigint), String(row.currency)),
    purchaseValue: purchase,
    valuationDate: (row.valuationDate as Date).toISOString(),
    isActive: Boolean(row.isActive)
  };
}

function liabilityRowToDto(row: AnyRow): LiabilityDto {
  return {
    id: String(row.id),
    name: String(row.name),
    type: row.type as LiabilityDto['type'],
    currentBalance: money(BigInt(row.currentBalanceMinor as bigint), String(row.currency)),
    interestRateBps: row.interestRateBps === null || row.interestRateBps === undefined ? null : Number(row.interestRateBps),
    monthlyPayment: row.monthlyPaymentMinor === null || row.monthlyPaymentMinor === undefined ? null : money(BigInt(row.monthlyPaymentMinor as bigint), String(row.currency)),
    dueDate: row.dueDate ? (row.dueDate as Date).toISOString() : null,
    isActive: Boolean(row.isActive)
  };
}

function bankDepositRowToDto(row: BankDepositRow, accountName: string | null): BankDepositDto {
  const principal = BigInt(row.principalMinor);
  const includeBelkaTax = row.includeBelkaTax !== false;
  const valuation = calculateDepositValuation(principal, row.months, row.annualRateBps, row.capitalization, includeBelkaTax);
  const startDate = new Date(row.startDate);
  const maturityDate = addMonths(startDate, row.months);
  return {
    id: row.id,
    accountId: row.accountId,
    accountName,
    name: row.name,
    principal: money(principal, row.currency),
    startDate: startDate.toISOString(),
    months: row.months,
    annualRateBps: row.annualRateBps,
    capitalization: row.capitalization,
    includeBelkaTax,
    maturityDate: maturityDate.toISOString(),
    accruedInterest: money(valuation.interest, row.currency),
    interestToDate: money(calculateDepositInterestToDate({ principal, startDate, months: row.months, annualRateBps: row.annualRateBps, capitalization: row.capitalization, includeBelkaTax }), row.currency),
    tax: money(valuation.tax, row.currency),
    projectedValue: money(valuation.value, row.currency),
    isMatured: new Date() >= maturityDate,
    createdAt: row.createdAt
  };
}

function recurringPaymentRowToDto(row: RecurringPaymentRow): RecurringPaymentDto {
  const frequency = row.frequency === 'YEARLY' ? 'YEARLY' : 'MONTHLY';
  const monthOfYear = frequency === 'YEARLY'
    ? Math.max(1, Math.min(12, Math.trunc(row.monthOfYear ?? 1)))
    : null;
  const nextPaymentDate = frequency === 'YEARLY'
    ? nextAnnualDate(monthOfYear!, row.dayOfMonth)
    : nextDayOfMonth(row.dayOfMonth);
  return {
    id: row.id,
    accountId: row.accountId,
    name: row.name,
    amountMinor: row.amountMinor,
    currency: row.currency,
    categoryId: row.categoryId,
    frequency,
    monthOfYear,
    dayOfMonth: row.dayOfMonth,
    reminderDaysBefore: row.reminderDaysBefore ?? null,
    url: row.url ?? null,
    note: row.note ?? null,
    isActive: row.isActive,
    nextPaymentDate: nextPaymentDate.toISOString(),
    daysUntilNextPayment: Math.max(0, Math.ceil((normalizeDate(nextPaymentDate.toISOString()).getTime() - normalizeDate(warsawToday()).getTime()) / 86400000)),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt
  };
}

function inferBrokerTradeMapping(columns: string[]): BrokerTradeImportMappingDto | null {
  const normalizedColumns = columns.map((column) => ({ column, normalized: normalize(column) }));
  const find = (aliases: string[]): string | null => {
    const normalizedAliases = aliases.map((alias) => normalize(alias));
    return normalizedColumns.find(({ normalized }) => normalizedAliases.some((alias) => normalized === alias || normalized.includes(alias)))?.column ?? null;
  };
  const mapping: BrokerTradeImportMappingDto = {
    executedAt: find(['data', 'data transakcji', 'data zlecenia', 'data wyceny', 'trade date', 'executed at', 'date', 'czas otwarcia', 'open time']) ?? '',
    ticker: find(['ticker', 'symbol', 'instrument', 'walor']) ?? '',
    instrumentName: find(['nazwa', 'instrument name', 'name', 'instrument']),
    instrumentType: find(['typ instrumentu', 'instrument type', 'asset type']),
    providerSymbol: find(['symbol dostawcy', 'provider symbol', 'symbol rynku']),
    exchange: find(['gielda', 'giełda', 'exchange', 'rynek']),
    side: find(['operacja', 'strona', 'side', 'type', 'typ', 'rodzaj zlecenia', 'znak']) ?? '',
    quantity: find(['ilość', 'ilosc', 'quantity', 'volume', 'wolumen', 'liczba', 'liczba jednostek']) ?? '',
    price: find(['cena', 'price', 'open price', 'execution price', 'wartosc jednostki', 'wartość jednostki']) ?? '',
    commission: find(['prowizja', 'commission', 'kwota prowizji']),
    tax: find(['podatek', 'tax']),
    currency: find(['waluta', 'currency'])
  };
  return mapping.executedAt && mapping.side && mapping.quantity && mapping.price ? mapping : null;
}

function isBrokerTradeImportMapping(value: unknown): value is BrokerTradeImportMappingDto {
  if (!value || typeof value !== 'object') return false;
  const mapping = value as Partial<BrokerTradeImportMappingDto>;
  const sideAuto = Boolean(mapping.sideSign?.column || mapping.rules?.some((r) => r.side));
  return ['executedAt', 'side', 'quantity', 'price'].every((key) => Boolean(mapping[key as keyof BrokerTradeImportMappingDto] || mapping.defaults?.[key]?.trim() || (key === 'side' && sideAuto)));
}

function isBrokerTradeMappingReady(mapping: Partial<BrokerTradeImportMappingDto>, fallbackTicker?: string | null): boolean {
  return isBrokerTradeImportMapping(mapping) && Boolean(mapping.ticker || mapping.defaults?.ticker?.trim() || cleanTicker(fallbackTicker) || mapping.rules?.some((r) => r.ticker?.trim()) || Object.values(mapping.rowTickers ?? {}).some((t) => cleanTicker(t)) || (mapping.matchInstruments !== false && (mapping.instrumentName || mapping.isin)));
}

function parseBrokerTradeRows(rows: Record<string, string>[], mapping: BrokerTradeImportMappingDto, fileName: string, fallbackTicker?: string | null): ParsedBrokerTradeRow[] {
  return rows.map((row, index) => parseBrokerTradeRow(row, index + 2, mapping, fileName, fallbackTicker));
}

function parseBrokerTradeRow(row: Record<string, string>, rowNumber: number, mapping: BrokerTradeImportMappingDto, fileName: string, fallbackTicker?: string | null): ParsedBrokerTradeRow {
  const errors: string[] = [];
  type Field = 'executedAt' | 'ticker' | 'instrumentName' | 'instrumentType' | 'providerSymbol' | 'exchange' | 'side' | 'quantity' | 'price' | 'commission' | 'tax' | 'currency' | 'isin';
  const read = (key: Field): string => readMapped(row, mapping[key]) || mapping.defaults?.[key]?.trim() || '';
  const autofilled: string[] = [];
  const executedAt = parseImportDate(read('executedAt'));
  // Ticker: plik → reguła → stała wartość / wpisany ręcznie (dopasowanie instrumentu po parsowaniu).
  const tickerRule = readMapped(row, mapping.ticker) ? null : ruleFor(row, mapping.rules, 'ticker');
  if (tickerRule) autofilled.push(`ticker: reguła „${tickerRule.rule.contains}”`);
  const ticker = cleanTicker(readMapped(row, mapping.ticker)) || cleanTicker(tickerRule?.value) || cleanTicker(mapping.defaults?.ticker) || cleanTicker(fallbackTicker);
  const instrumentName = read('instrumentName') || ticker || fileName;
  const instrumentType = parseInstrumentType(read('instrumentType'), ticker);
  const providerSymbol = cleanTicker(read('providerSymbol')) || null;
  const exchange = cleanOptionalUpper(read('exchange'));
  // Operacja: plik → reguła → znak kolumny → stała wartość.
  let side = sideFromValues(readMapped(row, mapping.side), mapping.sideValues) ?? parseTradeSide(readMapped(row, mapping.side));
  if (!side) { const r = ruleFor(row, mapping.rules, 'side'); if (r) { side = r.value as 'BUY' | 'SELL'; autofilled.push(`operacja: reguła „${r.rule.contains}”`); } }
  if (!side) { const s = sideFromSign(row, mapping.sideSign); if (s) { side = s; autofilled.push(`operacja: znak kolumny „${mapping.sideSign!.column}”`); } }
  if (!side) side = parseTradeSide(mapping.defaults?.side);
  const rawQuantity = read('quantity');
  // Ilość ze znakiem (np. -10 przy sprzedaży) — gdy znak tej kolumny wyznacza operację, liczy się wartość bezwzględna.
  const quantity = parseQuantityText(mapping.sideSign?.column && mapping.sideSign.column === mapping.quantity ? rawQuantity.replace(/^[-+]/, '').replace(/-$/, '') : rawQuantity);
  const priceMinor = parseImportAmountMinor(read('price'));
  const commissionMinor = parseImportAmountMinor(read('commission')) ?? 0n;
  const taxMinor = parseImportAmountMinor(read('tax')) ?? 0n;
  const currency = cleanCurrency(read('currency'));
  if (!executedAt) errors.push('Brak albo nieprawidłowa data');
  if (!ticker) errors.push('Brak tickera');
  if (!side) errors.push('Brak operacji BUY/SELL');
  if (!quantity) errors.push('Brak ilości');
  if (priceMinor === null || priceMinor <= 0n) errors.push('Brak albo nieprawidłowa cena');
  if (currency && !/^[A-Z]{3}$/.test(currency)) errors.push(`Nieprawidłowa waluta: ${currency}`);
  const isin = cleanTicker(read('isin')) || null;
  return { rowNumber, executedAt, ticker: ticker || null, instrumentName: instrumentName || null, instrumentType, providerSymbol, exchange, side, quantity, priceMinor, commissionMinor, taxMinor, currency, errors, isin, autofilled };
}

function toBrokerTradePreviewRow(row: ParsedBrokerTradeRow): BrokerTradeImportPreviewRowDto {
  return {
    rowNumber: row.rowNumber,
    executedAt: row.executedAt ? row.executedAt.toISOString() : null,
    ticker: row.ticker,
    instrumentName: row.instrumentName,
    providerSymbol: row.providerSymbol,
    side: row.side,
    quantity: row.quantity,
    priceMinor: row.priceMinor === null ? null : row.priceMinor.toString(),
    currency: row.currency,
    errors: row.errors,
    autofilled: row.autofilled
  };
}

function brokerTradeImportFileHash(input: BrokerTradeImportInput, mapping: BrokerTradeImportMappingDto): string {
  return createHash('sha256').update(stableStringify({
    kind: 'broker-trades-v2',
    accountId: input.accountId,
    fileName: input.fileName,
    format: input.format,
    contentHash: createHash('sha256').update(input.format === 'XLSX' ? input.base64 ?? '' : input.text ?? '').digest('hex'),
    mapping,
    fallbackTicker: cleanTicker(input.fallbackTicker)
  })).digest('hex');
}

function brokerTradeExternalId(accountId: string, row: ParsedBrokerTradeRow, currency: string, occurrence: number): string {
  return `BROKER:TRADE:${accountId}:${brokerTradeRowFingerprint(row, currency)}:${occurrence}`;
}

function brokerTradeRowFingerprint(row: ParsedBrokerTradeRow, currency: string): string {
  return createHash('sha1').update(stableStringify({
    ticker: row.ticker,
    executedAt: row.executedAt ? row.executedAt.toISOString() : null,
    side: row.side,
    quantity: normalizeQuantityForFingerprint(row.quantity),
    priceMinor: row.priceMinor?.toString() ?? null,
    commissionMinor: row.commissionMinor.toString(),
    taxMinor: row.taxMinor.toString(),
    currency: currency.toUpperCase()
  })).digest('hex');
}

function normalizeQuantityForFingerprint(value: string | null): string | null {
  if (!value) return null;
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return value.trim();
  return parsed.toFixed(10).replace(/\.?0+$/, '');
}

/** Poprzednia sesja: bez weekendów, a dla GPW także bez dni bez sesji (święta, Wigilia, Sylwester; audyt U-16). */
export function previousQuoteDate(date: Date, market?: string | null): Date {
  const previous = new Date(date);
  const gpw = market?.toUpperCase() === 'GPW';
  do previous.setUTCDate(previous.getUTCDate() - 1);
  while (previous.getUTCDay() === 0 || previous.getUTCDay() === 6 || (gpw && isGpwHoliday(previous.toISOString().slice(0, 10))));
  return previous;
}

function stableStringify(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.entries(value as Record<string, unknown>)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, entry]) => `${JSON.stringify(key)}:${stableStringify(entry)}`)
      .join(',')}}`;
  }
  return JSON.stringify(value);
}

function readMapped(row: Record<string, unknown>, column?: string | null): string {
  const key = String(column ?? '').trim();
  if (!key) return '';
  const value = row[key] ?? row[column as keyof typeof row];
  return String(value ?? '').trim();
}

function parseInstrumentType(value: string | null | undefined, ticker: string | null | undefined): InstrumentDto['type'] {
  const normalized = normalize(String(value || ticker || ''));
  if (normalized.includes('etf')) return 'ETF';
  if (normalized.includes('fund') || normalized.includes('tfi')) return 'FUND';
  if (normalized.includes('bond') || normalized.includes('oblig')) return 'BOND_MARKET';
  if (normalized.includes('crypto') || normalized.includes('btc') || normalized.includes('eth')) return 'CRYPTO';
  if (normalized.includes('other')) return 'OTHER';
  return inferInstrumentType(String(ticker ?? ''));
}

function parseTradeSide(value: string | null | undefined): 'BUY' | 'SELL' | null {
  const normalized = normalize(String(value ?? ''));
  if (['buy', 'kupno', 'zakup', 'open buy'].some((token) => normalized.includes(token))) return 'BUY';
  if (['sell', 'sprzedaz', 'sprzedaz', 'zamkniecie', 'close sell'].some((token) => normalized.includes(token))) return 'SELL';
  return null;
}

function parseQuantityText(value: string | null | undefined): string | null {
  const normalized = String(value ?? '').replace(/\s+/g, '').replace(',', '.');
  if (!/^\d+(?:\.\d+)?$/.test(normalized)) return null;
  return normalized;
}

function cleanOptionalUpper(value: string | null | undefined): string | null {
  const cleaned = String(value ?? '').trim().toUpperCase();
  return cleaned || null;
}

function cleanCurrency(value: string | null | undefined): string | null {
  const cleaned = String(value ?? '').trim().toUpperCase().slice(0, 3);
  return cleaned || null;
}

function nextDayOfMonth(dayOfMonth: number): Date {
  const today = normalizeDate(warsawToday());
  const make = (year: number, month: number): Date => {
    const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
    return new Date(Date.UTC(year, month, Math.min(dayOfMonth, lastDay)));
  };
  let candidate = make(today.getUTCFullYear(), today.getUTCMonth());
  if (candidate < today) candidate = make(today.getUTCFullYear(), today.getUTCMonth() + 1);
  return candidate;
}

function nextAnnualDate(monthOfYear: number, dayOfMonth: number): Date {
  const today = normalizeDate(warsawToday());
  const make = (year: number): Date => {
    const monthIndex = monthOfYear - 1;
    const lastDay = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
    return new Date(Date.UTC(year, monthIndex, Math.min(dayOfMonth, lastDay)));
  };
  let candidate = make(today.getUTCFullYear());
  if (candidate < today) candidate = make(today.getUTCFullYear() + 1);
  return candidate;
}

function financialGoalRowToDto(row: AnyRow): FinancialGoalDto {
  const target = BigInt(row.targetAmountMinor as bigint);
  const current = BigInt(row.currentAmountMinor as bigint);
  return {
    id: String(row.id),
    name: String(row.name),
    type: row.type as FinancialGoalDto['type'],
    targetAmount: money(target, String(row.currency)),
    currentAmount: money(current, String(row.currency)),
    progressPct: target === 0n ? 0 : Math.min(100, Number(current) / Number(target) * 100),
    targetDate: row.targetDate ? (row.targetDate as Date).toISOString() : null,
    isArchived: Boolean(row.isArchived)
  };
}

function closedInvestmentRowToDto(row: AnyRow): ClosedInvestmentDto {
  const purchase = BigInt(row.purchaseValueMinor as bigint);
  const profit = BigInt(row.profitLossMinor as bigint);
  const openTime = row.openTime as Date;
  const closeTime = row.closeTime as Date;
  return {
    id: String(row.id),
    accountId: String(row.accountId),
    ticker: String(row.ticker),
    instrumentName: String(row.instrumentName),
    volume: String(row.volume),
    openTime: openTime.toISOString(),
    closeTime: closeTime.toISOString(),
    purchaseValue: money(purchase, String(row.currency)),
    saleValue: money(BigInt(row.saleValueMinor as bigint), String(row.currency)),
    profitLoss: money(profit, String(row.currency)),
    returnPct: purchase === 0n ? 0 : Number(profit) / Number(purchase) * 100,
    holdingDays: daysBetween(openTime, closeTime)
  };
}

export function buildClosedInvestmentsFromTrades(rows: AnyRow[], reportedClosures: ReadonlySet<string> = new Set()): ClosedInvestmentDto[] {
  const scale = 1000000n;
  const grouped = new Map<string, AnyRow[]>();
  for (const row of rows) {
    const key = `${String(row.accountId)}|${String(row.instrumentId)}`;
    const list = grouped.get(key) ?? [];
    list.push(row);
    grouped.set(key, list);
  }
  const output: ClosedInvestmentDto[] = [];
  for (const trades of grouped.values()) {
    trades.sort((a, b) => (a.executedAt as Date).getTime() - (b.executedAt as Date).getTime());
    const lots: Array<{ quantityScaled: bigint; costMinor: bigint; openedAt: Date }> = [];
    for (const trade of trades) {
      const quantityScaled = decimalToScaledQuantity(trade.quantity);
      if (quantityScaled <= 0n) continue;
      const priceMinor = BigInt(trade.priceMinor as bigint);
      const commissionMinor = BigInt(trade.commissionMinor as bigint);
      const taxMinor = BigInt(trade.taxMinor as bigint);
      const executedAt = trade.executedAt as Date;
      if (trade.side === 'BUY') {
        lots.push({
          quantityScaled,
          costMinor: quantityScaled * priceMinor / scale + commissionMinor + taxMinor,
          openedAt: executedAt
        });
        continue;
      }

      let remaining = quantityScaled;
      let saleMinorLeft = quantityScaled * priceMinor / scale - commissionMinor - taxMinor;
      let partIndex = 0;
      while (remaining > 0n && lots.length > 0) {
        const lot = lots[0]!;
        const consumed = remaining > lot.quantityScaled ? lot.quantityScaled : remaining;
        const purchaseMinor = lot.costMinor * consumed / lot.quantityScaled;
        const saleMinor = remaining === consumed ? saleMinorLeft : saleMinorLeft * consumed / remaining;
        const profitMinor = saleMinor - purchaseMinor;
        const volume = scaledQuantityToText(consumed);
        const currency = String(trade.currency || PLN);
        const instrument = trade.instrument as AnyRow | undefined;
        if (!reportedClosures.has(`${String(trade.accountId)}|${String(trade.instrumentId)}|${executedAt.toISOString().slice(0, 19)}`)) output.push({
          id: `TRADE:${String(trade.id)}:${partIndex}`,
          accountId: String(trade.accountId),
          ticker: String(instrument?.ticker ?? trade.ticker ?? trade.instrumentId),
          instrumentName: String(instrument?.name ?? instrument?.ticker ?? trade.instrumentId),
          volume,
          openTime: lot.openedAt.toISOString(),
          closeTime: executedAt.toISOString(),
          purchaseValue: money(purchaseMinor, currency),
          saleValue: money(saleMinor, currency),
          profitLoss: money(profitMinor, currency),
          returnPct: purchaseMinor === 0n ? 0 : Number(profitMinor) / Number(purchaseMinor) * 100,
          holdingDays: daysBetween(lot.openedAt, executedAt)
        });
        lot.quantityScaled -= consumed;
        lot.costMinor -= purchaseMinor;
        remaining -= consumed;
        saleMinorLeft -= saleMinor;
        partIndex++;
        if (lot.quantityScaled <= 0n) lots.shift();
      }
    }
  }
  return output;
}

function decimalToScaledQuantity(value: unknown): bigint {
  return BigInt(Math.round(Number(String(value)) * 1_000_000));
}

function scaledQuantityToText(value: bigint): string {
  const whole = value / 1000000n;
  const fraction = (value % 1000000n).toString().padStart(6, '0').replace(/0+$/, '');
  return fraction ? `${whole}.${fraction}` : whole.toString();
}

function groupDividendsByMonth(rows: AnyRow[]): DividendMonthlyDto[] {
  const map = new Map<string, { gross: bigint; tax: bigint; currency: string }>();
  for (const row of rows) {
    const paidAt = row.paidAt as Date;
    const key = `${paidAt.getFullYear()}-${String(paidAt.getMonth() + 1).padStart(2, '0')}`;
    const current = map.get(key) ?? { gross: 0n, tax: 0n, currency: String(row.currency ?? PLN) };
    current.gross += BigInt(row.amountMinor as bigint);
    current.tax += BigInt((row.taxMinor as bigint | null | undefined) ?? 0n);
    map.set(key, current);
  }
  return Array.from(map.entries()).sort(([a], [b]) => a.localeCompare(b)).map(([month, value]) => ({
    month,
    grossMinor: value.gross.toString(),
    taxMinor: value.tax.toString(),
    netMinor: (value.gross - value.tax).toString(),
    currency: value.currency
  }));
}

type PortfolioSeriesInput = {
  accounts: Array<{ id: string; name: string; currency: string }>;
  summaries: XtbPortfolioAccountSummaryDto[];
  cashRows: AnyRow[];
  trades: AnyRow[];
  closedInvestments: ClosedInvestmentDto[];
};

export function buildPortfolioAccountSeriesFromLedger(input: PortfolioSeriesInput): { daily: PortfolioAccountSeriesPointDto[]; monthly: PortfolioAccountSeriesPointDto[]; weekly: PortfolioAccountSeriesPointDto[]; yearly: PortfolioAccountSeriesPointDto[] } {
  const now = new Date();
  const accounts = input.accounts.map((account) => ({
    ...account,
    name: account.name || 'Konto bez nazwy',
    currency: account.currency || PLN,
    currentValue: BigInt(input.summaries.find((item) => item.accountId === account.id)?.totalValue.amountMinor ?? '0')
  }));
  const cashByAccount = new Map<string, AnyRow[]>();
  const tradesByAccount = new Map<string, AnyRow[]>();
  const tradeCashIds = new Set<string>();
  let firstDate = now;
  for (const row of input.cashRows) {
    const accountId = String(row.accountId);
    const date = new Date(row.time as Date);
    if (Number.isFinite(date.getTime()) && date < firstDate) firstDate = date;
    cashByAccount.set(accountId, [...(cashByAccount.get(accountId) ?? []), row]);
    if (row.externalId) tradeCashIds.add(`${accountId}|${String(row.externalId)}`);
  }
  for (const trade of input.trades) {
    const accountId = String(trade.accountId);
    const date = new Date(trade.executedAt as Date);
    if (Number.isFinite(date.getTime()) && date < firstDate) firstDate = date;
    tradesByAccount.set(accountId, [...(tradesByAccount.get(accountId) ?? []), trade]);
  }

  const build = (
    periods: string[],
    periodOf: (date: Date) => string,
    currentPeriod: string
  ): PortfolioAccountSeriesPointDto[] => {
    const output: PortfolioAccountSeriesPointDto[] = [];
    for (const account of accounts) {
      const cashEvents = new Map<string, AnyRow[]>();
      const tradeEvents = new Map<string, AnyRow[]>();
      const closedProfitEvents = new Map<string, bigint>();
      for (const row of cashByAccount.get(account.id) ?? []) {
        const key = periodOf(new Date(row.time as Date));
        cashEvents.set(key, [...(cashEvents.get(key) ?? []), row]);
      }
      for (const trade of tradesByAccount.get(account.id) ?? []) {
        const key = periodOf(new Date(trade.executedAt as Date));
        tradeEvents.set(key, [...(tradeEvents.get(key) ?? []), trade]);
      }
      for (const row of input.closedInvestments) {
        if (row.accountId !== account.id) continue;
        const key = periodOf(new Date(row.closeTime));
        closedProfitEvents.set(key, (closedProfitEvents.get(key) ?? 0n) + BigInt(row.profitLoss.amountMinor));
      }
      let cash = 0n;
      let netContributions = 0n;
      let realizedProfit = 0n;
      const positions = new Map<string, { quantityScaled: bigint; lastPriceMinor: bigint }>();
      for (const period of periods) {
        realizedProfit += closedProfitEvents.get(period) ?? 0n;
        const periodCash = [...(cashEvents.get(period) ?? [])].sort((a, b) => new Date(a.time as Date).getTime() - new Date(b.time as Date).getTime());
        for (const row of periodCash) {
          const amount = BigInt(row.amountMinor as bigint);
          cash += amount;
          if (isExternalCashFlow(row)) netContributions += amount;
        }
        const periodTrades = [...(tradeEvents.get(period) ?? [])].sort((a, b) => new Date(a.executedAt as Date).getTime() - new Date(b.executedAt as Date).getTime());
        for (const trade of periodTrades) {
          const instrumentId = String(trade.instrumentId);
          const quantityScaled = decimalToScaledQuantity(trade.quantity);
          const priceMinor = BigInt(trade.priceMinor as bigint);
          const current = positions.get(instrumentId) ?? { quantityScaled: 0n, lastPriceMinor: priceMinor };
          current.quantityScaled += String(trade.side) === 'SELL' ? -quantityScaled : quantityScaled;
          if (current.quantityScaled < 0n) current.quantityScaled = 0n;
          current.lastPriceMinor = priceMinor;
          positions.set(instrumentId, current);
          const externalId = String(trade.externalId ?? '');
          const cashId = externalId.startsWith('XTB:CASH:') ? externalId.slice('XTB:CASH:'.length) : tradeCashOperationExternalId(trade);
          if (cashByAccount.has(account.id) && !tradeCashIds.has(`${account.id}|${cashId}`)) {
            const gross = tradeGrossMinor(trade);
            const fees = BigInt(trade.commissionMinor as bigint) + BigInt(trade.taxMinor as bigint);
            cash += String(trade.side) === 'SELL' ? gross - fees : -(gross + fees);
          }
        }
        // Wpłaty netto pochodzą wyłącznie z zapisanych przepływów. Brak historii
        // zasilenia konta nie uprawnia do dopisywania hipotetycznych wpłat.
        const positionsValue = Array.from(positions.values()).reduce((sum, position) => sum + position.quantityScaled * position.lastPriceMinor / 1000000n, 0n);
        const estimatedValue = cash + positionsValue;
        const accountValue = period === currentPeriod ? account.currentValue : estimatedValue;
        output.push({
          period,
          accountId: account.id,
          accountName: account.name,
          accountValueMinor: accountValue.toString(),
          netDepositsMinor: netContributions.toString(),
          profitLossMinor: realizedProfit.toString(),
          currency: account.currency
        });
      }
    }
    return output;
  };

  const firstDay = dayKey(firstDate);
  const currentDay = dayKey(now);
  const firstMonth = monthKey(firstDate);
  const currentMonth = monthKey(now);
  const firstWeek = weekKey(firstDate);
  const currentWeek = weekKey(now);
  const daily = build(dayRange(firstDay, currentDay), dayKey, currentDay);
  const monthly = build(monthRange(firstMonth, currentMonth), monthKey, currentMonth);
  const weekly = build(weekRange(firstWeek, currentWeek), weekKey, currentWeek);
  const yearlyByAccount = new Map<string, PortfolioAccountSeriesPointDto>();
  for (const point of monthly) yearlyByAccount.set(`${point.accountId}:${point.period.slice(0, 4)}`, { ...point, period: point.period.slice(0, 4) });
  return {
    daily,
    monthly,
    weekly,
    yearly: Array.from(yearlyByAccount.values()).sort((a, b) => a.period.localeCompare(b.period) || a.accountName.localeCompare(b.accountName, 'pl'))
  };
}

function buildPortfolioAccountSeries(input: {
  accounts: Array<{ id: string; name: string; currency: string }>;
  summaries: XtbPortfolioAccountSummaryDto[];
  cashRows: AnyRow[];
  trades: AnyRow[];
  closedInvestments: ClosedInvestmentDto[];
}): { daily: PortfolioAccountSeriesPointDto[]; monthly: PortfolioAccountSeriesPointDto[]; weekly: PortfolioAccountSeriesPointDto[]; yearly: PortfolioAccountSeriesPointDto[] } {
  const currentDay = dayKey(new Date());
  const currentMonth = monthKey(new Date());
  const currentWeek = weekKey(new Date());
  const accounts = input.accounts.map((account) => {
    const summary = input.summaries.find((item) => item.accountId === account.id);
    return {
      id: account.id,
      name: account.name || 'Konto bez nazwy',
      currency: account.currency || PLN,
      currentValue: summary ? BigInt(summary.totalValue.amountMinor) : 0n
    };
  });
  const cashByAccountMonth = new Map<string, bigint>();
  const tradeFlowByAccountMonth = new Map<string, bigint>();
  const accountsWithExternalCash = new Set<string>();
  const pnlByAccountMonth = new Map<string, bigint>();
  const cashByAccountWeek = new Map<string, bigint>();
  const tradeFlowByAccountWeek = new Map<string, bigint>();
  const pnlByAccountWeek = new Map<string, bigint>();
  const cashByAccountDay = new Map<string, bigint>();
  const tradeFlowByAccountDay = new Map<string, bigint>();
  const pnlByAccountDay = new Map<string, bigint>();
  let firstDay = currentDay;
  let firstMonth = currentMonth;
  let firstWeek = currentWeek;

  const add = (map: Map<string, bigint>, accountId: string, month: string, amount: bigint): void => {
    if (month < firstMonth) firstMonth = month;
    const key = `${accountId}:${month}`;
    map.set(key, (map.get(key) ?? 0n) + amount);
  };
  const addWeek = (map: Map<string, bigint>, accountId: string, week: string, amount: bigint): void => {
    if (week < firstWeek) firstWeek = week;
    const key = `${accountId}:${week}`;
    map.set(key, (map.get(key) ?? 0n) + amount);
  };
  const addDay = (map: Map<string, bigint>, accountId: string, day: string, amount: bigint): void => {
    if (day < firstDay) firstDay = day;
    const key = `${accountId}:${day}`;
    map.set(key, (map.get(key) ?? 0n) + amount);
  };

  for (const row of input.cashRows) {
    const accountId = String(row.accountId);
    const month = monthKey(row.time as Date);
    const week = weekKey(row.time as Date);
    const day = dayKey(row.time as Date);
    const raw = BigInt(row.amountMinor as bigint);
    const type = String(row.type);
    if (['DEPOSIT', 'IKE_DEPOSIT', 'IKZE_DEPOSIT'].includes(type)) {
      accountsWithExternalCash.add(accountId);
      add(cashByAccountMonth, accountId, month, raw);
      addWeek(cashByAccountWeek, accountId, week, raw);
      addDay(cashByAccountDay, accountId, day, raw);
    }
    if (type === 'WITHDRAWAL') {
      accountsWithExternalCash.add(accountId);
      add(cashByAccountMonth, accountId, month, raw > 0n ? -raw : raw);
      addWeek(cashByAccountWeek, accountId, week, raw > 0n ? -raw : raw);
      addDay(cashByAccountDay, accountId, day, raw > 0n ? -raw : raw);
    }
  }

  for (const trade of input.trades) {
    const accountId = String(trade.accountId);
    const month = monthKey(trade.executedAt as Date);
    const week = weekKey(trade.executedAt as Date);
    const day = dayKey(trade.executedAt as Date);
    const gross = tradeGrossMinor(trade);
    const commission = BigInt(trade.commissionMinor as bigint);
    const tax = BigInt(trade.taxMinor as bigint);
    const side = String(trade.side);
    if (side === 'BUY') { add(tradeFlowByAccountMonth, accountId, month, gross + commission + tax); addWeek(tradeFlowByAccountWeek, accountId, week, gross + commission + tax); addDay(tradeFlowByAccountDay, accountId, day, gross + commission + tax); }
    if (side === 'SELL') { add(tradeFlowByAccountMonth, accountId, month, -(gross - commission - tax)); addWeek(tradeFlowByAccountWeek, accountId, week, -(gross - commission - tax)); addDay(tradeFlowByAccountDay, accountId, day, -(gross - commission - tax)); }
  }

  for (const row of input.closedInvestments) {
    if (!row.accountId) continue;
    const month = monthKey(new Date(row.closeTime));
    const week = weekKey(new Date(row.closeTime));
    const day = dayKey(new Date(row.closeTime));
    add(pnlByAccountMonth, row.accountId, month, BigInt(row.profitLoss.amountMinor));
    addWeek(pnlByAccountWeek, row.accountId, week, BigInt(row.profitLoss.amountMinor));
    addDay(pnlByAccountDay, row.accountId, day, BigInt(row.profitLoss.amountMinor));
  }

  const months = monthRange(firstMonth, currentMonth);
  const monthly: PortfolioAccountSeriesPointDto[] = [];
  for (const account of accounts) {
    let netDeposits = 0n;
    let tradeFlow = 0n;
    let profitLoss = 0n;
    const useTradeFlowFallback = !accountsWithExternalCash.has(account.id);
    for (const month of months) {
      netDeposits += cashByAccountMonth.get(`${account.id}:${month}`) ?? 0n;
      tradeFlow += tradeFlowByAccountMonth.get(`${account.id}:${month}`) ?? 0n;
      profitLoss += pnlByAccountMonth.get(`${account.id}:${month}`) ?? 0n;
      const baseline = useTradeFlowFallback ? tradeFlow : netDeposits;
      const accountValue = month === currentMonth ? account.currentValue : baseline + profitLoss;
      monthly.push({
        period: month,
        accountId: account.id,
        accountName: account.name,
        accountValueMinor: accountValue.toString(),
        netDepositsMinor: baseline.toString(),
        profitLossMinor: profitLoss.toString(),
        currency: account.currency
      });
    }
  }

  const yearlyByAccount = new Map<string, PortfolioAccountSeriesPointDto>();
  for (const point of monthly) {
    yearlyByAccount.set(`${point.accountId}:${point.period.slice(0, 4)}`, { ...point, period: point.period.slice(0, 4) });
  }
  const weeks = weekRange(firstWeek, currentWeek);
  const weekly: PortfolioAccountSeriesPointDto[] = [];
  for (const account of accounts) {
    let netDeposits = 0n;
    let tradeFlow = 0n;
    let profitLoss = 0n;
    const useTradeFlowFallback = !accountsWithExternalCash.has(account.id);
    for (const week of weeks) {
      netDeposits += cashByAccountWeek.get(`${account.id}:${week}`) ?? 0n;
      tradeFlow += tradeFlowByAccountWeek.get(`${account.id}:${week}`) ?? 0n;
      profitLoss += pnlByAccountWeek.get(`${account.id}:${week}`) ?? 0n;
      const baseline = useTradeFlowFallback ? tradeFlow : netDeposits;
      weekly.push({ period: week, accountId: account.id, accountName: account.name, accountValueMinor: (week === currentWeek ? account.currentValue : baseline + profitLoss).toString(), netDepositsMinor: baseline.toString(), profitLossMinor: profitLoss.toString(), currency: account.currency });
    }
  }
  const days = dayRange(firstDay, currentDay);
  const daily: PortfolioAccountSeriesPointDto[] = [];
  for (const account of accounts) {
    let netDeposits = 0n;
    let tradeFlow = 0n;
    let profitLoss = 0n;
    const useTradeFlowFallback = !accountsWithExternalCash.has(account.id);
    for (const day of days) {
      netDeposits += cashByAccountDay.get(`${account.id}:${day}`) ?? 0n;
      tradeFlow += tradeFlowByAccountDay.get(`${account.id}:${day}`) ?? 0n;
      profitLoss += pnlByAccountDay.get(`${account.id}:${day}`) ?? 0n;
      const baseline = useTradeFlowFallback ? tradeFlow : netDeposits;
      daily.push({ period: day, accountId: account.id, accountName: account.name, accountValueMinor: (day === currentDay ? account.currentValue : baseline + profitLoss).toString(), netDepositsMinor: baseline.toString(), profitLossMinor: profitLoss.toString(), currency: account.currency });
    }
  }
  return {
    daily,
    monthly,
    weekly,
    yearly: Array.from(yearlyByAccount.values()).sort((a, b) =>
      String(a.period ?? '').localeCompare(String(b.period ?? ''))
      || String(a.accountName ?? '').localeCompare(String(b.accountName ?? ''), 'pl')
    )
  };
}

function groupCashDividendsByMonth(rows: AnyRow[]): DividendMonthlyDto[] {
  const map = new Map<string, { gross: bigint; tax: bigint; currency: string }>();
  for (const row of rows) {
    const time = row.time as Date;
    const key = `${time.getFullYear()}-${String(time.getMonth() + 1).padStart(2, '0')}`;
    const current = map.get(key) ?? { gross: 0n, tax: 0n, currency: String(row.currency ?? PLN) };
    const amount = BigInt(row.amountMinor as bigint);
    if (row.type === 'DIVIDEND') current.gross += amount;
    if (row.type === 'WITHHOLDING_TAX') current.tax += amount < 0n ? -amount : amount;
    map.set(key, current);
  }
  return Array.from(map.entries())
    .filter(([, value]) => value.gross !== 0n)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, value]) => ({
      month,
      grossMinor: value.gross.toString(),
      taxMinor: value.tax.toString(),
      netMinor: (value.gross - value.tax).toString(),
      currency: value.currency
    }));
}

function tradeGrossMinor(trade: AnyRow): bigint {
  return decimalToScaledQuantity(trade.quantity) * BigInt(trade.priceMinor as bigint) / 1000000n;
}

function monthKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

function monthRange(from: string, to: string): string[] {
  const [fromYearRaw, fromMonthRaw] = from.split('-');
  const [toYearRaw, toMonthRaw] = to.split('-');
  const current = new Date(Date.UTC(Number(fromYearRaw), Number(fromMonthRaw ?? '1') - 1, 1));
  const end = new Date(Date.UTC(Number(toYearRaw), Number(toMonthRaw ?? '1') - 1, 1));
  const months: string[] = [];
  while (current <= end) {
    months.push(`${current.getUTCFullYear()}-${String(current.getUTCMonth() + 1).padStart(2, '0')}`);
    current.setUTCMonth(current.getUTCMonth() + 1);
  }
  return months;
}

function buildBenchmarkComparisons(rows: AnyRow[]): BenchmarkComparisonDto[] {
  const grouped = new Map<string, AnyRow[]>();
  for (const row of rows) {
    const key = String(row.symbol);
    grouped.set(key, [...(grouped.get(key) ?? []), row]);
  }
  return Array.from(grouped.entries()).map(([symbol, items]) => {
    const sorted = items.sort((a, b) => (a.date as Date).getTime() - (b.date as Date).getTime());
    const first = sorted[0];
    const last = sorted[sorted.length - 1];
    const start = first ? BigInt(first.valueMinor as bigint) : 0n;
    const end = last ? BigInt(last.valueMinor as bigint) : 0n;
    return {
      symbol,
      returnPct: start === 0n || sorted.length < 2 ? null : Number(end - start) / Number(start) * 100,
      dataPoints: sorted.length
    };
  });
}

function buildShare(items: Array<{ name: string; value: bigint }>): Array<{ name: string; valueMinor: string; sharePct: number }> {
  const total = sumBigInt(items.map((item) => item.value > 0n ? item.value : 0n));
  return items.map((item) => ({
    name: item.name,
    valueMinor: item.value.toString(),
    sharePct: total === 0n || item.value <= 0n ? 0 : Number(item.value) / Number(total) * 100
  }));
}

function estimateSimpleIrr(positions: PortfolioPositionDto[]): number | null {
  const open = positions.filter((p) => p.status === 'OPEN');
  if (open.length === 0) return null;
  const totalCost = sumBigInt(open.map((p) => BigInt(p.value.amountMinor) - BigInt(p.pnl.amountMinor)));
  const totalValue = sumBigInt(open.map((p) => BigInt(p.value.amountMinor)));
  if (totalCost <= 0n) return null;
  const oldest = Math.min(...open.map((position) => new Date(position.openedAt).getTime()).filter((time) => Number.isFinite(time)));
  if (!Number.isFinite(oldest)) return null;
  const years = Math.max(1 / 365, (Date.now() - oldest) / (365.25 * 24 * 3600 * 1000));
  const totalReturn = Number(totalValue) / Number(totalCost);
  if (totalReturn <= 0) return null;
  return (Math.pow(totalReturn, 1 / years) - 1) * 100;
}

function xtbCashOperationRowToDto(row: AnyRow): XtbCashOperationDto {
  return {
    id: String(row.id),
    accountId: String(row.accountId),
    type: row.type as XtbCashOperationDto['type'],
    rawType: String(row.rawType),
    ticker: row.ticker as string | null,
    instrumentName: row.instrumentName as string | null,
    time: (row.time as Date).toISOString(),
    amount: money(BigInt(row.amountMinor as bigint), String(row.currency)),
    externalId: String(row.externalId),
    comment: row.comment as string | null,
    product: row.product as string | null
  };
}

function shouldShowTradeAsCashOperation(row: AnyRow): boolean {
  const externalId = String(row.externalId ?? '');
  return !externalId.startsWith('XTB:');
}

function weekKey(date: Date): string {
  const value = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const day = value.getUTCDay() || 7;
  value.setUTCDate(value.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(value.getUTCFullYear(), 0, 1));
  const week = Math.ceil((((value.getTime() - yearStart.getTime()) / 86400000) + 1) / 7);
  return `${value.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

function dayKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function dayRange(from: string, to: string): string[] {
  const current = new Date(`${from}T12:00:00`);
  const end = new Date(`${to}T12:00:00`);
  const output: string[] = [];
  while (current <= end) { output.push(dayKey(current)); current.setDate(current.getDate() + 1); }
  return output;
}

function weekRange(from: string, to: string): string[] {
  const parse = (key: string): Date => {
    const [yearRaw, weekRaw] = key.split('-W');
    const year = Number(yearRaw); const week = Number(weekRaw);
    const jan4 = new Date(Date.UTC(year, 0, 4));
    const monday = new Date(jan4); monday.setUTCDate(jan4.getUTCDate() - (jan4.getUTCDay() || 7) + 1 + (week - 1) * 7);
    return monday;
  };
  const current = parse(from); const end = parse(to); const output: string[] = [];
  while (current <= end) { output.push(weekKey(current)); current.setUTCDate(current.getUTCDate() + 7); }
  return output;
}

function tradeCashOperationExternalId(row: AnyRow): string {
  const tradeExternalId = String(row.externalId ?? '');
  const prefix = tradeExternalId.startsWith('BROKER:') ? 'BROKER' : 'MANUAL';
  return `${prefix}:TRADE:${String(row.id)}`;
}

function manualTradeCashOperationDto(row: AnyRow): XtbCashOperationDto {
  const instrument = row.instrument as AnyRow | undefined;
  const side = row.side as TradeDto['side'];
  const quantity = String(row.quantity);
  const scale = 1000000n;
  const quantityScaled = BigInt(Math.round(Number(quantity) * Number(scale)));
  const grossMinor = quantityScaled * BigInt(row.priceMinor as bigint) / scale;
  const commissionMinor = BigInt(row.commissionMinor as bigint);
  const taxMinor = BigInt(row.taxMinor as bigint);
  const amountMinor = side === 'BUY'
    ? -(grossMinor + commissionMinor + taxMinor)
    : grossMinor - commissionMinor - taxMinor;
  const ticker = String(instrument?.ticker ?? '');
  const instrumentName = String(instrument?.name ?? ticker);
  const rawType = side === 'BUY' ? 'Ręczny zakup' : 'Ręczna sprzedaż';
  return {
    id: `manual-cash-${String(row.id)}`,
    accountId: String(row.accountId),
    type: side === 'BUY' ? 'STOCK_PURCHASE' : 'STOCK_SELL',
    rawType,
    ticker,
    instrumentName,
    time: (row.executedAt as Date).toISOString(),
    amount: money(amountMinor, String(row.currency)),
    externalId: tradeCashOperationExternalId(row),
    comment: `${rawType}: ${quantity} x ${ticker}`,
    product: 'MANUAL'
  };
}

function xtbClosedPositionRowToDto(row: AnyRow): XtbClosedPositionDto {
  const ccy = String(row.currency);
  const nullableMoney = (value: unknown): MoneyDto | null => value === null || value === undefined ? null : money(BigInt(value as bigint), ccy);
  return {
    id: String(row.id),
    accountId: String(row.accountId),
    positionId: String(row.positionId),
    instrument: String(row.instrumentName),
    ticker: String(row.ticker),
    instrumentName: String(row.instrumentName),
    side: row.side as XtbClosedPositionDto['side'],
    volume: String(row.volume),
    openPrice: money(BigInt(row.openPriceMinor as bigint), ccy),
    openTime: (row.openTime as Date).toISOString(),
    closePrice: money(BigInt(row.closePriceMinor as bigint), ccy),
    closeTime: (row.closeTime as Date).toISOString(),
    profitLoss: money(BigInt(row.profitLossMinor as bigint), ccy),
    grossProfit: money(BigInt(row.grossProfitMinor as bigint), ccy),
    purchaseValue: money(BigInt(row.purchaseValueMinor as bigint), ccy),
    saleValue: money(BigInt(row.saleValueMinor as bigint), ccy),
    commission: money(BigInt(row.commissionMinor as bigint), ccy),
    rawType: row.rawType === undefined || row.rawType === null ? null : String(row.rawType),
    product: row.product === undefined || row.product === null ? null : String(row.product),
    stopLoss: nullableMoney(row.stopLossMinor),
    takeProfit: nullableMoney(row.takeProfitMinor),
    margin: nullableMoney(row.marginMinor),
    swap: nullableMoney(row.swapMinor),
    rollover: nullableMoney(row.rolloverMinor),
    openConversionRate: row.openConversionRate === undefined || row.openConversionRate === null ? null : String(row.openConversionRate),
    closeConversionRate: row.closeConversionRate === undefined || row.closeConversionRate === null ? null : String(row.closeConversionRate),
    closeOrigin: row.closeOrigin === undefined || row.closeOrigin === null ? null : String(row.closeOrigin),
    comment: row.comment === undefined || row.comment === null ? null : String(row.comment)
  };
}

function readCell(row: Record<string, string>, aliases: string[]): string {
  const keys = Object.keys(row);
  const normalizedAliases = aliases.map((alias) => normalize(alias)).filter(Boolean);
  const foundExact = keys.find((key) => normalizedAliases.includes(normalize(key)));
  if (foundExact) return row[foundExact] ?? '';
  const found = keys.find((key) => {
    const normalizedKey = normalize(key);
    return normalizedAliases.some((alias) => alias.length > 3 && (normalizedKey.startsWith(alias) || normalizedKey.includes(alias)));
  });
  return found ? row[found] ?? '' : '';
}

function cleanTicker(value: string | null | undefined): string {
  return String(value ?? '').trim().toUpperCase();
}

type XtbCashFingerprintInput = {
  rawType: string; ticker: string; instrumentName: string; time: Date; amountMinor: bigint;
  currency: string; comment: string; product: string;
};

export function xtbCashOperationFingerprint(input: XtbCashFingerprintInput): string {
  const identity = xtbCashIdentity({ ...input, time: input.time.toISOString(), amountMinor: input.amountMinor.toString() }, input.currency);
  return createHash('sha256').update(identity).digest('hex');
}

export function xtbCashOperationStableExternalId(fingerprint: string, occurrence: number): string {
  return `XTB:CASH:V2:${fingerprint}:${Math.max(1, Math.floor(occurrence))}`;
}

/**
 * Każdy wiersz prowizji trafia do dokładnie jednej transakcji tego samego tickera z ±60 s:
 * najpierw do tej, która ma najmniej przypisanych prowizji, potem do najbliższej w czasie, potem do wcześniejszej w raporcie.
 * Zlecenie zrealizowane w kilku częściach dostaje więc po jednej prowizji na część, a nie sumę wszystkich.
 */
export function assignXtbCommissions(trades: Array<{ ticker: string; time: Date; externalId: string }>, commissions: Array<{ ticker: string; time: Date; amountMinor: bigint }>): Map<string, bigint> {
  const sums = new Map<string, bigint>();
  const counts = new Map<string, number>();
  for (const c of commissions) {
    const candidates = trades
      .map((t, index) => ({ t, index, dt: Math.abs(c.time.getTime() - t.time.getTime()) }))
      .filter(({ t, dt }) => t.ticker === c.ticker && dt <= 60_000)
      .sort((a, b) => (counts.get(a.t.externalId) ?? 0) - (counts.get(b.t.externalId) ?? 0) || a.dt - b.dt || a.index - b.index);
    const target = candidates[0]?.t;
    if (!target) continue;
    sums.set(target.externalId, (sums.get(target.externalId) ?? 0n) + c.amountMinor);
    counts.set(target.externalId, (counts.get(target.externalId) ?? 0) + 1);
  }
  return sums;
}

export function isExternalCashFlow(operation: { type?: unknown; rawType?: unknown }): boolean {
  return ['DEPOSIT', 'IKE_DEPOSIT', 'IKZE_DEPOSIT', 'WITHDRAWAL'].includes(String(operation.type))
    || normalize(String(operation.rawType ?? '')).includes('subaccount transfer');
}

export function parseTradeFromXtbCashComment(comment: string, amountMinor: bigint): { quantity: string; priceMinor: bigint } | null {
  const trade = xtbTradeComment(comment);
  if (trade) {
    const { quantity } = trade;
    // Kwota rozliczenia jest w walucie rachunku. Cena po @ może być w USD/EUR.
    const quantityScaled = decimalToScaledQuantity(quantity);
    if (quantityScaled <= 0n) return null;
    const absoluteAmount = amountMinor < 0n ? -amountMinor : amountMinor;
    const priceMinor = (absoluteAmount * POSITION_QUANTITY_SCALE + quantityScaled / 2n) / quantityScaled;
    return priceMinor > 0n ? { quantity, priceMinor } : null;
  }
  // Bez ilości nie dzielimy kwoty w PLN przez cenę, która może być w USD.
  return null;
}

/** Końcówki dodane 2026-12-10 — wcześniej import zapisywał dla nich surowy ticker XTB jako symbol notowań. */
const XTB_SUFFIXES_ADDED_2026_12 = new Set(['DK', 'CH', 'SE', 'NO', 'FI', 'BE', 'PT', 'AT', 'CZ']);

/**
 * Czy symbol notowań instrumentu to pozostałość starej mapy (surowy ticker XTB z nieznaną wtedy końcówką, giełda = końcówka).
 * Ręcznie poprawiony symbol albo giełda, i końcówki znane od początku (US, PL…), zostają nietknięte.
 */
export function isStaleXtbProviderSymbol(current: { providerSymbol: string | null; exchange: string | null }, brokerTicker: string): boolean {
  const raw = brokerTicker.trim().toUpperCase();
  const suffix = raw.split('.')[1];
  if (!suffix || !XTB_SUFFIXES_ADDED_2026_12.has(suffix)) return false;
  return current.providerSymbol === raw && (current.exchange === null || current.exchange === suffix);
}

export function inferInstrumentType(ticker: string): InstrumentDto['type'] {
  const upper = ticker.toUpperCase();
  if (upper.includes('ETF') || upper.endsWith('.ETF')) return 'ETF';
  // Tylko sam symbol kryptowaluty (BTC, ETH, BTCUSD…), nie każdy ticker zawierający te litery.
  if (/^(BTC|ETH)(USD|EUR|PLN)?(\.|$)/.test(upper)) return 'CRYPTO';
  return 'STOCK';
}

function buildAllocation(positions: PortfolioPositionDto[], keySelector: (position: PortfolioPositionDto) => string) {
  const map = new Map<string, bigint>();
  for (const position of positions.filter((p) => p.status === 'OPEN')) {
    const key = keySelector(position);
    map.set(key, (map.get(key) ?? 0n) + BigInt(position.value.amountMinor));
  }
  const total = sumBigInt(Array.from(map.values()));
  return Array.from(map.entries())
    .sort(([, a], [, b]) => Number(b - a))
    .map(([key, value]) => ({ key, valueMinor: value.toString(), sharePct: total === 0n ? 0 : Number(value) / Number(total) * 100 }));
}

/** Pierwszy dzień miesiąca sprzed `monthsAgo` miesięcy, licząc od dzisiejszego dnia w Polsce. */
function monthStart(monthsAgo: number): Date {
  const today = normalizeDate(warsawToday());
  return new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - monthsAgo, 1));
}

/** Przelew między własnymi kontami: nie jest ani przychodem, ani wydatkiem (np. wpłata na oszczędności, spłata karty). */
function isOwnTransfer(tx: { type: string; isInternalTransfer: boolean }): boolean {
  return tx.isInternalTransfer || tx.type === 'TRANSFER';
}

function buildMonthlySeries(items: Array<{ date: Date; amount: bigint }>, months: number) {
  const ordered: Array<{ month: string; incomeMinor: string; expenseMinor: string; cashflowMinor: string }> = [];
  for (let i = months - 1; i >= 0; i--) {
    const date = monthStart(i);
    const key = `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
    let income = 0n;
    let expense = 0n;
    for (const item of items) {
      const itemKey = `${item.date.getFullYear()}-${String(item.date.getMonth() + 1).padStart(2, '0')}`;
      if (itemKey !== key) continue;
      if (item.amount > 0n) income += item.amount;
      if (item.amount < 0n) expense += item.amount;
    }
    ordered.push({ month: key, incomeMinor: income.toString(), expenseMinor: expense.toString(), cashflowMinor: (income + expense).toString() });
  }
  return ordered;
}

function resolveDashboardDateRange(settings: DashboardSettingsDto, now = new Date()): { from: Date | null; to: Date | null; months: number } {
  const safeMonths = (value: unknown, fallback: number): number => {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? Math.max(1, Math.min(120, Math.trunc(parsed))) : fallback;
  };
  if (settings.mode === 'RANGE') {
    const from = settings.dateFrom ? new Date(`${settings.dateFrom.slice(0, 10)}T00:00:00.000`) : null;
    const to = settings.dateTo ? new Date(`${settings.dateTo.slice(0, 10)}T23:59:59.999`) : now;
    // Seria miesięcy kończy się na bieżącym miesiącu, więc musi sięgać od dziś aż do początku zakresu.
    const months = safeMonths(from && !Number.isNaN(from.getTime())
      ? monthDistanceInclusive(from, now)
      : monthDistanceInclusive(to, now) + safeMonths(settings.months, 12) - 1, 12);
    return { from: from && !Number.isNaN(from.getTime()) ? from : null, to, months };
  }
  if (settings.mode === 'ALL') return { from: null, to: now, months: 120 };
  const months = safeMonths(settings.months, 12);
  return { from: monthStart(months - 1), to: now, months };
}

function monthDistanceInclusive(from: Date, to: Date): number {
  return (to.getFullYear() - from.getFullYear()) * 12 + (to.getMonth() - from.getMonth()) + 1;
}

function buildNetWorthSeries(monthlySeries: Array<{ month: string; incomeMinor: string; expenseMinor: string; cashflowMinor: string }>, currentNetWorth: bigint) {
  const output = monthlySeries.map((row) => ({ ...row, netWorthMinor: currentNetWorth.toString() }));
  let runningNetWorth = currentNetWorth;
  for (let i = output.length - 1; i >= 0; i--) {
    output[i] = { ...output[i]!, netWorthMinor: runningNetWorth.toString() };
    runningNetWorth -= BigInt(output[i]!.cashflowMinor);
  }
  return output;
}

function normalizeDate(iso: string): Date {
  const d = new Date(iso);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

function parseDateFallback(value: string): Date {
  const cleaned = value.trim();
  const direct = new Date(cleaned);
  if (!Number.isNaN(direct.getTime())) return direct;
  const m = cleaned.match(/^(\d{1,2})[.\-/](\d{1,2})[.\-/](\d{4})/);
  if (m) return new Date(Date.UTC(Number(m[3]), Number(m[2]) - 1, Number(m[1])));
  throw new Error(`nieprawidlowa data: ${value}`);
}

function parseMoneyMinor(value: string, decimals: number): bigint {
  const normalized = value.replace(/\s/g, '').replace(',', '.').replace(/[^0-9.-]/g, '');
  if (!normalized || normalized === '-' || normalized === '.') return 0n;
  const [whole, fraction = ''] = normalized.split('.');
  const sign = whole?.startsWith('-') ? -1n : 1n;
  const intPart = BigInt((whole ?? '0').replace('-', '') || '0');
  const frac = BigInt((fraction + '0'.repeat(decimals)).slice(0, decimals));
  return sign * (intPart * 10n ** BigInt(decimals) + frac);
}

const minorOrNull = (value: string | null): bigint | null => value === null ? null : BigInt(value);

function parseDecimalText(value: string): string {
  return value.replace(/\s/g, '').replace(',', '.').replace(/[^0-9.-]/g, '');
}

function multiplyDecimalByMinor(quantity: string, priceMinor: bigint): bigint {
  const normalized = parseDecimalText(quantity);
  if (!normalized || normalized === '-' || normalized === '.') return 0n;
  const negative = normalized.startsWith('-');
  const unsigned = normalized.replace('-', '');
  const [whole = '0', fraction = ''] = unsigned.split('.');
  const scale = 1_000_000n;
  const scaled = BigInt(whole || '0') * scale + BigInt((fraction + '0'.repeat(6)).slice(0, 6));
  const value = scaled * priceMinor / scale;
  return negative ? -value : value;
}

function normalize(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

function dateOnly(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function formatMinorForQuality(amountMinor: bigint, currency: string): string {
  const sign = amountMinor < 0n ? '-' : '';
  const value = amountMinor < 0n ? -amountMinor : amountMinor;
  const whole = value / 100n;
  const cents = String(value % 100n).padStart(2, '0');
  return `${sign}${whole.toString()},${cents} ${currency}`;
}

function severityWeight(severity: DataQualityIssueDto['severity']): number {
  if (severity === 'CRITICAL') return 3;
  if (severity === 'WARNING') return 2;
  return 1;
}

function cleanDataQualityIssue(issue: DataQualityIssueDto): DataQualityIssueDto {
  const copy = DATA_QUALITY_COPY[issue.id];
  return {
    ...issue,
    title: copy?.title ?? repairQualityText(issue.title),
    description: copy?.description ?? repairQualityText(issue.description),
    items: (issue.items ?? []).map((item) => ({
      ...item,
      label: repairQualityText(item.label),
      details: repairQualityText(item.details)
    }))
  };
}

const DATA_QUALITY_COPY: Record<string, { title: string; description: string }> = {
  'uncategorized-transactions': {
    title: 'Transakcje bez kategorii',
    description: 'Te operacje nie trafią poprawnie do budżetów i raportów kategorii.'
  },
  'missing-counterparty': {
    title: 'Transakcje bez odbiorcy / nadawcy',
    description: 'Brak odbiorcy osłabia automatyczne reguły kategoryzacji i wyszukiwanie.'
  },
  'possible-duplicates': {
    title: 'Możliwe duplikaty transakcji',
    description: 'Operacje mają tę samą datę, konto, kwotę i podobny opis. Warto je przejrzeć po importach.'
  },
  'missing-market-prices': {
    title: 'Otwarte pozycje bez ceny rynkowej',
    description: 'Bez aktualnej ceny wartość portfela, wynik i dashboard mogą być zaniżone albo liczone po koszcie zakupu.'
  },
  'stale-market-prices': {
    title: 'Nieaktualne ceny rynkowe',
    description: 'Pozycje mają notowania starsze niż 14 dni.'
  },
  'missing-provider-symbol': {
    title: 'Tickery bez symbolu dostawcy',
    description: 'Dla tych instrumentów pobieranie cen może się nie udać.'
  },
  'bonds-without-rates': {
    title: 'Obligacje bez rozpoznanych stawek',
    description: 'Wycena takich obligacji będzie szacunkowa albo zerowa.'
  },
  'unknown-account-currencies': {
    title: 'Nietypowe waluty kont',
    description: 'Sprawdź, czy waluty są prawidłowe. Nietypowe waluty mogą nie mieć automatycznego przeliczenia.'
  },
  'disabled-categorization-rules': {
    title: 'Wyłączone reguły kategoryzacji',
    description: 'To może być celowe, ale warto okresowo przejrzeć wyłączone reguły.'
  }
};

function repairQualityText(value?: string | null): string {
  return repairMojibakePolish(value ?? '');
}

function findDuplicateTransactionGroups(rows: AnyRow[]): Array<{ id: string; label: string; details: string; count: number }> {
  const groups = new Map<string, AnyRow[]>();
  for (const row of rows) {
    const bookingDate = row.bookingDate as Date;
    const title = String(row.transactionTitle || row.description || '').trim().toLowerCase();
    const counterparty = String(row.counterpartyName || '').trim().toLowerCase();
    const amountMinor = String(row.amountMinor || '0');
    const accountId = String(row.accountId || '');
    const key = [
      dateOnly(bookingDate),
      accountId,
      amountMinor,
      counterparty || title
    ].join('|');
    const group = groups.get(key) ?? [];
    group.push(row);
    groups.set(key, group);
  }
  return Array.from(groups.entries())
    .filter(([, group]) => group.length > 1)
    .map(([key, group]) => {
      const first = group[0]!;
      const label = String(first.counterpartyName || first.transactionTitle || first.description || 'Duplikat');
      const details = `${dateOnly(first.bookingDate as Date)}  ${formatMinorForQuality(BigInt(String(first.amountMinor || '0')), String(first.currency || PLN))}`;
      return {
        id: createHash('sha256').update(key).digest('hex'),
        label,
        details,
        count: group.length
      };
    })
    .sort((a, b) => b.count - a.count);
}

function daysBetween(a: Date, b: Date): number {
  return Math.max(0, Math.floor((Date.UTC(b.getFullYear(), b.getMonth(), b.getDate()) - Date.UTC(a.getFullYear(), a.getMonth(), a.getDate())) / 86400000));
}

function addYears(date: Date, years: number): Date {
  const out = new Date(date);
  out.setFullYear(out.getFullYear() + years);
  return out;
}

function addMonths(date: Date, months: number): Date {
  const out = new Date(date);
  out.setMonth(out.getMonth() + months);
  return out;
}

function calculateCapitalizedBondValuation(nominal: bigint, purchaseDate: Date, maturityDate: Date, valuationDate: Date, annualRatesBps: number[]): { currentValue: bigint; projectedRedemptionValue: bigint; currentRateBps: number } {
  let currentPrincipal = nominal;
  let currentValue = nominal;
  let periodEndValue = nominal;
  let currentRateBps = annualRatesBps[0] ?? 0;
  const totalYears = Math.max(1, Math.ceil(daysBetween(purchaseDate, maturityDate) / 365));
  const effectiveDate = valuationDate > maturityDate ? maturityDate : valuationDate;
  for (let period = 0; period < totalYears; period++) {
    const periodStart = addYears(purchaseDate, period);
    const periodEnd = period === totalYears - 1 ? maturityDate : addYears(purchaseDate, period + 1);
    const rateBps = annualRatesBps[period] ?? annualRatesBps[annualRatesBps.length - 1] ?? 0;
    const fullInterest = currentPrincipal * BigInt(rateBps) / 10000n;
    if (effectiveDate >= periodEnd) {
      currentPrincipal += fullInterest;
      currentValue = currentPrincipal;
      periodEndValue = currentPrincipal;
      currentRateBps = rateBps;
    } else if (effectiveDate > periodStart) {
      const elapsed = daysBetween(periodStart, effectiveDate);
      const total = Math.max(1, daysBetween(periodStart, periodEnd));
      const partialInterest = currentPrincipal * BigInt(rateBps) * BigInt(elapsed) / BigInt(total * 10000);
      currentValue = currentPrincipal + partialInterest;
      periodEndValue = currentPrincipal + fullInterest;
      currentRateBps = rateBps;
      break;
    } else {
      periodEndValue = currentPrincipal + fullInterest;
      currentRateBps = rateBps;
      break;
    }
  }
  return { currentValue, projectedRedemptionValue: periodEndValue, currentRateBps };
}

function sameBondPeriods(stored: unknown, next: BondPeriod[]): boolean {
  if (!Array.isArray(stored) || stored.length !== next.length) return false;
  return next.every((period, index) => {
    const row = stored[index] as AnyRow;
    return Number(row.periodIndex) === period.periodIndex && Number(row.rateBps) === period.rateBps && Boolean(row.isProjected) === period.isProjected
      && (row.startDate as Date).getTime() === period.startDate.getTime() && (row.endDate as Date).getTime() === period.endDate.getTime();
  });
}

/** Czy bieżący okres nie ma jeszcze ogłoszonej stawki albo stawki pochodzą z dawnej, błędnej tabeli w programie. */
export function needsBondRates(row: AnyRow, now: Date): boolean {
  const type = String(row.type), periods = Array.isArray(row.periods) ? row.periods as AnyRow[] : [];
  if (type === 'TOS' || Boolean(row.isRedeemed)) return false;
  const current = periods.find((period) => Number(period.periodIndex) === bondPeriodIndexAt(type, row.purchaseDate as Date, now));
  return !current || Boolean(current.isProjected) || hasLegacyRates(row, periods);
}

/** Dawne wersje zapisywały jako pewne: okresy roczne dla obligacji miesięcznych oraz zgadywane stawki od drugiego roku. */
function hasLegacyRates(row: AnyRow, periods: AnyRow[]): boolean {
  const type = String(row.type), first = periods[0], second = periods[1];
  if (!first) return true;
  const expectedEnd = addBondMonths(row.purchaseDate as Date, bondTerms(type).monthsPerPeriod);
  if (Math.abs((first.endDate as Date).getTime() - expectedEnd.getTime()) > 5 * 86_400_000) return true;
  if ((type !== 'EDO' && type !== 'COI') || !second || Boolean(second.isProjected)) return false;
  if (String(row.seriesCode).trim().toUpperCase() === 'EDO0334') return false;
  const guess = Number(row.firstPeriodRateBps ?? 0) + Number(row.marginBps ?? 0);
  return Number(second.rateBps) === guess || Number(second.rateBps) === Number(first.rateBps);
}

async function resolveBondInterestPeriods(row: AnyRow, keepStored: boolean): Promise<BondPeriod[]> {
  const purchaseDate = row.purchaseDate as Date;
  const seriesCode = String(row.seriesCode ?? '').trim().toUpperCase();
  const type = String(row.type ?? '');
  const confirmed = type === 'TOS' ? 3 : Math.max(1, knownBondAnnualRatesBps(seriesCode).length);
  const estimate = (): BondPeriod[] => buildBondPeriods(type, purchaseDate, bondAnnualRatesBps(seriesCode, type, Number(row.firstPeriodRateBps ?? 0)).slice(0, confirmed));
  if (type === 'TOS') return estimate();
  const published = (await publishedBondRates()).get(seriesCode);
  if (published) return buildBondPeriods(type, purchaseDate, published);
  const stored = Array.isArray(row.periods) ? row.periods as AnyRow[] : [];
  return keepStored && stored.length > 0 && !hasLegacyRates(row, stored) ? [] : estimate();
}

export function bondAnnualRatesBps(seriesCode: string, type: string, firstPeriodRateBps: number): number[] {
  const years = bondYearsByType(type);
  const firstRate = Math.max(0, firstPeriodRateBps);
  if (type === 'TOS') return Array.from({ length: years }, () => firstRate);
  const knownRates = knownBondAnnualRatesBps(seriesCode);
  if (knownRates.length > 0) return knownRates;
  // Następne stawki zależą od inflacji albo stopy NBP i ogłasza je ministerstwo; nie zgadujemy ich z marży.
  return [firstRate];
}

/** Stawki na wypadek braku internetu; źródło: plik MF na dane.gov.pl, odczyt 2026-12-22. */
function knownBondAnnualRatesBps(seriesCode: string): number[] {
  const knownRates: Record<string, number[]> = {
    EDO0633: [725, 365, 555, 445],
    EDO0234: [680, 620, 390],
    EDO0334: [680, 680, 370]
  };
  return knownRates[seriesCode.trim().toUpperCase()] ?? [];
}

function bondYearsByType(type: string): number {
  if (type === 'EDO') return 10;
  if (type === 'COI') return 4;
  if (type === 'TOS') return 3;
  if (type === 'DOR') return 2;
  return 1;
}

function maxBigInt(a: bigint, b: bigint): bigint {
  return a > b ? a : b;
}

export function calculateIrregularSavingValue(amountMinor: bigint, contributionDate: string | Date, annualRateBps: number, now = new Date()): bigint {
  const start = contributionDate instanceof Date ? contributionDate : new Date(contributionDate);
  if (!Number.isFinite(start.getTime()) || start >= now || annualRateBps <= 0) return amountMinor;
  const days = Math.max(0, (now.getTime() - start.getTime()) / 86_400_000);
  const factor = Math.pow(1 + annualRateBps / 10_000, days / 365.25);
  return BigInt(Math.round(Number(amountMinor) * factor));
}

export function calculateDepositValuation(principal: bigint, months: number, annualRateBps: number, capitalization: BankDepositDto['capitalization'], includeBelkaTax: boolean): { value: bigint; interest: bigint; tax: bigint } {
  const periodMonths = capitalization === 'MONTHLY' ? 1 : capitalization === 'QUARTERLY' ? 3 : capitalization === 'YEARLY' ? 12 : months;
  const periods = Math.max(1, Math.ceil(months / periodMonths));
  let value = principal;
  let totalTax = 0n;
  for (let i = 0; i < periods; i++) {
    const remainingMonths = Math.max(0, months - i * periodMonths);
    const effectiveMonths = Math.min(periodMonths, remainingMonths || periodMonths);
    const grossInterest = value * BigInt(annualRateBps) * BigInt(effectiveMonths) / 120000n;
    const tax = includeBelkaTax ? grossInterest * BigInt(BELKA_TAX_BPS) / 10000n : 0n;
    totalTax += tax;
    value += grossInterest - tax;
  }
  return { value, interest: value - principal, tax: totalTax };
}

/** Odsetki netto narosłe do dziś: pełne okresy kapitalizacji i dni bieżącego okresu; od dnia zakończenia cała kwota. */
export function calculateDepositInterestToDate(deposit: { principal: bigint; startDate: Date; months: number; annualRateBps: number; capitalization: BankDepositDto['capitalization']; includeBelkaTax: boolean }, now = new Date()): bigint {
  const { principal, startDate, months, annualRateBps, capitalization, includeBelkaTax } = deposit;
  const today = calendarDay(now);
  if (today <= calendarDay(startDate)) return 0n;
  if (today >= calendarDay(addMonths(startDate, months))) return calculateDepositValuation(principal, months, annualRateBps, capitalization, includeBelkaTax).interest;
  const periodMonths = capitalization === 'MONTHLY' ? 1 : capitalization === 'QUARTERLY' ? 3 : capitalization === 'YEARLY' ? 12 : months;
  let fullMonths = 0;
  while (today >= calendarDay(addMonths(startDate, fullMonths + periodMonths))) fullMonths += periodMonths;
  const capitalized = fullMonths > 0 ? calculateDepositValuation(principal, fullMonths, annualRateBps, capitalization, includeBelkaTax).value : principal;
  const currentMonths = Math.min(periodMonths, months - fullMonths);
  const periodStart = calendarDay(addMonths(startDate, fullMonths));
  const periodDays = calendarDay(addMonths(startDate, fullMonths + currentMonths)) - periodStart;
  const gross = capitalized * BigInt(annualRateBps) * BigInt(currentMonths) * BigInt(today - periodStart) / (120000n * BigInt(periodDays));
  const tax = includeBelkaTax ? gross * BigInt(BELKA_TAX_BPS) / 10000n : 0n;
  return capitalized - principal + gross - tax;
}

/** Numer dnia w kalendarzu użytkownika; zmiana czasu nie dodaje ani nie gubi dnia. */
function calendarDay(date: Date): number {
  return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86_400_000;
}

function sumBigInt(values: bigint[]): bigint {
  return values.reduce((sum, value) => sum + value, 0n);
}

function chunks<T>(values: readonly T[], size: number): T[][] {
  const result: T[][] = [];
  const safeSize = Math.max(1, Math.floor(size));
  for (let index = 0; index < values.length; index += safeSize) {
    result.push(values.slice(index, index + safeSize));
  }
  return result;
}

export function calculateDashboardNetWorth(cash: bigint, portfolioCardValue: bigint, bondsValue: bigint, depositsValue: bigint): bigint {
  return cash + portfolioCardValue + bondsValue + depositsValue;
}

async function fetchLatestStooqQuote(symbol: string): Promise<{ closeMinor: bigint; previousCloseMinor?: bigint | null; date: Date } | null> {
  const url = `https://stooq.pl/q/l/?s=${encodeURIComponent(symbol.toLowerCase())}&f=sd2t2c&h&e=csv`;
  const response = await fetchMarketResponse(url);
  if (!response.ok) throw new Error(`Stooq HTTP ${response.status}`);
  const text = await response.text();
  const lines = text.trim().split(/\r?\n/);
  if (lines.length < 2) return null;
  const header = splitCsvLine(lines[0]!).map((value) => value.trim().toLowerCase());
  const values = splitCsvLine(lines[1]!);
  const closeIndex = header.findIndex((h) => h === 'close');
  const dateIndex = header.findIndex((h) => h === 'date');
  if (closeIndex < 0 || dateIndex < 0) return null;
  const closeRaw = values[closeIndex]?.trim();
  const dateRaw = values[dateIndex]?.trim();
  if (!closeRaw || !dateRaw || closeRaw.toUpperCase() === 'N/D') return null;
  const closeMinor = parseMoneyMinor(closeRaw, 2);
  const date = parseDateFallback(dateRaw);
  const previousCloseMinor = await fetchPreviousStooqClose(symbol, date);
  return { closeMinor, previousCloseMinor, date };
}

async function fetchPreviousStooqClose(symbol: string, latestDate: Date): Promise<bigint | null> {
  const end = new Date(latestDate);
  const start = new Date(latestDate);
  start.setUTCDate(start.getUTCDate() - 21);
  const ymd = (date: Date): string => `${date.getUTCFullYear()}${String(date.getUTCMonth() + 1).padStart(2, '0')}${String(date.getUTCDate()).padStart(2, '0')}`;
  const url = `https://stooq.pl/q/d/l/?s=${encodeURIComponent(symbol.toLowerCase())}&d1=${ymd(start)}&d2=${ymd(end)}&i=d`;
  try {
    const response = await fetchMarketResponse(url);
    if (!response.ok) return null;
    const text = await response.text();
    const rows = text.trim().split(/\r?\n/).slice(1)
      .map((line) => splitCsvLine(line))
      .filter((row) => row.length >= 5 && row[4] && row[4].toUpperCase() !== 'N/D');
    if (rows.length < 2) return null;
    const previous = rows[rows.length - 2]?.[4];
    return previous ? parseMoneyMinor(previous, 2) : null;
  } catch {
    return null;
  }
}

export function marketRefreshErrorMessage(error: unknown): string {
  const message = error instanceof Error ? error.message.trim() : '';
  if (!message) return 'Nie udało się odświeżyć ceny. Spróbuj ponownie za chwilę.';
  if (message.startsWith('Dostawca danych ') || message.startsWith('Błędny ticker') || message.startsWith('Nie udało się pobrać danych')) {
    return message.slice(0, 300);
  }
  const providerHttp = message.match(/^([A-Za-zĄĆĘŁŃÓŚŹŻąćęłńóśźż ]+) HTTP (\d{3})$/);
  if (providerHttp) return `Nie udało się pobrać danych z ${providerHttp[1]!.trim()} (błąd ${providerHttp[2]}).`;
  return 'Nie udało się odświeżyć ceny. Spróbuj ponownie za chwilę.';
}

async function fetchLatestYahooQuote(symbol: string): Promise<{ closeMinor: bigint; previousCloseMinor?: bigint | null; previousCloseDate?: Date | null; date: Date; currency: string; unitNormalized: boolean } | null> {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=5d&interval=1d`;
  const response = await fetchMarketResponse(url, { headers: { 'user-agent': 'Mozilla/5.0' } });
  if (!response.ok) throw new Error(response.status === 404 ? 'Błędny ticker - uzupełnij ticker z Yahoo Finance' : `Nie udało się pobrać danych z Yahoo Finance (HTTP ${response.status})`);
  const data = await response.json() as {
    chart?: {
      result?: Array<{
        meta?: { regularMarketPrice?: number; previousClose?: number; currency?: string; regularMarketTime?: number };
        timestamp?: number[];
        indicators?: { quote?: Array<{ close?: Array<number | null> }> };
      }>;
      error?: { description?: string };
    };
  };
  const result = data.chart?.result?.[0];
  if (!result) return null;
  const closes = result.indicators?.quote?.[0]?.close ?? [];
  const latestClose = [...closes].reverse().find((value): value is number => typeof value === 'number' && Number.isFinite(value));
  const price = typeof result.meta?.regularMarketPrice === 'number' && Number.isFinite(result.meta.regularMarketPrice) && result.meta.regularMarketPrice > 0
    ? result.meta.regularMarketPrice
    : latestClose;
  if (typeof price !== 'number' || !Number.isFinite(price) || price <= 0) return null;
  const unit = quoteCurrencyUnit(result.meta?.currency);
  const previousCloseMinor = typeof result.meta?.previousClose === 'number' && Number.isFinite(result.meta.previousClose) && result.meta.previousClose > 0 ? BigInt(Math.round(result.meta.previousClose * 100 / unit.divisor)) : null;
  const timestamp = result.meta?.regularMarketTime ?? result.timestamp?.[result.timestamp.length - 1];
  const date = timestamp ? new Date(timestamp * 1000) : new Date();
  const latestDay = date.toISOString().slice(0, 10);
  const previousTimestamp = [...(result.timestamp ?? [])].map((value, index) => ({ value, close: closes[index] }))
    .filter((item) => typeof item.value === 'number' && typeof item.close === 'number' && new Date(item.value * 1000).toISOString().slice(0, 10) < latestDay).at(-1)?.value;
  const previousCloseDate = previousTimestamp ? new Date(`${new Date(previousTimestamp * 1000).toISOString().slice(0, 10)}T00:00:00Z`) : null;
  return { closeMinor: BigInt(Math.round(price * 100 / unit.divisor)), previousCloseMinor, previousCloseDate, date, currency: unit.currency, unitNormalized: unit.divisor!==1 };
}

let biznesRadarCatalogPromise: Promise<BiznesRadarSymbol[]> | null = null;
type BiznesRadarSymbol = { shortName: string; ut: string; source?: string };

async function fetchLatestBiznesRadarQuote(symbol: string): Promise<{ closeMinor: bigint; previousCloseMinor?: bigint | null; date: Date } | null> {
  const normalized = symbol.trim().toUpperCase();
  if (!normalized) return null;
  const slug = await resolveBiznesRadarSlug(normalized);
  if (!slug) return null;
  const url = `https://www.biznesradar.pl/notowania/${encodeURIComponent(slug)}`;
  const response = await fetchMarketResponse(url, { headers: { 'user-agent': 'Mozilla/5.0' } });
  if (!response.ok) throw new Error(`BiznesRadar HTTP ${response.status}`);
  return parseBiznesRadarQuoteHtml(await response.text());
}

export function parseBiznesRadarQuoteHtml(html: string): { closeMinor: bigint; previousCloseMinor?: bigint | null; date: Date } | null {
  const text = html
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/\s+/g, ' ');
  const course = html.match(/Kurs:\s*([0-9]+(?:[,.][0-9]+)?)/i)?.[1]
     || text.match(/\bKurs\s*:?\s*([0-9]+(?:[,.][0-9]+)?)/i)?.[1];
  if (!course) return null;
  const previousClose = text.match(/Zmiana\s*1d:\s*[+-]?[0-9]+(?:[,.][0-9]+)?\s*\([+-]?[0-9]+(?:[,.][0-9]+)?%\)\s*([0-9]+(?:[,.][0-9]+)?)/i)?.[1];
  const quoteDate = html.match(/class=["'][^"']*q_ch_date[^"']*["'][^>]*datetime=["']([^"']+)["']/i)?.[1];
  const parsedDate = quoteDate ? new Date(quoteDate) : new Date();
  return {
    closeMinor: parseQuoteMinor(course, 2),
    previousCloseMinor: previousClose ? parseQuoteMinor(previousClose, 2) : null,
    date: Number.isNaN(parsedDate.getTime()) ? new Date() : parsedDate
  };
}

function parseQuoteMinor(value: string, decimals: number): bigint {
  const normalized = value.replace(/\s/g, '').replace(',', '.').replace(/[^0-9.-]/g, '');
  if (!normalized || normalized === '-' || normalized === '.') return 0n;
  const negative = normalized.startsWith('-');
  const [whole = '0', fraction = ''] = normalized.replace('-', '').split('.');
  const scale = 10n ** BigInt(decimals);
  const padded = `${fraction}${'0'.repeat(decimals + 1)}`;
  const baseFraction = BigInt(padded.slice(0, decimals) || '0');
  const rounded = BigInt(whole || '0') * scale + baseFraction + (Number(padded[decimals] ?? '0') >= 5 ? 1n : 0n);
  return negative ? -rounded : rounded;
}

async function resolveBiznesRadarSlug(symbol: string): Promise<string | null> {
  return findBiznesRadarSlug(await biznesRadarSymbolCatalog(), symbol);
}

export function findBiznesRadarSlug(catalog: BiznesRadarSymbol[], symbol: string): string | null {
  const normalized = symbol.trim().toUpperCase();
  const match = catalog.find((item) => item.shortName === normalized)
    ?? catalog.find((item) => item.ut === normalized);
  return match?.ut ?? null;
}

async function biznesRadarSymbolCatalog(): Promise<BiznesRadarSymbol[]> {
  if (!biznesRadarCatalogPromise) {
    biznesRadarCatalogPromise = fetchMarketResponse('https://www.biznesradar.pl/service-data-js/8', { headers: { 'user-agent': 'Mozilla/5.0' } })
      .then(async (response) => {
        if (!response.ok) throw new Error(`BiznesRadar katalog HTTP ${response.status}`);
        return parseBiznesRadarSymbolCatalog(await response.text());
      })
      .catch((error) => {
        biznesRadarCatalogPromise = null;
        throw error;
      });
  }
  return biznesRadarCatalogPromise;
}

export function parseBiznesRadarSymbolCatalog(script: string): BiznesRadarSymbol[] {
  const start = script.indexOf('[');
  const end = script.lastIndexOf(']');
  if (start < 0 || end <= start) return [];
  try {
    const rows = JSON.parse(script.slice(start, end + 1)) as Array<Record<string, unknown>>;
    return rows.flatMap((row) => {
      const shortName = typeof row.shortName === 'string' ? row.shortName.trim().toUpperCase() : '';
      const ut = typeof row.ut === 'string' ? row.ut.trim().toUpperCase() : '';
      return shortName && ut ? [{ shortName, ut, source: typeof row.source === 'string' ? row.source : undefined }] : [];
    });
  } catch {
    return [];
  }
}

export function biznesRadarSymbolCandidates(input: { ticker: string; providerSymbol: string | null; allowEquities?: boolean }): string[] {
  const candidates = new Set<string>();
  const add = (value?: string | null): void => {
    const cleaned = value?.trim().toUpperCase();
    if (cleaned && /^[A-Z0-9.^_-]{1,50}$/.test(cleaned) && (input.allowEquities || cleaned.endsWith('.TFI'))) candidates.add(cleaned);
  };
  add(input.providerSymbol);
  add(input.ticker);
  return Array.from(candidates);
}

function hasUsableProviderSymbol(instrument: AnyRow): boolean {
  const providerSymbol = String(instrument.providerSymbol ?? '').trim().toUpperCase();
  const ticker = String(instrument.ticker ?? '').trim().toUpperCase();
  if (providerSymbol) return true;
  const quotes = instrument.quotes as AnyRow[] | undefined;
  if (quotes?.[0]) return true;
  if (!ticker) return false;
  if (/\.(PL|WA|US|DE|TFI)$/.test(ticker)) return true;
  return biznesRadarSymbolCandidates({ ticker, providerSymbol: null }).length > 0;
}

function parsePolishBiznesRadarDate(value: string): Date | null {
  const match = value.match(/([0-9]{1,2})\s+([a-z]{3,})\s+([0-9]{1,2}):([0-9]{2})/i);
  if (!match) return null;
  const months: Record<string, number> = { sty: 0, lut: 1, mar: 2, kwi: 3, maj: 4, cze: 5, lip: 6, sie: 7, wrz: 8, paz: 9, paź: 9, lis: 10, gru: 11 };
  const month = months[match[2]!.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').slice(0, 3)];
  if (month === undefined) return null;
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), month, Number(match[1]), Number(match[3]), Number(match[4])));
}

function normalizeQuoteProvider(value: unknown): InstrumentDto['quoteProvider'] {
  return value === 'YAHOO' || value === 'STOOQ' || value === 'BIZNESRADAR' || value === 'MANUAL' ? value : 'AUTO';
}

function quoteProviderLabel(value: InstrumentDto['quoteProvider']): string {
  if (value === 'YAHOO') return 'Yahoo Finance';
  if (value === 'STOOQ') return 'Stooq';
  if (value === 'BIZNESRADAR') return 'BiznesRadar';
  if (value === 'MANUAL') return 'ręcznym';
  return 'automatycznym';
}

export function stooqSymbolCandidates(input: { ticker: string; exchange: string | null; providerSymbol: string | null; allowUs?: boolean }): string[] {
  const ticker = input.ticker.trim().toLowerCase();
  const provider = input.providerSymbol?.trim().toLowerCase() || ticker;
  if (!input.allowUs && (input.exchange === 'USA' || ticker.endsWith('.us') || provider.endsWith('.us'))) return [];
  const candidates = new Set<string>();
  const add = (value?: string | null): void => {
    const cleaned = value?.trim().toLowerCase();
    if (cleaned) candidates.add(cleaned);
  };

  add(provider);
  if (provider.endsWith('.wa')) add(`${provider.slice(0, -3)}.pl`);
  if (ticker.endsWith('.wa')) add(`${ticker.slice(0, -3)}.pl`);
  if (ticker.endsWith('.pl')) add(ticker);
  if (ticker.endsWith('.us') || ticker.endsWith('.de')) add(ticker);

  if (input.exchange === 'GPW') {
    add(`${ticker}.pl`);
    add(ticker);
  } else if (input.exchange === 'USA') {
    add(`${ticker}.us`);
    add(ticker);
  } else if (input.exchange === 'XETRA') {
    add(`${ticker}.de`);
    add(ticker);
  }

  if (!ticker.includes('.')) {
    add(`${ticker}.pl`);
    add(`${ticker}.us`);
    add(`${ticker}.de`);
  }

  add(ticker);
  return Array.from(candidates);
}

export function yahooSymbolCandidates(input: { ticker: string; exchange: string | null; providerSymbol: string | null }): string[] {
  return sharedYahooSymbolCandidates(input);
}

function splitCsvLine(line: string): string[] {
  const out: string[] = [];
  let current = '';
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (quoted && line[i + 1] === '"') { current += '"'; i++; }
      else quoted = !quoted;
    } else if (ch === ',' && !quoted) {
      out.push(current);
      current = '';
    } else {
      current += ch;
    }
  }
  out.push(current);
  return out;
}

function defaultIndexation(type: string): 'NONE' | 'CPI' | 'REFERENCE_RATE' {
  if (type === 'COI' || type === 'EDO') return 'CPI';
  if (type === 'ROR' || type === 'DOR') return 'REFERENCE_RATE';
  return 'NONE';
}

function defaultInterestHandling(type: string): 'PAYOUT' | 'CAPITALIZED' {
  return type === 'EDO' || type === 'TOS' ? 'CAPITALIZED' : 'PAYOUT';
}

function defaultPayout(type: string): 'AT_MATURITY' | 'MONTHLY' | 'ANNUAL' {
  if (type === 'ROR') return 'MONTHLY';
  if (type === 'COI' || type === 'EDO') return 'ANNUAL';
  return 'AT_MATURITY';
}
