import { cloneElement, lazy, Suspense, useCallback, useDeferredValue, useEffect, useMemo, useState } from 'react';
import { calculateCurrentPortfolioMetrics, calculatePortfolioSnapshotMetrics } from '@shared/portfolioMetrics';
import { QuoteIntegrityPanel } from './features/portfolio/QuoteIntegrityPanel';
import { PortfolioTaxPanel } from './features/portfolio/PortfolioTaxPanel';
import {
  Alert,
  Box,
  Button,
  Container,
  CssBaseline,
  Stack,
  ThemeProvider,
  Typography
} from '@mui/material';
import { useRef } from 'react';
import { effectiveOwnerFilter } from '@shared/accountOwnership';
import Drawer from '@mui/material/Drawer';
import useMediaQuery from '@mui/material/useMediaQuery';
import type {
  AccountDto,
  BackupDto,
  QuoteProviderDto,
  TransactionTypeDto
} from '@shared/contracts';
import { trpc } from './trpc';
import { darkTheme, lightTheme } from './theme';
import { formatDateISO, formatDateShort, formatMoney, formatMoneyMinor } from './lib/format';
import { moneyPlnMinor, savingPlnMinor } from './lib/pln';
import { FxNotice } from './ui/FxNotice';
import { fileToText } from './lib/files';
import { escapeHtml } from './lib/export';
import { Chart } from './ui/Chart';
import { ErrorBoundary } from './ui/ErrorBoundary';
import { TwoColumns } from './ui/layout';
import {
  buildColumnOptions,
  filterSortRows,
  matchesProfitLossSignFilter,
  matchesReturnPctRangeFilter,
  readCellValue,
  usePersistentVisibleColumns,
  type SortDir,
  type TableCellValue
} from './ui/tableTools';
import {
  CASH_OPERATION_COLUMNS,
  CLOSED_INVESTMENT_COLUMNS,
  CLOSED_POSITION_COLUMNS,
  OPEN_POSITION_COLUMNS,
  TRANSACTION_COLUMNS,
  type CashOperationFilterKey,
  type ClosedInvestmentFilterKey,
  type ClosedPositionFilterKey,
  type OpenPositionFilterKey,
  type TransactionFilterKey
} from './features/tables/columns';
import { buildCompanyAllocation, sumMinor, type ClosedPositionLike, type PortfolioPositionLike } from './features/portfolio/portfolioHelpers';
import { SystemStatus } from './features/settings/SettingsPanels';
import { type BankImportResult } from './features/importing/BankImportViews';
import { BrokerImportResultView } from './features/importing/BrokerImportViews';
import { AccountsCard } from './features/accounts/AccountsCard';
import { AccountsTab } from './features/accounts/AccountsTab';
import { TransactionsTable } from './features/accounts/TransactionsTable';
import { BudgetsGoalsTab } from './features/budgets/BudgetsGoalsTab';
import { DashboardTab } from './features/dashboard/DashboardTab';
import { SettingsTab } from './features/settings/SettingsTab';
import { PortfolioCashOperationsTable } from './features/portfolio/PortfolioCashOperationsTable';
import { BrokerAccountsPanel, PortfolioCompanyCharts, PortfolioSummaryMetrics } from './features/portfolio/PortfolioOverview';
import { PortfolioPositionsTable } from './features/portfolio/PortfolioPositionsTable';
import { validateBpsInput } from './features/savings/bondHelpers';
import { SavingsTab } from './features/savings/SavingsTab';
import { SavingsDialogs } from './features/savings/SavingsDialogs';
import { ReportsTab } from './features/reports/ReportsTab';
import { fillHeightSx } from './ui/fillHeight';
import { PortfolioAnalyticsSection } from './features/reports/PortfolioAnalyticsSection';
import { WealthTab } from './features/wealth/WealthTab';
import { NotesPanel, RecurringPaymentsPanel, TaxDeadlinesCard } from './features/planning/PlanningPanels';
import { HelpTab } from './features/help/HelpTab';
import { TAB, activeTabFlags, buildRouteHash, parseRouteHash, type TabId } from './navigation';
import { SIDEBAR_COLLAPSED_WIDTH, SIDEBAR_WIDTH, type SettingsSectionId } from './shell/navConfig';
import { useSidebarCollapsed } from './shell/sidebarState';

import { AppSidebar } from './shell/AppSidebar';
import { refreshErrorText, refreshWithStoredReport, type StartupRefreshState } from './shell/startupRefresh';
import { REFRESH_REPORT_LIMIT, explainRefreshFailure, isPartialRefresh, priceRefreshIssues, type RefreshIssue } from '@shared/refresh/refreshIssues';
import { LockScreen } from './shell/LockScreen';
import { OnboardingDialog } from './shell/OnboardingDialog';
import { GuidedTour } from './shell/tour/GuidedTour';
import type { TourPlace } from './shell/tour/tourSteps';
import { onboardingStartStep } from './shell/onboardingState';
import { DesktopTopBar, MobileTopBar } from './shell/AppTopBar';
import { CommandPalette } from './ui/CommandPalette';
import { PageToolbar, SectionCard, SectionTabs } from './ui/kit';
import { useReportFilters } from './features/reports/useReportFilters';
import { sumAccountSeriesByPeriod } from './features/reports/portfolioSeries';
import { usePortfolioAnalyticsFilters } from './features/reports/usePortfolioAnalyticsFilters';
import { buildPaletteCommands, screenTitle } from './shell/paletteCommands';
import { useTabQueries } from './shell/useTabQueries';
import { useBrokerAccountForms } from './features/portfolio/useBrokerAccountForms';
import { useAppPasswordForms } from './features/settings/useAppPasswordForms';
import { usePositionEditing } from './features/portfolio/usePositionEditing';
import { useBrokerImport } from './features/portfolio/useBrokerImport';
import { useAccountTransactionForms } from './features/accounts/useAccountTransactionForms';
import { useBrokerForms } from './features/portfolio/useBrokerForms';
import { useSavingsForms } from './features/savings/useSavingsForms';
import { useCategoryRuleForms } from './features/settings/useCategoryRuleForms';
import { useSettingsActions } from './features/settings/useSettingsActions';
import { usePlanningMutations } from './features/planning/usePlanningMutations';
import { useBudgetsGoalsForms } from './features/budgets/useBudgetsGoalsForms';
import { useWealthForms } from './features/wealth/useWealthForms';
import { useHashRouteSync, useNavShortcuts, usePaletteShortcut, useTabHistory } from './shell/navigationHooks';
import { chartPaletteFor } from './ui/chartTheme';
import { buildWealthAssetRows, buildWealthAssetsChart, buildWealthTrendChart, buildWealthTrendRows } from './features/wealth/wealthCharts';
import { buildCompanyAllocationPnlChart, buildPortfolioHeatmapChart } from './features/portfolio/portfolioCharts';
import { buildPortfolioDividendsChart, buildPortfolioValueVsDepositsChart, buildPortfolioProfitLossTrendChart, buildClosedProfitChart, buildOpenReturnChart, buildClosedReturnDistributionChart } from './features/reports/portfolioCharts';
import { buildDashboardMoneyChart, buildDashboardCategoryChart, buildDashboardWealthChart, buildSavingsInvestmentChart, buildPortfolioResultChart } from './features/dashboard/dashboardCharts';
import { withSavingsResults } from './features/dashboard/savingsInvestmentRows';
import { buildReportSummaryChart, buildReportCategoryStructureChart, buildReportCategoryDonutChart, buildReportBudgetChart, buildReportCategoryMonthlyShareChart, buildReportBudgetMonthlyShareChart, buildReportCategoryTrendChart } from './features/reports/reportCharts';
import { compareLatestActiveMonth, filterMonthlyRowsByPeriod, summarizeLatestMonth } from './features/reports/reportSummary';
import { safeMajorToMinor } from './lib/moneyInput';
import { buildTransactionServerFilters, transactionFilterOptionsWithDictionaries } from './features/accounts/transactionServerFilters';
import { isImportMappingReady, emptyTransactionFilters, emptyOpenPositionFilters, emptyClosedPositionFilters, emptyCashOperationFilters, emptyClosedInvestmentFilters } from './lib/tableDefaults';
import { THEME_STORAGE_KEY, ONBOARDING_DISMISSED_KEY, ONBOARDING_STEP_KEY, LAST_APP_CHECK_KEY, LAST_STARTUP_REFRESH_KEY, profileOnboardingKey } from './lib/storageKeys';
import { todayDateInput } from './lib/dates';
import { readImportFilePayload } from './lib/importFile';
import { TX_TYPES, BANKS, CATEGORY_KINDS, INSTRUMENT_TYPES, TRADE_SIDES, BOND_TYPES, CUSTOM_ASSET_TYPES, LIABILITY_TYPES, FINANCIAL_GOAL_TYPES, DEPOSIT_CAPITALIZATIONS, ALL_BANK_ACCOUNTS_ID, ALL_BROKER_ACCOUNTS_ID, RULE_FIELD_LABELS, RULE_MATCH_TYPE_LABELS, TRANSACTION_TYPE_LABELS, CATEGORY_KIND_LABELS, ACCOUNT_TYPE_LABELS, ACCOUNT_TYPES, CURRENCIES, TRADE_SIDE_LABELS, INSTRUMENT_TYPE_LABELS, POSITION_STATUS_LABELS, CUSTOM_ASSET_LABELS, LIABILITY_LABELS, FINANCIAL_GOAL_LABELS, DEPOSIT_CAPITALIZATION_LABELS } from './ui/domainLabels';
import { QUANTITY_SCALE, trimLeadingInactiveMonthlySeries, quantityToScaled } from './lib/chartSeries';
import { POSITIVE_COLOR, NEGATIVE_COLOR } from './ui/chartColors';

const LoansTab = lazy(() => import('./features/loans/LoansTab').then(module => ({ default: module.LoansTab })));
const TaxFundingTab = lazy(() => import('./features/taxFunding/TaxFundingTab').then(module => ({ default: module.TaxFundingTab })));

const storedThemeMode = (): 'light' | 'dark' => {
  try {
    return window.localStorage.getItem(THEME_STORAGE_KEY) === 'light' ? 'light' : 'dark';
  } catch {
    return 'dark';
  }
};

export default function App(): JSX.Element {
  const [mode, setMode] = useState<'light' | 'dark'>(storedThemeMode);
  const [initialRoute] = useState(() => parseRouteHash(window.location.hash));
  const [tab, setTab] = useState<TabId>(initialRoute.tab);
  // Historia nawigacji między zakładkami (przyciski Wstecz/Dalej w górnym pasku).
  const [onboardingOpen, setOnboardingOpen] = useState(false);
  const [onboardingStep, setOnboardingStep] = useState(0);
  const [tourOpen, setTourOpen] = useState(false);
  const [previousAppCheckAt, setPreviousAppCheckAt] = useState<string | null>(null);
  const [startupRefresh, setStartupRefresh] = useState<StartupRefreshState>({ status: 'idle', completedAt: null, progress: 0, label: 'Oczekiwanie na odświeżenie', issues: [] });
  const [startupRefreshRequestId, setStartupRefreshRequestId] = useState(0);
  const currentAppCheckAt = useRef(new Date().toISOString());
  const recordedCheckProfileId = useRef<string | null>(null);
  const onboardingChecked = useRef(false);
  const theme = useMemo(() => (mode === 'dark' ? darkTheme : lightTheme), [mode]);
  useEffect(() => {
    try { window.localStorage.setItem(THEME_STORAGE_KEY, mode); } catch { /* Ustawienie motywu pozostaje aktywne w bieżącej sesji. */ }
  }, [mode]);
  const nowForFilters = useMemo(() => new Date(), []);
  const {
    reportYear, setReportYear, reportMonth, setReportMonth, reportDateFrom, setReportDateFrom,
    reportDateTo, setReportDateTo, reportAccountId, setReportAccountId, reportOwnerId, setReportOwnerId, reportSection, setReportSection, reportFilterValues
  } = useReportFilters(nowForFilters);
  const {
    portfolioAnalyticsAccountId, setPortfolioAnalyticsAccountId, portfolioDateFrom, setPortfolioDateFrom, portfolioDateTo, setPortfolioDateTo,
    portfolioTrendGranularity, setPortfolioTrendGranularity, portfolioTrendYear, setPortfolioTrendYear
  } = usePortfolioAnalyticsFilters();
  const [wealthTrendPeriod, setWealthTrendPeriod] = useState<'MONTHS' | 'YEARS'>('MONTHS');
  const [wealthSection, setWealthSection] = useState<'BUDGETS' | 'WEALTH'>(initialRoute.wealthSection ?? 'BUDGETS');
  const [planningSection, setPlanningSection] = useState<'RECURRING' | 'NOTES'>('RECURRING');
  // sekcja zakładki Portfel (pozycje / gotówka / alokacja / PIT-38).
  const [portfolioSection, setPortfolioSection] = useState<'POSITIONS' | 'CASH' | 'ALLOCATION' | 'TAX'>('POSITIONS');
  const [settingsSection, setSettingsSection] = useState<SettingsSectionId>(initialRoute.settingsSection ?? 'SYSTEM');
  useHashRouteSync({ tab, wealthSection, settingsSection, setTab, setWealthSection, setSettingsSection });
  const { isDashboardTab, isAccountsTab, isPortfolioTab, isSavingsTab, isReportsTab, isWealthTab, isBudgetsTab, isPlanningTab, isSettingsTab } = activeTabFlags(tab, wealthSection);

  const utils = trpc.useContext();
  const [appUnlocked, setAppUnlocked] = useState(false);
  const securityStatus = trpc.system.securityStatus.useQuery();
  const appAccessGranted = Boolean(securityStatus.data && (!securityStatus.data.passwordEnabled || appUnlocked));
  const appInfo = trpc.system.appInfo.useQuery(undefined, { enabled: appAccessGranted && isSettingsTab && settingsSection === 'ABOUT' });
  const databaseLocation = trpc.system.databaseLocation.useQuery(undefined, { enabled: appAccessGranted && isSettingsTab && settingsSection === 'BACKUP' });
  const profiles = trpc.system.profiles.useQuery(undefined, { enabled: appAccessGranted });
  useEffect(() => {
    const profileId = profiles.data?.activeProfileId;
    if (!profileId || recordedCheckProfileId.current === profileId) return;
    const key = profileOnboardingKey(LAST_APP_CHECK_KEY, profileId);
    try {
      setPreviousAppCheckAt(window.localStorage.getItem(key));
      setStartupRefresh({ status: 'idle', completedAt: window.localStorage.getItem(profileOnboardingKey(LAST_STARTUP_REFRESH_KEY, profileId)), progress: 0, label: 'Oczekiwanie na odświeżenie', issues: [] });
    } catch {
      setPreviousAppCheckAt(null);
      setStartupRefresh({ status: 'idle', completedAt: null, progress: 0, label: 'Oczekiwanie na odświeżenie', issues: [] });
    }
    recordedCheckProfileId.current = profileId;
  }, [profiles.data?.activeProfileId]);
  const dataQuality = trpc.finance.dataQualityReport.useQuery(undefined, { enabled: appAccessGranted && (isDashboardTab || (isSettingsTab && settingsSection === 'QUALITY')) });
  const accounts = trpc.banking.listAccounts.useQuery(undefined, { enabled: appAccessGranted });
  // Osoby dopisuje się w module podatków; TaxFundingTab unieważnia tę listę po zapisie lub usunięciu osoby.
  const accountOwners = trpc.banking.listAccountOwners.useQuery(undefined, { enabled: appAccessGranted });
  // Usunięta osoba nie może dalej filtrować Raportów i Pulpitu.
  useEffect(() => {
    const effective = effectiveOwnerFilter(reportOwnerId, accountOwners.data);
    if (effective !== reportOwnerId) setReportOwnerId(effective);
  }, [reportOwnerId, accountOwners.data, setReportOwnerId]);
  useEffect(() => {
    if (!appAccessGranted || !accounts.isSuccess || !profiles.isSuccess || onboardingChecked.current) return;
    onboardingChecked.current = true;
    const profileId = profiles.data?.activeProfileId;
    const counts = { profileCount: profiles.data?.profiles.length ?? 0, accountCount: accounts.data?.length ?? 0 };
    let start: number | null;
    try {
      const storedStep = window.localStorage.getItem(profileOnboardingKey(ONBOARDING_STEP_KEY, profileId));
      const dismissed = window.localStorage.getItem(profileOnboardingKey(ONBOARDING_DISMISSED_KEY, profileId)) === '1';
      start = onboardingStartStep({ ...counts, dismissed, storedStep: storedStep === null ? null : Number(storedStep) });
    } catch {
      start = onboardingStartStep({ ...counts, dismissed: false, storedStep: null });
    }
    if (start === null) return;
    setOnboardingStep(start);
    setOnboardingOpen(true);
  }, [accounts.data, accounts.isSuccess, appAccessGranted, profiles.data?.profiles.length, profiles.isSuccess]);
  const {
    categories, rules, dashboardSettings, dashboard, portfolio, bonds, bankDeposits, report, wealthOverview, portfolioAnalytics, portfolioAllocationTargets, budgets, recurringPayments, notes, reportBudgets, backups, backupSchedule
  } = useTabQueries({ appAccessGranted, isDashboardTab, isAccountsTab, isPortfolioTab, isSavingsTab, isReportsTab, isWealthTab, isBudgetsTab, isPlanningTab, isSettingsTab, settingsSection, reportSection, reportFilterValues });

  const [selectedAccountId, setSelectedAccountId] = useState<string | null>(ALL_BANK_ACCOUNTS_ID);
  const [selectedPortfolioAccountId, setSelectedPortfolioAccountId] = useState<string>('');
  const [portfolioPositionView, setPortfolioPositionView] = useState<'OPEN' | 'CLOSED'>('OPEN');
  const [portfolioStatusFilter, setPortfolioStatusFilter] = useState<'OPEN' | 'CLOSED' | 'ALL'>('OPEN');
  const [cashOpsLimit, setCashOpsLimit] = useState(10);
  const [cashOpsPage, setCashOpsPage] = useState(0);
  const [closedInvestmentsLimit, setClosedInvestmentsLimit] = useState(25);
  const [closedInvestmentsPage, setClosedInvestmentsPage] = useState(0);
  const [closedInvestmentFilters, setClosedInvestmentFilters] = useState<Record<ClosedInvestmentFilterKey, string>>(emptyClosedInvestmentFilters());
  const [closedInvestmentSort, setClosedInvestmentSort] = useState<{ key: ClosedInvestmentFilterKey; dir: SortDir }>({ key: 'closeTime', dir: 'desc' });
  const [brokerTradePanelOpen, setBrokerTradePanelOpen] = useState(false);
  const [positionSort, setPositionSort] = useState<{ key: string; dir: SortDir }>({ key: 'ticker', dir: 'asc' });
  const [openPositionFilters, setOpenPositionFilters] = useState<Record<OpenPositionFilterKey, string>>(emptyOpenPositionFilters());
  const [closedPositionFilters, setClosedPositionFilters] = useState<Record<ClosedPositionFilterKey, string>>(emptyClosedPositionFilters());
  const [transactionVisibleColumns, setTransactionVisibleColumns] = usePersistentVisibleColumns('budzet-domowy:transaction-visible-columns', TRANSACTION_COLUMNS);
  const [openPositionVisibleColumns, setOpenPositionVisibleColumns] = usePersistentVisibleColumns('budzet-domowy:open-position-visible-columns', OPEN_POSITION_COLUMNS);
  const [closedPositionVisibleColumns, setClosedPositionVisibleColumns] = usePersistentVisibleColumns('budzet-domowy:closed-position-visible-columns', CLOSED_POSITION_COLUMNS);
  const [cashOperationVisibleColumns, setCashOperationVisibleColumns] = usePersistentVisibleColumns('budzet-domowy:cash-operation-visible-columns', CASH_OPERATION_COLUMNS);
  const [accountPanel, setAccountPanel] = useState<'ADD' | 'EDIT' | null>(null);
  const [transactionPanel, setTransactionPanel] = useState<'MANUAL' | 'IMPORT' | null>(null);
  const [transactionLimit, setTransactionLimit] = useState(10);
  const [transactionCursor, setTransactionCursor] = useState<string | null>(null);
  const [transactionCursorStack, setTransactionCursorStack] = useState<string[]>([]);
  const [transactionFilters, setTransactionFilters] = useState<Record<TransactionFilterKey, string>>(emptyTransactionFilters());
  const [transactionSort, setTransactionSort] = useState<{ key: TransactionFilterKey; dir: SortDir }>({ key: 'date', dir: 'desc' });
  const [transactionTableScrollTop, setTransactionTableScrollTop] = useState(0);
  const [cashOperationFilters, setCashOperationFilters] = useState<Record<CashOperationFilterKey, string>>(emptyCashOperationFilters());
  const [cashOperationSort, setCashOperationSort] = useState<{ key: CashOperationFilterKey; dir: SortDir }>({ key: 'date', dir: 'desc' });
  const [savingForm, setSavingForm] = useState<'BOND' | 'DEPOSIT' | 'IRREGULAR' | null>(null);
  const isAllBankAccountsSelected = selectedAccountId === ALL_BANK_ACCOUNTS_ID;
  const [debouncedTransactionFilters, setDebouncedTransactionFilters] = useState(transactionFilters);
  useEffect(() => {
    const timeout = window.setTimeout(() => setDebouncedTransactionFilters(transactionFilters), 250);
    return () => window.clearTimeout(timeout);
  }, [transactionFilters]);
  const deferredTransactionFilters = useDeferredValue(debouncedTransactionFilters);
  const deferredOpenPositionFilters = useDeferredValue(openPositionFilters);
  const deferredClosedPositionFilters = useDeferredValue(closedPositionFilters);
  const deferredCashOperationFilters = useDeferredValue(cashOperationFilters);
  const deferredClosedInvestmentFilters = useDeferredValue(closedInvestmentFilters);
  useEffect(() => {
    if (securityStatus.data && !securityStatus.data.passwordEnabled) {
      setAppUnlocked(true);
    }
  }, [securityStatus.data?.passwordEnabled]);
  const [accountNameDraft, setAccountNameDraft] = useState('');
  const [accountTypeDraft, setAccountTypeDraft] = useState<AccountDto['type']>('CHECKING');
  const [accountCurrencyDraft, setAccountCurrencyDraft] = useState('PLN');
  const [newAccountName, setNewAccountName] = useState('Konto');
  const [newAccountInstitution, setNewAccountInstitution] = useState('');
  const [newAccountType, setNewAccountType] = useState<AccountDto['type']>('CHECKING');
  const [newAccountTaxTreatment, setNewAccountTaxTreatment] = useState<'STANDARD' | 'IKE' | 'IKZE' | 'PPK' | 'OKI'>('STANDARD');
  const [newAccountOwnerId, setNewAccountOwnerId] = useState<string>('');
  const [budgetPanel, setBudgetPanel] = useState<'GOAL' | 'BUDGET' | null>(null);
  // Panel budżetu/celu zamyka się przy przejściu na inną zakładkę lub sekcję (stan żyje w App).
  useEffect(() => { setBudgetPanel(null); }, [tab, wealthSection]);
  const [newAccountCurrency, setNewAccountCurrency] = useState('PLN');
  const isAllBrokerAccountsSelected = selectedPortfolioAccountId === ALL_BROKER_ACCOUNTS_ID;
  const visibleAccounts = useMemo(() => (accounts.data ?? []).filter((account) => account.type !== 'INVESTMENT' && account.visibility !== 'SAVINGS'), [accounts.data]);
  const savingsAccounts = useMemo(() => (accounts.data ?? []).filter((account) => account.type !== 'INVESTMENT' && account.visibility !== 'ACCOUNTS'), [accounts.data]);
  const investmentAccounts = useMemo(() => (accounts.data ?? []).filter((account) => account.type === 'INVESTMENT'), [accounts.data]);
  const activeCategories = useMemo(() => (categories.data ?? []).filter((category) => category.isActive), [categories.data]);
  const activeExpenseCategories = useMemo(() => activeCategories.filter((category) => category.kind === 'EXPENSE'), [activeCategories]);
  const activeAccount = useMemo(() => {
    if (isAllBankAccountsSelected) return undefined;
    return visibleAccounts.find((account) => account.id === selectedAccountId) ?? visibleAccounts[0];
  }, [isAllBankAccountsSelected, selectedAccountId, visibleAccounts]);
  const accountId = isAllBankAccountsSelected ? null : activeAccount?.id ?? null;
  const brokerAccountSummaries = useMemo(() => {
    const summaries = portfolio.data?.xtbAccounts ?? [];
    if (summaries.length > 0) return summaries;
    return investmentAccounts.map((account) => ({
      accountId: account.id,
      accountName: account.name,
      kind: account.brokerAccountKind ?? null,
      currency: account.currency,
      cashBalance: { amountMinor: '0', currency: account.currency },
      portfolioValue: { amountMinor: '0', currency: account.currency },
      totalValue: { amountMinor: '0', currency: account.currency },
      totalPnl: { amountMinor: '0', currency: account.currency },
      netDeposits: { amountMinor: '0', currency: account.currency },
      netDepositsPln: { amountMinor: '0', currency: 'PLN' },
      dividendNet: { amountMinor: '0', currency: account.currency },
      taxAndFees: { amountMinor: '0', currency: account.currency },
      openPositionsCount: 0,
      closedPositionsCount: 0,
      cashOperationsCount: 0,
      positions: [],
      recentCashOperations: [],
      closedPositions: []
    }));
  }, [investmentAccounts, portfolio.data?.xtbAccounts]);
  const selectedBrokerSummary = useMemo(() => {
    if (isAllBrokerAccountsSelected) return null;
    return brokerAccountSummaries.find((summary) => summary.accountId === selectedPortfolioAccountId) ?? brokerAccountSummaries[0] ?? null;
  }, [brokerAccountSummaries, isAllBrokerAccountsSelected, selectedPortfolioAccountId]);
  const selectedPortfolioAccount = useMemo(() => {
    if (isAllBrokerAccountsSelected) return undefined;
    return investmentAccounts.find((account) => account.id === selectedPortfolioAccountId) ?? investmentAccounts.find((account) => account.id === selectedBrokerSummary?.accountId);
  }, [investmentAccounts, isAllBrokerAccountsSelected, selectedBrokerSummary?.accountId, selectedPortfolioAccountId]);
  const displayedBrokerSummaries = useMemo(() => isAllBrokerAccountsSelected ? brokerAccountSummaries : selectedBrokerSummary ? [selectedBrokerSummary] : [], [brokerAccountSummaries, isAllBrokerAccountsSelected, selectedBrokerSummary]);

  useEffect(() => {
    if (!activeAccount) return;
    setAccountNameDraft(activeAccount.name);
    setAccountTypeDraft(activeAccount.type);
    setAccountCurrencyDraft(activeAccount.currency);
  }, [activeAccount?.id, activeAccount?.name, activeAccount?.type, activeAccount?.currency]);


  useEffect(() => {
    if (activeAccount && !isAllBankAccountsSelected) {
      setImportAccountId(activeAccount.id);
    } else if (isAllBankAccountsSelected) {
      setTransactionPanel(null);
    }
  }, [activeAccount?.id, isAllBankAccountsSelected]);


  useEffect(() => {
    if (!selectedPortfolioAccountId && brokerAccountSummaries.length > 0) {
      setSelectedPortfolioAccountId(ALL_BROKER_ACCOUNTS_ID);
    }
  }, [brokerAccountSummaries, selectedPortfolioAccountId]);

  useEffect(() => {
    if (!selectedPortfolioAccount) {
      setBrokerTradePanelOpen(false);
    }
  }, [selectedPortfolioAccount?.id]);


  useEffect(() => {
    setCashOpsPage(0);
  }, [selectedBrokerSummary?.accountId, cashOpsLimit, deferredCashOperationFilters, cashOperationSort]);

  useEffect(() => {
    setClosedInvestmentsPage(0);
  }, [closedInvestmentsLimit, deferredClosedInvestmentFilters, closedInvestmentSort, portfolioAnalytics.data?.closedInvestments.length]);

  const transactionServerFilters = useMemo(
    () => buildTransactionServerFilters(deferredTransactionFilters, visibleAccounts, categories.data ?? []),
    [categories.data, deferredTransactionFilters, visibleAccounts]
  );
  const transactions = trpc.banking.listTransactions.useQuery({
    accountId: accountId ?? undefined,
    cursor: transactionCursor,
    limit: transactionLimit,
    sortKey: transactionSort.key,
    sortDir: transactionSort.dir,
    filters: transactionServerFilters
  }, { enabled: appAccessGranted && isAccountsTab && visibleAccounts.length > 0 });
  const accountMetrics = trpc.finance.accountMetrics.useQuery({ accountId: accountId ?? null }, { enabled: appAccessGranted && isAccountsTab });
  const accountSummaries = trpc.finance.accountSummaries.useQuery(undefined, { enabled: appAccessGranted && isAccountsTab });
  const lastAccountImport = trpc.finance.lastAccountImport.useQuery({ accountId: activeAccount?.id ?? '' }, { enabled: appAccessGranted && isAccountsTab && Boolean(activeAccount?.id) && Boolean(transactionPanel) });
  const lastPortfolioImport = trpc.finance.lastPortfolioImport.useQuery({ accountId: selectedPortfolioAccountId || ALL_BROKER_ACCOUNTS_ID }, { enabled: appAccessGranted && isPortfolioTab && Boolean(selectedPortfolioAccountId) && selectedPortfolioAccountId !== ALL_BROKER_ACCOUNTS_ID });

  useEffect(() => {
    setTransactionCursor(null);
    setTransactionCursorStack([]);
    setTransactionTableScrollTop(0);
  }, [accountId, isAllBankAccountsSelected, transactionLimit, deferredTransactionFilters, transactionSort]);

  const invalidateMoneyData = (): void => {
    void utils.taxFunding.invalidate();
    void utils.banking.listAccounts.invalidate();
    void utils.banking.listTransactions.invalidate();
    void utils.finance.dashboard.invalidate();
    void utils.finance.accountMetrics.invalidate();
    void utils.finance.accountSummaries.invalidate();
    void utils.finance.undoPoints.invalidate();
    void utils.finance.report.invalidate();
    void utils.finance.budgetReport.invalidate();
    void utils.finance.portfolioSummary.invalidate();
    void utils.finance.listBonds.invalidate();
    void utils.finance.wealthOverview.invalidate();
    void utils.finance.portfolioAnalytics.invalidate();
    void utils.finance.listMonthlyBudgets.invalidate();
    void utils.finance.listBankDeposits.invalidate();
    void utils.finance.listCategories.invalidate();
  };

  const createAccount = trpc.banking.createAccount.useMutation({
    onSuccess: (acc) => {
      if (acc.type === 'INVESTMENT') {
        setSelectedPortfolioAccountId(acc.id);
      } else {
        setSelectedAccountId(acc.id);
      }
      setNewAccountName('Konto');
      setNewAccountInstitution('');
      setNewAccountOwnerId('');
      invalidateMoneyData();
    }
  });
  const updateTransaction = trpc.finance.updateTransaction.useMutation({ onSuccess: invalidateMoneyData });
  const ignoreDuplicateTransactionGroup = trpc.finance.ignoreDuplicateTransactionGroup.useMutation({ onSuccess: invalidateMoneyData });
  const deleteTransaction = trpc.finance.deleteTransaction.useMutation({ onSuccess: invalidateMoneyData });
  const updateAccount = trpc.finance.updateAccount.useMutation({ onSuccess: invalidateMoneyData });
  const deleteAccount = trpc.finance.deleteAccount.useMutation({
    onSuccess: () => {
      setSelectedAccountId(null);
      setSelectedPortfolioAccountId('');
      invalidateMoneyData();
    }
  });
  const markInternalTransfer = trpc.finance.markInternalTransfer.useMutation({ onSuccess: invalidateMoneyData });
  const {
    createCategory, updateCategory, deleteCategory, hiddenReportCategoryIds, updateHiddenReportCategory, createRule, updateRule, deleteRule, importCategoriesAndRules, autoCategorize, suggestCategorization, applyCategorizationSuggestion, newCategoryName, setNewCategoryName, newCategoryKind, setNewCategoryKind, rulePattern, setRulePattern, ruleCategoryId, setRuleCategoryId, ruleField, setRuleField, ruleMatchType, setRuleMatchType, rulePriority, setRulePriority, ruleSearch, setRuleSearch, editingRuleId, setEditingRuleId, editingRulePattern, setEditingRulePattern, editingRuleCategoryId, setEditingRuleCategoryId, editingRuleField, setEditingRuleField, editingRuleMatchType, setEditingRuleMatchType, editingRulePriority, setEditingRulePriority, editingRuleEnabled, setEditingRuleEnabled
  } = useCategoryRuleForms({ utils, invalidateMoneyData, appAccessGranted, isSettingsTab, settingsSection });
  const {
    createTrade, createBrokerCashOperation, ticker, setTicker, instrumentName, setInstrumentName, instrumentType, setInstrumentType, tradeProviderSymbol, setTradeProviderSymbol, tradeQuoteProvider, setTradeQuoteProvider, tradeSide, setTradeSide, quantity, setQuantity, tradePrice, setTradePrice, tradeDate, setTradeDate, brokerCashOperationType, setBrokerCashOperationType, brokerCashOperationDate, setBrokerCashOperationDate, brokerCashOperationAmount, setBrokerCashOperationAmount, brokerCashOperationComment, setBrokerCashOperationComment, handleCreateTrade, handleCreateBrokerCashOperation
  } = useBrokerForms({ invalidateMoneyData, selectedPortfolioAccount });
  const refreshMarketPrices = trpc.finance.refreshMarketPrices.useMutation({ onSuccess: invalidateMoneyData });
  const saveRefreshReport = trpc.finance.saveRefreshReport.useMutation({ onSuccess: (data) => utils.finance.lastRefreshReport.setData(undefined, data) });
  const lastRefreshReport = trpc.finance.lastRefreshReport.useQuery(undefined, { enabled: appAccessGranted });
  const startupRefreshSignatureRef = useRef('');
  const {
    createBond, updateBond, refreshBondRates, redeemBond, deleteBond, createBankDeposit, deleteBankDeposit, bondType, setBondType, bondSeries, setBondSeries, bondNominal, setBondNominal, bondQty, setBondQty, bondRateBps, setBondRateBps, bondMarginBps, setBondMarginBps, bondEarlyRedemptionFee, setBondEarlyRedemptionFee, bondAccountId, setBondAccountId, bondPurchaseDate, setBondPurchaseDate, bondMaturityDate, setBondMaturityDate, bondEditDraft, setBondEditDraft, bondRedeemDraft, setBondRedeemDraft, depositAccountId, setDepositAccountId, depositName, setDepositName, depositPrincipal, setDepositPrincipal, depositStartDate, setDepositStartDate, depositMonths, setDepositMonths, depositRatePct, setDepositRatePct, depositCapitalization, setDepositCapitalization, depositBelkaTax, setDepositBelkaTax, bondTypeHasMargin, bondRateBpsError, bondMarginBpsError, bondSeriesError, canCreateBond, handleCreateDeposit, handleCreateBond, handleRedeemBond, handleEditBond, handleSaveBondEdit, handleConfirmBondRedeem, bondEditSeriesError, bondEditRateError, bondEditMarginError, bondEditQuantityError, canSaveBondEdit
  } = useSavingsForms({ invalidateMoneyData, savingsAccounts, bonds });
  const startupPortfolioSignature = useMemo(() => (portfolio.data?.positions ?? [])
    .filter((position) => position.status === 'OPEN')
    .map((position) => `${position.instrumentId}:${String(position.providerSymbol || position.ticker || '').trim().toUpperCase()}`)
    .sort()
    .join('|'), [portfolio.data?.positions]);
  useEffect(() => {
    if (!appAccessGranted || !profiles.data?.activeProfileId || !portfolio.data?.positions || !dashboardSettings.isSuccess) return;
    const profileId = profiles.data.activeProfileId;
    const openPositions = portfolio.data.positions.filter((position) => position.status === 'OPEN');
    const instrumentIds = Array.from(new Set(openPositions.map((position) => position.instrumentId).filter(Boolean)));
    const signature = `${profileId}|${instrumentIds.sort().join('|')}|${startupRefreshRequestId}`;
    if (startupRefreshSignatureRef.current === signature) return;
    startupRefreshSignatureRef.current = signature;
    if (dashboardSettings.data?.refreshOnStartup === false && startupRefreshRequestId === 0) {
      setStartupRefresh((current) => ({ ...current, status: 'disabled', progress: 0, label: 'Automatyczne odświeżanie jest wyłączone' }));
      return;
    }
    let cancelled = false;

    const refreshOnStartup = async (): Promise<void> => {
      setStartupRefresh((current) => ({ status: 'running', completedAt: current.completedAt, issues: [], progress: 5, label: 'Pobieram ceny portfela i przeliczam oszczędności' }));
      const progressTimer = window.setInterval(() => {
        if (!cancelled) setStartupRefresh((current) => current.status === 'running' && current.progress < 85 ? { ...current, progress: current.progress + 1 } : current);
      }, 900);
      const [prices, bondRates] = await Promise.allSettled([
        instrumentIds.length ? refreshMarketPrices.mutateAsync({ instrumentIds }) : Promise.resolve(null),
        refreshBondRates.mutateAsync()
      ]).finally(() => window.clearInterval(progressTimer));
      const issues: RefreshIssue[] = [
        ...(prices.status === 'rejected' ? [explainRefreshFailure('PRICE', 'Ceny portfela', refreshErrorText(prices.reason))] : priceRefreshIssues(prices.value?.items ?? [])),
        ...(bondRates.status === 'rejected' ? [explainRefreshFailure('BONDS', 'Obligacje skarbowe', refreshErrorText(bondRates.reason))] : [])
      ];
      if (!cancelled) setStartupRefresh((current) => ({ ...current, progress: 95, label: 'Odświeżam tabele i Centrum uwagi' }));
      await Promise.allSettled([
        utils.finance.dashboard.invalidate(),
        utils.finance.portfolioSummary.invalidate(),
        utils.finance.listBonds.invalidate(),
        utils.finance.listBankDeposits.invalidate(),
        utils.finance.wealthOverview.invalidate(),
        utils.finance.dataQualityReport.invalidate()
      ]);
      if (cancelled) return;
      const completedAt = new Date().toISOString();
      const partial = isPartialRefresh(issues);
      // Raport zostaje w bazie profilu, żeby po ponownym uruchomieniu było wiadomo, czego nie pobrano i dlaczego.
      saveRefreshReport.mutate({ completedAt, issues: issues.slice(0, REFRESH_REPORT_LIMIT) });
      setStartupRefresh({ status: partial ? 'partial' : 'success', completedAt, issues, progress: 100, label: partial ? 'Odświeżanie zakończone częściowo' : 'Wszystkie dane są aktualne' });
      currentAppCheckAt.current = completedAt;
      try {
        window.localStorage.setItem(profileOnboardingKey(LAST_APP_CHECK_KEY, profileId), completedAt);
        window.localStorage.setItem(profileOnboardingKey(LAST_STARTUP_REFRESH_KEY, profileId), completedAt);
      } catch { /* Brak localStorage nie blokuje odświeżenia. */ }
    };
    void refreshOnStartup();
    return () => { cancelled = true; };
  }, [appAccessGranted, dashboardSettings.data?.refreshOnStartup, dashboardSettings.isSuccess, profiles.data?.activeProfileId, startupPortfolioSignature, startupRefreshRequestId]);
  const {
    upsertRecurringPayment, deleteRecurringPayment, upsertNote, deleteNote
  } = usePlanningMutations({ utils });
  const {
    createBackup, createDemoBackup, restoreBackup, deleteBackup, exportPortableBackup, importPortableBackup, updateBackupSchedule, saveDashboardSettings, renameProfile, deleteProfile, chooseDatabasePath, clearAccountTransactions, resetAllData, newProfileName, setNewProfileName, resetPhrase, setResetPhrase
  } = useSettingsActions({ utils, invalidateMoneyData, setSelectedAccountId });
  const {
    createCustomAsset, updateCustomAsset, deleteCustomAsset, createLiability, updateLiability, deleteLiability, customAssetName, setCustomAssetName, customAssetType, setCustomAssetType, customAssetValue, setCustomAssetValue, liabilityName, setLiabilityName, liabilityType, setLiabilityType, liabilityBalance, setLiabilityBalance, liabilityStartDate, setLiabilityStartDate, liabilityEndDate, setLiabilityEndDate
  } = useWealthForms({ invalidateMoneyData });
  const {
    createFinancialGoal, updateFinancialGoal, createMonthlyBudget, createAnnualBudget, deleteFinancialGoal, updateMonthlyBudget, deleteMonthlyBudget, goalName, setGoalName, goalType, setGoalType, goalTarget, setGoalTarget, goalCurrent, setGoalCurrent, goalTargetDate, setGoalTargetDate, budgetCategoryName, setBudgetCategoryName, budgetAmount, setBudgetAmount, budgetMonth, setBudgetMonth, budgetScope, setBudgetScope, budgetFilterMonth, setBudgetFilterMonth, budgetFilterCategory, setBudgetFilterCategory, editingBudgetId, setEditingBudgetId, editingBudgetCategoryName, setEditingBudgetCategoryName, editingBudgetAmount, setEditingBudgetAmount, handleStartBudgetEdit, handleCreateMonthlyBudget, handleSaveBudgetEdit, filteredBudgets
  } = useBudgetsGoalsForms({ invalidateMoneyData, activeCategories, activeExpenseCategories, budgets });
  const upsertPortfolioAllocationTarget = trpc.finance.upsertPortfolioAllocationTarget.useMutation({
    onSuccess: () => void utils.finance.listPortfolioAllocationTargets.invalidate()
  });
  const createProfile = trpc.system.createProfile.useMutation({ onSuccess: () => void utils.system.profiles.invalidate() });
  const switchProfile = trpc.system.switchProfile.useMutation({
    onSuccess: () => {
      // Przeładowujemy wyłącznie warstwę interfejsu. Proces aplikacji i nowe
      // połączenie z bazą pozostają uruchomione w tle. Nowy profil zaczyna od Dashboardu
      // (adres #/… przetrwałby przeładowanie i otworzył ostatnią zakładkę poprzedniego profilu).
      window.history.replaceState(window.history.state, '', buildRouteHash({ tab: TAB.DASHBOARD }));
      window.location.reload();
    }
  });
  const unlockApp = trpc.system.unlockApp.useMutation({
    onSuccess: () => {
      setAppUnlocked(true);
    }
  });
  const {
    newAppPassword, setNewAppPassword, newAppPasswordRepeat, setNewAppPasswordRepeat, clearAppPasswordValue, setClearAppPasswordValue, setAppPassword, clearAppPassword
  } = useAppPasswordForms({ utils, setAppUnlocked });




  const [quotePrice, setQuotePrice] = useState('100,00');








  const handleRestoreBackup = (backup: BackupDto): void => {
    const confirmed = window.confirm(
      `Przywrócić backup "${backup.fileName}"?\n\nPrzywrócenie poprzednich ustawień spowoduje nadpisanie aktualnej bazy danych. Przed przywróceniem aplikacja utworzy kopię bezpieczeństwa aktualnej bazy.\n\nPo przywróceniu uruchom aplikację ponownie.`
    );
    if (!confirmed) return;
    restoreBackup.mutate({ path: backup.path, confirmation: 'Potwierdzam przywrócenie backupu' });
  };












  const {
    importInstitution, setImportInstitution, importAccountId, setImportAccountId, importPreview, setImportPreview, importFilePayload, setImportFilePayload, importMappingDraft, setImportMappingDraft, customParserName, setCustomParserName, assignCustomParser, setAssignCustomParser, importResult, setImportResult, createTransaction, desc, setDesc, manualCounterpartyName, setManualCounterpartyName, manualOperationType, setManualOperationType, manualTransactionDate, setManualTransactionDate, amount, setAmount, type, setType, categoryId, setCategoryId, previewImport, importTransactions, handleAddTransaction, handleImportFile, handleConfirmImport
  } = useAccountTransactionForms({ invalidateMoneyData, utils, accounts, visibleAccounts, activeAccount, updateAccount, profiles, setOnboardingStep, setOnboardingOpen });






  const {
    deleteOpenPosition, deleteTrade, updateInstrument, saveQuote, editingTickerInstrumentId, setEditingTickerInstrumentId, editingTickerValue, setEditingTickerValue, editingProviderSymbol, setEditingProviderSymbol, editingQuoteProvider, setEditingQuoteProvider, handleStartTickerEdit, handleSaveTicker, handleDeleteOpenPosition, handleDeletePositionLot
  } = usePositionEditing({ invalidateMoneyData });

  const {
    brokerAccountPanel, setBrokerAccountPanel, brokerAccountNameDraft, setBrokerAccountNameDraft, brokerInstitutionDraft, setBrokerInstitutionDraft, brokerCurrencyDraft, setBrokerCurrencyDraft, createBrokerAccount, newBrokerName, setNewBrokerName, newBrokerInstitution, setNewBrokerInstitution, newBrokerCurrency, setNewBrokerCurrency, handleSaveBrokerAccount
  } = useBrokerAccountForms({ invalidateMoneyData, selectedPortfolioAccount, setSelectedPortfolioAccountId, updateAccount });




  const {
    brokerImportPreview, setBrokerImportPreview, brokerImportFilePayload, setBrokerImportFilePayload, brokerImportMappingDraft, setBrokerImportMappingDraft, brokerImportResult, setBrokerImportResult, brokerImportAutoFundCash, setBrokerImportAutoFundCash, brokerImportProfileName, setBrokerImportProfileName, importXtb, previewBrokerTradeImport, importBrokerTrades, handleXtbImport, handleBrokerTradeImportFile, handleRefreshBrokerPreview, handleConfirmBrokerTradeImport
  } = useBrokerImport({ invalidateMoneyData, utils, selectedPortfolioAccount });

  const handleCategoriesRulesImport = async (file: File): Promise<void> => {
    const payload = await readImportFilePayload(file);
    if (!payload) return;
    importCategoriesAndRules.mutate(payload);
  };




  const categoryNameById = useMemo(() => new Map((categories.data ?? []).map((category) => [category.id, category.name])), [categories.data]);
  const accountNameById = useMemo(() => new Map((accounts.data ?? []).map((account) => [account.id, account.name])), [accounts.data]);
  const dailyChangeByInstrumentId = useMemo<Map<string, number>>(() => new Map((portfolio.data?.positions ?? []).flatMap((position) => position.dailyChangePct === null || position.dailyChangePct === undefined ? [] : [[position.instrumentId, Number(position.dailyChangePct)] as const])), [portfolio.data?.positions]);
  const activeBonds = useMemo(() => (bonds.data ?? []).filter(b => !b.payout), [bonds.data]);
  const activeDeposits = useMemo(() => (bankDeposits.data ?? []).filter(d => !d.payout), [bankDeposits.data]);
  const depositUnrealizedPnl = useMemo(() => ({
    amountMinor: activeDeposits.reduce((sum,deposit)=>sum+savingPlnMinor(deposit,'interestToDate'),0n).toString(),
    currency: 'PLN'
  }), [activeDeposits]);
  const ruleSearchLower = ruleSearch.trim().toLowerCase();
  const visibleRules = useMemo(() => (rules.data ?? []).filter((rule) => {
    const categoryName = categoryNameById.get(rule.categoryId) ?? rule.categoryId;
    return !ruleSearchLower
      || rule.pattern.toLowerCase().includes(ruleSearchLower)
      || categoryName.toLowerCase().includes(ruleSearchLower)
      || RULE_FIELD_LABELS[rule.field].toLowerCase().includes(ruleSearchLower);
  }), [categoryNameById, ruleSearchLower, rules.data]);
  const transactionTableRows = useMemo(() => (transactions.data?.items ?? []).map((tx) => {
    const categoryName = tx.categoryId ? categoryNameById.get(tx.categoryId) ?? 'Brak' : 'Brak';
    return {
      source: tx,
      account: accountNameById.get(tx.accountId) ?? '\u2014',
      title: tx.transactionTitle ?? tx.description,
      counterparty: tx.counterpartyName ?? '\u2014',
      operationType: tx.operationType ?? '\u2014',
      date: formatDateISO(tx.bookingDate),
      type: TRANSACTION_TYPE_LABELS[tx.type],
      category: categoryName,
      amount: formatMoney(tx.amount),
      amountSort: Number(BigInt(tx.amount.amountMinor))
    };
  }), [accountNameById, categoryNameById, transactions.data?.items]);
  const transactionFilterOptions = useMemo(() => transactionFilterOptionsWithDictionaries(buildColumnOptions(transactionTableRows, TRANSACTION_COLUMNS), visibleAccounts, categories.data ?? []), [transactionTableRows, visibleAccounts, categories.data]);

  const selectedClosedPositions = useMemo(() => displayedBrokerSummaries.flatMap((summary) => summary.closedPositions).filter((position) => {
    const rawType = String(position.rawType ?? '').toLocaleLowerCase('pl-PL');
    const isTransfer = rawType.includes('transfer') || rawType.includes('deposit') || rawType.includes('withdraw') || rawType.includes('wpłata') || rawType.includes('wypłata');
    return !isTransfer && Boolean(position.positionId) && Boolean(position.ticker);
  }), [displayedBrokerSummaries]);
  const brokerAccountNameById = useMemo(() => new Map(brokerAccountSummaries.map((summary) => [summary.accountId, summary.accountName])), [brokerAccountSummaries]);
  const brokerAccountCurrencyById = useMemo(() => new Map(brokerAccountSummaries.map((summary) => [summary.accountId, summary.currency])), [brokerAccountSummaries]);
  const selectedPositions = useMemo(() => displayedBrokerSummaries.length > 0 ? displayedBrokerSummaries.flatMap((summary) => summary.positions) : portfolio.data?.positions ?? [], [displayedBrokerSummaries, portfolio.data?.positions]);
  const portfolioMetricCurrency = displayedBrokerSummaries[0]?.currency ?? selectedPositions[0]?.value.currency ?? 'PLN';
  const portfolioFxRates = useMemo(() => new Map((portfolio.data?.fxRatesPln ?? [{ currency: 'PLN', rate: 1 }]).map((fxRate) => [fxRate.currency, fxRate.rate])), [portfolio.data?.fxRatesPln]);
  const portfolioDisplayCurrency = isAllBrokerAccountsSelected ? 'PLN' : portfolioMetricCurrency;
  const portfolioMoneyMinor = (money: { amountMinor: string; currency: string }): string => {
    if (!isAllBrokerAccountsSelected) return money.amountMinor;
    return (moneyPlnMinor(money,portfolioFxRates) ?? 0n).toString();
  };
  const includeOpenPortfolio = portfolioStatusFilter === 'OPEN' || portfolioStatusFilter === 'ALL';
  const includeClosedPortfolio = portfolioStatusFilter === 'CLOSED' || portfolioStatusFilter === 'ALL';
  const openPortfolioRows = useMemo(() => selectedPositions.filter((p) => p.status === 'OPEN'), [selectedPositions]);
  const portfolioDailyMarketChangePct = useMemo(() => {
    let currentValue = 0;
    let previousValue = 0;
    for (const position of openPortfolioRows) {
      const dailyChangePct = Number(position.dailyChangePct ?? dailyChangeByInstrumentId.get(position.instrumentId));
      if (!Number.isFinite(dailyChangePct) || !position.currentPrice) continue;
      const value = Number(BigInt(portfolioMoneyMinor(position.value))) / 100;
      const previous = value / (1 + dailyChangePct / 100);
      if (!Number.isFinite(previous) || previous <= 0) continue;
      currentValue += value;
      previousValue += previous;
    }
    if (previousValue <= 0) return refreshMarketPrices.data?.dailyChangePct ?? null;
    return (currentValue - previousValue) / previousValue * 100;
  }, [dailyChangeByInstrumentId, openPortfolioRows, portfolioMoneyMinor, refreshMarketPrices.data?.dailyChangePct]);
  const openPositionTableRows = useMemo(() => openPortfolioRows.map((p) => {
    const dailyChangePct = p.dailyChangePct ?? dailyChangeByInstrumentId.get(p.instrumentId) ?? null;
    return ({
    source: p,
    status: POSITION_STATUS_LABELS[p.status],
    account: brokerAccountNameById.get(p.accountId) ?? '\u2014',
    ticker: p.ticker,
    tickerTooltip: [
      `Źródło ceny: ${p.quoteSource ?? 'brak aktualnego notowania'}`,
      `Wybrany dostawca: ${p.quoteProvider === 'AUTO' ? 'Automatycznie' : p.quoteProvider}`,
      `Symbol pobierania: ${p.providerSymbol || p.ticker}`,
      p.quoteDate ? `Data notowania: ${formatDateISO(p.quoteDate)}` : null
    ].filter(Boolean).join('\n'),
    name: p.name,
    openedAt: formatDateShort(p.openedAt),
    quantity: p.quantity,
    avgPrice: formatMoney(p.avgPrice),
    currentPrice: p.currentPrice ? formatMoney(p.currentPrice) : 'popraw ticker',
    value: formatMoney(p.value),
    pnl: formatMoney(p.pnl),
    returnPct: `${p.returnPct.toFixed(2)}%`,
    dailyChangePct: dailyChangePct === null || dailyChangePct === undefined ? '\u2014' : `${dailyChangePct.toFixed(2)}%`,
    lots: (p.lots ?? []).map((lot) => {
      const purchaseMinor = BigInt(lot.value.amountMinor);
      const currentValueMinor = p.currentPrice ? quantityToScaled(lot.quantity) * BigInt(p.currentPrice.amountMinor) / QUANTITY_SCALE : null;
      const pnlMinor = currentValueMinor === null ? null : currentValueMinor - purchaseMinor;
      const returnPct = pnlMinor === null || purchaseMinor === 0n ? null : Number(pnlMinor) / Number(purchaseMinor) * 100;
      return {
        id: lot.id,
        originalQuantity: lot.originalQuantity,
        executedAt: formatDateShort(lot.executedAt),
        side: TRADE_SIDE_LABELS[lot.side],
        quantity: lot.quantity,
        price: formatMoney(lot.price),
        purchaseAmount: formatMoney(lot.value),
        commission: formatMoney(lot.commission),
        tax: formatMoney(lot.tax),
        pnl: pnlMinor === null ? '\u2014' : formatMoneyMinor(pnlMinor.toString(), lot.value.currency),
        pnlSort: pnlMinor === null ? 0 : Number(pnlMinor),
        returnPct: returnPct === null ? '\u2014' : `${returnPct.toFixed(2)}%`,
        returnPctSort: returnPct ?? 0,
        dailyChangePct: dailyChangePct === null || dailyChangePct === undefined ? '\u2014' : `${dailyChangePct.toFixed(2)}%`,
        dailyChangePctSort: dailyChangePct ?? 0,
        currentPrice: p.currentPrice ? formatMoney(p.currentPrice) : 'popraw ticker',
        value: currentValueMinor === null ? '\u2014' : formatMoneyMinor(currentValueMinor.toString(), p.currentPrice?.currency ?? lot.value.currency)
      };
    }),
    quantitySort: Number(p.quantity),
    avgPriceSort: Number(BigInt(p.avgPrice.amountMinor)),
    currentPriceSort: p.currentPrice ? Number(BigInt(p.currentPrice.amountMinor)) : 0,
    valueSort: Number(BigInt(p.value.amountMinor)),
    pnlSort: Number(BigInt(p.pnl.amountMinor)),
    returnPctSort: p.returnPct,
    dailyChangePctSort: dailyChangePct ?? 0
  });
  }), [brokerAccountNameById, dailyChangeByInstrumentId, openPortfolioRows]);
  const openPositionFilterOptions = useMemo(() => buildColumnOptions(openPositionTableRows, OPEN_POSITION_COLUMNS), [openPositionTableRows]);
  const closedPositionTableRows = useMemo(() => selectedClosedPositions.map((p) => ({
    source: p,
    account: brokerAccountNameById.get(p.accountId) ?? '\u2014',
    instrumentName: p.instrumentName,
    ticker: p.ticker,
    category: p.category ?? '\u2014',
    type: p.rawType ?? TRADE_SIDE_LABELS[p.side],
    product: p.product ?? '\u2014',
    openTime: formatDateShort(p.openTime),
    closeTime: formatDateShort(p.closeTime),
    volume: p.volume,
    openPrice: formatMoney(p.openPrice),
    closePrice: formatMoney(p.closePrice),
    purchaseValue: formatMoney(p.purchaseValue),
    saleValue: formatMoney(p.saleValue),
    grossProfit: formatMoney(p.grossProfit),
    profitLoss: formatMoney(p.profitLoss),
    volumeSort: Number(p.volume),
    openPriceSort: Number(BigInt(p.openPrice.amountMinor)),
    closePriceSort: Number(BigInt(p.closePrice.amountMinor)),
    purchaseValueSort: Number(BigInt(p.purchaseValue.amountMinor)),
    saleValueSort: Number(BigInt(p.saleValue.amountMinor)),
    grossProfitSort: Number(BigInt(p.grossProfit.amountMinor)),
    profitLossSort: Number(BigInt(p.profitLoss.amountMinor))
  })), [brokerAccountNameById, selectedClosedPositions]);
  const closedPositionFilterOptions = useMemo(() => buildColumnOptions(closedPositionTableRows, CLOSED_POSITION_COLUMNS), [closedPositionTableRows]);
  const filteredOpenPortfolioRows = useMemo(() => filterSortRows(openPositionTableRows, deferredOpenPositionFilters, positionSort.key, positionSort.dir, (row, key) => {
    if (key === 'quantity') return row.quantitySort;
    if (key === 'avgPrice') return row.avgPriceSort;
    if (key === 'currentPrice') return row.currentPriceSort;
    if (key === 'value') return row.valueSort;
    if (key === 'pnl') return row.pnlSort;
    if (key === 'returnPct') return row.returnPctSort;
    if (key === 'dailyChangePct') return row.dailyChangePctSort;
    return row[key as OpenPositionFilterKey];
  }), [deferredOpenPositionFilters, openPositionTableRows, positionSort.dir, positionSort.key]);
  const filteredClosedPortfolioRows = useMemo(() => {
    const regularFilters = { ...deferredClosedPositionFilters, profitLoss: '' };
    return filterSortRows(closedPositionTableRows, regularFilters, positionSort.key, positionSort.dir, (row, key) => {
      if (key === 'volume') return row.volumeSort;
      if (key === 'openPrice') return row.openPriceSort;
      if (key === 'closePrice') return row.closePriceSort;
      if (key === 'purchaseValue') return row.purchaseValueSort;
      if (key === 'saleValue') return row.saleValueSort;
      if (key === 'grossProfit') return row.grossProfitSort;
      if (key === 'profitLoss') return row.profitLossSort;
      return row[key as ClosedPositionFilterKey];
    }).filter((row) => matchesProfitLossSignFilter(row.profitLossSort, deferredClosedPositionFilters.profitLoss));
  }, [deferredClosedPositionFilters, closedPositionTableRows, positionSort.dir, positionSort.key]);
  const currentPortfolioMetrics = calculatePortfolioSnapshotMetrics(portfolio.data,isAllBrokerAccountsSelected ? undefined : selectedBrokerSummary?.accountId);
  const closedPositionsPnlMinor = sumMinor(selectedClosedPositions.map((p) => portfolioMoneyMinor(isAllBrokerAccountsSelected ? p.pln?.profitLoss ?? p.profitLoss : p.profitLoss)));
  // Zysk/strata z pozycji zamkniętych w bieżącym roku (kafel Portfela); całość jako podpis.
  const closedPositionsYearPnlMinor = sumMinor(selectedClosedPositions.filter((p) => String(p.closeTime ?? '').slice(0, 4) === String(new Date().getFullYear())).map((p) => portfolioMoneyMinor(isAllBrokerAccountsSelected ? p.pln?.profitLoss ?? p.profitLoss : p.profitLoss)));
  const displayedBrokerCashMinor = sumMinor(displayedBrokerSummaries.map((summary) => portfolioMoneyMinor(summary.cashBalance)));
  const displayedBrokerNetDepositsMinor = sumMinor(displayedBrokerSummaries.map((summary) => portfolioMoneyMinor(isAllBrokerAccountsSelected ? summary.netDepositsPln ?? summary.netDeposits : summary.netDeposits)));
  const displayedBrokerPositionsMinor = sumMinor(displayedBrokerSummaries.map((summary) => portfolioMoneyMinor(summary.portfolioValue)));
  const displayedBrokerDividendMinor = sumMinor(displayedBrokerSummaries.map((summary) => portfolioMoneyMinor(summary.dividendNet)));
  const displayedBrokerOpenPositionsCount = displayedBrokerSummaries.reduce((sum, summary) => sum + summary.openPositionsCount, 0);
  const marketRefreshInput = useMemo(() => {
    const accountIds = displayedBrokerSummaries.map((summary) => summary.accountId);
    const instrumentIds = Array.from(new Set(openPortfolioRows.map((position) => position.instrumentId)));
    return {
      source: 'STOOQ' as const,
      accountIds: accountIds.length > 0 ? accountIds : undefined,
      instrumentIds: instrumentIds.length > 0 ? instrumentIds : undefined
    };
  }, [displayedBrokerSummaries, openPortfolioRows]);
  const companyAllocation = useMemo(() => buildCompanyAllocation(
    includeOpenPortfolio ? openPortfolioRows.map((row) => ({ ...row, value: { amountMinor: portfolioMoneyMinor(row.value) }, pnl: { amountMinor: portfolioMoneyMinor(row.pnl) } })) : [],
    includeClosedPortfolio ? selectedClosedPositions.map((row) => ({ ...row, saleValue: { amountMinor: portfolioMoneyMinor(row.saleValue) }, profitLoss: { amountMinor: portfolioMoneyMinor(row.profitLoss) } })) : []
  ), [includeClosedPortfolio, includeOpenPortfolio, openPortfolioRows, portfolioFxRates, selectedClosedPositions, isAllBrokerAccountsSelected]);
  const savingsBondValueMinor = activeBonds.reduce((sum,bond)=>sum+savingPlnMinor(bond,'currentValue'),0n);
  const savingsDepositValueMinor = activeDeposits.reduce((sum,deposit)=>sum+savingPlnMinor(deposit,'principal')+savingPlnMinor(deposit,'interestToDate'),0n);
  const savingsCurrentValueMinor = sumMinor([
    savingsBondValueMinor.toString(),
    savingsDepositValueMinor.toString()
  ]);
  const savingsCurrentProfitMinor = sumMinor([
    ...activeBonds.map((bond) => savingPlnMinor(bond,'accruedInterest').toString()),
    ...activeDeposits.map((deposit) => savingPlnMinor(deposit,'interestToDate').toString())
  ]);
  const savingsPeriodProfitMinor = sumMinor([
    ...activeBonds.map((bond) => (savingPlnMinor(bond,'projectedRedemptionValue') - savingPlnMinor(bond,'nominalValue') * BigInt(bond.quantity)).toString()),
    ...activeDeposits.map((deposit) => (savingPlnMinor(deposit,'projectedValue')-savingPlnMinor(deposit,'principal')).toString())
  ]);
  const nextSavingEnd = useMemo(() => {
    const items = [
      ...activeBonds.map((bond) => ({ date: bond.maturityDate, label: bond.seriesCode })),
      ...activeDeposits.map((deposit) => ({ date: deposit.maturityDate, label: deposit.name }))
    ].filter((item) => new Date(item.date).getTime() >= Date.now());
    return items.sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime())[0] ?? null;
  }, [activeBonds, activeDeposits]);
  const chartPalette = useMemo(() => chartPaletteFor(mode, theme.palette), [mode, theme]);
  // Tryb kolorów kategorii; zostaje jako zależność useMemo wykresów (przeliczenie po zmianie motywu).
  const chartCategoryMode = mode;
  const chartContext = useMemo(() => ({ palette: chartPalette, categoryMode: mode, paperColor: theme.palette.background.paper, errorColor: theme.palette.error.main }), [chartPalette, mode, theme]);
  const companyAllocationPnlChart = useMemo(() => buildCompanyAllocationPnlChart(chartContext, { companyAllocation, portfolioDisplayCurrency }), [companyAllocation, portfolioDisplayCurrency, theme]);
  const cashOperations = useMemo(() => displayedBrokerSummaries.flatMap((summary) => summary.recentCashOperations), [displayedBrokerSummaries]);
  const cashOperationTableRows = useMemo(() => cashOperations.map((op) => ({
    source: op,
    date: formatDateISO(op.time),
    account: brokerAccountNameById.get(op.accountId) ?? '\u2014',
    type: op.rawType,
    ticker: op.ticker ?? '\u2014',
    description: op.comment ?? op.instrumentName ?? '\u2014',
    amount: formatMoney({ amountMinor: op.amount.amountMinor, currency: brokerAccountCurrencyById.get(op.accountId) ?? op.amount.currency }),
    amountSort: Number(BigInt(op.amount.amountMinor))
  })), [brokerAccountCurrencyById, brokerAccountNameById, cashOperations]);
  const cashOperationFilterOptions = useMemo(() => buildColumnOptions(cashOperationTableRows, CASH_OPERATION_COLUMNS), [cashOperationTableRows]);
  const filteredCashOperations = useMemo(() => filterSortRows(cashOperationTableRows, deferredCashOperationFilters, cashOperationSort.key, cashOperationSort.dir, (row, key) => key === 'amount' ? row.amountSort : readCellValue(row, key)), [deferredCashOperationFilters, cashOperationSort.dir, cashOperationSort.key, cashOperationTableRows]);
  const cashOpsPageCount = Math.max(1, Math.ceil(filteredCashOperations.length / cashOpsLimit));
  const pagedCashOperations = useMemo(() => filteredCashOperations.slice(cashOpsPage * cashOpsLimit, cashOpsPage * cashOpsLimit + cashOpsLimit), [cashOpsLimit, cashOpsPage, filteredCashOperations]);
  const portfolioAnalyticsAccountOptions = useMemo(() => {
    const fromSeries = (portfolioAnalytics.data?.accountSeriesByMonth ?? []).map((point) => ({ id: point.accountId ?? '', name: point.accountName }));
    const fromAccounts = (accounts.data ?? []).map((account) => ({ id: account.id, name: account.type === 'INVESTMENT' ? `${account.name}  · portfel` : account.name }));
    const map = new Map<string, string>();
    [...fromAccounts, ...fromSeries].forEach((item) => { if (item.id) map.set(item.id, item.name); });
    return Array.from(map.entries()).map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name, 'pl'));
  }, [accounts.data, portfolioAnalytics.data?.accountSeriesByMonth]);
  const closedInvestmentTableRows = useMemo(() => (portfolioAnalytics.data?.closedInvestments ?? []).map((x) => ({
    source: x,
    account: brokerAccountNameById.get(x.accountId) ?? '\u2014',
    ticker: x.ticker,
    instrumentName: x.instrumentName,
    openTime: formatDateISO(x.openTime),
    closeTime: formatDateISO(x.closeTime),
    volume: x.volume,
    purchaseValue: x.pln ? formatMoney(x.pln.purchaseValue) : formatMoney(x.purchaseValue),
    saleValue: x.pln ? formatMoney(x.pln.saleValue) : formatMoney(x.saleValue),
    profitLoss: x.pln ? formatMoney(x.pln.profitLoss) : formatMoney(x.profitLoss),
    returnPct: `${x.returnPct.toFixed(2)}%`,
    volumeSort: Number(x.volume),
    purchaseValueSort: Number(BigInt(x.pln?.purchaseValue.amountMinor ?? (x.purchaseValue.currency === 'PLN' ? x.purchaseValue.amountMinor : '0'))),
    saleValueSort: Number(BigInt(x.pln?.saleValue.amountMinor ?? (x.saleValue.currency === 'PLN' ? x.saleValue.amountMinor : '0'))),
    profitLossSort: Number(BigInt(x.pln?.profitLoss.amountMinor ?? (x.profitLoss.currency === 'PLN' ? x.profitLoss.amountMinor : '0'))),
    returnPctSort: x.returnPct
  })), [brokerAccountNameById, portfolioAnalytics.data?.closedInvestments]);
  const accountScopedClosedInvestmentRows = useMemo(() => closedInvestmentTableRows.filter((row) => {
    if (portfolioAnalyticsAccountId && row.source.accountId !== portfolioAnalyticsAccountId) return false;
    const closedDate = String(row.source.closeTime ?? '').slice(0, 10);
    if (portfolioDateFrom && closedDate < portfolioDateFrom) return false;
    if (portfolioDateTo && closedDate > portfolioDateTo) return false;
    return true;
  }), [closedInvestmentTableRows, portfolioAnalyticsAccountId, portfolioDateFrom, portfolioDateTo]);
  const closedInvestmentFilterOptions = useMemo(() => buildColumnOptions(accountScopedClosedInvestmentRows, CLOSED_INVESTMENT_COLUMNS), [accountScopedClosedInvestmentRows]);
  const filteredClosedInvestmentRows = useMemo(() => {
    const regularFilters = { ...deferredClosedInvestmentFilters, profitLoss: '', returnPct: '' };
    return filterSortRows(accountScopedClosedInvestmentRows, regularFilters, closedInvestmentSort.key, closedInvestmentSort.dir, (row, key) => {
      if (key === 'volume') return row.volumeSort;
      if (key === 'purchaseValue') return row.purchaseValueSort;
      if (key === 'saleValue') return row.saleValueSort;
      if (key === 'profitLoss') return row.profitLossSort;
      if (key === 'returnPct') return row.returnPctSort;
      return row[key as ClosedInvestmentFilterKey];
    }).filter((row) => matchesProfitLossSignFilter(row.profitLossSort, deferredClosedInvestmentFilters.profitLoss) && matchesReturnPctRangeFilter(row.returnPctSort, deferredClosedInvestmentFilters.returnPct));
  }, [accountScopedClosedInvestmentRows, deferredClosedInvestmentFilters, closedInvestmentSort.dir, closedInvestmentSort.key]);
  const closedInvestmentsExport = useMemo(() => ({
    headers: ['Konto', 'Ticker', 'Instrument', 'Otwarcie', 'Zamknięcie', 'Wolumen', 'Wartość zakupu (PLN)', 'Wartość sprzedaży (PLN)', 'Wynik (PLN)', 'Stopa zwrotu (%)'],
    rows: filteredClosedInvestmentRows.map((row) => [row.account, row.ticker, row.instrumentName, row.openTime, row.closeTime, Number(row.volume), Number((row.purchaseValueSort / 100).toFixed(2)), Number((row.saleValueSort / 100).toFixed(2)), Number((row.profitLossSort / 100).toFixed(2)), Number(row.returnPctSort.toFixed(2))])
  }), [filteredClosedInvestmentRows]);
  const closedInvestmentsSummary = useMemo(() => {
    const purchaseMinor = filteredClosedInvestmentRows.reduce((sum, row) => sum + BigInt(Math.round(row.purchaseValueSort)), 0n);
    const saleMinor = filteredClosedInvestmentRows.reduce((sum, row) => sum + BigInt(Math.round(row.saleValueSort)), 0n);
    const profitMinor = filteredClosedInvestmentRows.reduce((sum, row) => sum + BigInt(Math.round(row.profitLossSort)), 0n);
    return {
      purchase: formatMoney({ amountMinor: purchaseMinor.toString(), currency: 'PLN' }),
      sale: formatMoney({ amountMinor: saleMinor.toString(), currency: 'PLN' }),
      profit: formatMoney({ amountMinor: profitMinor.toString(), currency: 'PLN' }),
      returnPct: purchaseMinor === 0n ? 0 : Number(profitMinor) / Number(purchaseMinor) * 100
    };
  }, [filteredClosedInvestmentRows]);
  const closedInvestmentsPageCount = Math.max(1, Math.ceil(filteredClosedInvestmentRows.length / closedInvestmentsLimit));
  const pagedClosedInvestments = useMemo(() => filteredClosedInvestmentRows.slice(closedInvestmentsPage * closedInvestmentsLimit, closedInvestmentsPage * closedInvestmentsLimit + closedInvestmentsLimit), [closedInvestmentsLimit, closedInvestmentsPage, filteredClosedInvestmentRows]);
  const closedInvestmentTickerPnlRows = useMemo(() => {
    const grouped = new Map<string, number>();
    filteredClosedInvestmentRows.forEach((row) => grouped.set(row.ticker, (grouped.get(row.ticker) ?? 0) + row.profitLossSort));
    return Array.from(grouped.entries()).map(([ticker, profitLossSort]) => ({ ticker, profitLossSort })).sort((a, b) => Math.abs(b.profitLossSort) - Math.abs(a.profitLossSort)).slice(0, 12);
  }, [filteredClosedInvestmentRows]);
  const accountScopedOpenPositionRows = useMemo(() => openPositionTableRows.filter((row) => !portfolioAnalyticsAccountId || row.source.accountId === portfolioAnalyticsAccountId), [openPositionTableRows, portfolioAnalyticsAccountId]);
  const topOpenReturnRows = useMemo(() => accountScopedOpenPositionRows.slice().sort((a, b) => b.returnPctSort - a.returnPctSort).slice(0, 10), [accountScopedOpenPositionRows]);
  const reportAmountPln = useCallback((amount: string, currency = 'PLN'): bigint => {
    return currency === 'PLN' ? BigInt(amount) : 0n;
  }, [portfolioFxRates]);
  const portfolioAnalyticsSeriesByMonth = useMemo(() => {
    const rows = (portfolioAnalytics.data?.accountSeriesByMonth ?? []).filter((row) => {
      if (portfolioAnalyticsAccountId && row.accountId !== portfolioAnalyticsAccountId) return false;
      const periodDate = `${row.period}-01`;
      if (portfolioDateFrom && periodDate < portfolioDateFrom.slice(0, 7) + '-01') return false;
      if (portfolioDateTo && periodDate > portfolioDateTo.slice(0, 7) + '-01') return false;
      return true;
    });
    return sumAccountSeriesByPeriod(rows);
  }, [portfolioAnalytics.data?.accountSeriesByMonth, portfolioAnalyticsAccountId, portfolioDateFrom, portfolioDateTo, reportAmountPln]);
  const portfolioAnalyticsSeriesByYear = useMemo(() => {
    const rows = (portfolioAnalytics.data?.accountSeriesByYear ?? []).filter((row) => {
      if (portfolioAnalyticsAccountId && row.accountId !== portfolioAnalyticsAccountId) return false;
      if (portfolioDateFrom && row.period < portfolioDateFrom.slice(0, 4)) return false;
      if (portfolioDateTo && row.period > portfolioDateTo.slice(0, 4)) return false;
      return true;
    });
    return sumAccountSeriesByPeriod(rows);
  }, [portfolioAnalytics.data?.accountSeriesByYear, portfolioAnalyticsAccountId, portfolioDateFrom, portfolioDateTo, reportAmountPln]);
  const portfolioAnalyticsSeriesByWeek = useMemo(() => {
    const rows = (portfolioAnalytics.data?.accountSeriesByWeek ?? []).filter((row) => {
      if (portfolioAnalyticsAccountId && row.accountId !== portfolioAnalyticsAccountId) return false;
      if (portfolioTrendYear !== 'ALL' && !row.period.startsWith(`${portfolioTrendYear}-`)) return false;
      return true;
    });
    return sumAccountSeriesByPeriod(rows);
  }, [portfolioAnalytics.data?.accountSeriesByWeek, portfolioAnalyticsAccountId, portfolioTrendYear, reportAmountPln]);
  const portfolioAnalyticsSeriesByDay = useMemo(() => {
    const rows = (portfolioAnalytics.data?.accountSeriesByDay ?? []).filter((row) => {
      if (portfolioAnalyticsAccountId && row.accountId !== portfolioAnalyticsAccountId) return false;
      if (portfolioDateFrom && row.period < portfolioDateFrom) return false;
      if (portfolioDateTo && row.period > portfolioDateTo) return false;
      return true;
    });
    return sumAccountSeriesByPeriod(rows);
  }, [portfolioAnalytics.data?.accountSeriesByDay, portfolioAnalyticsAccountId, portfolioDateFrom, portfolioDateTo, reportAmountPln]);
  const portfolioTrendYears = useMemo(() => Array.from(new Set((portfolioAnalytics.data?.accountSeriesByMonth ?? []).map((row) => row.period.slice(0, 4)))).sort().reverse(), [portfolioAnalytics.data?.accountSeriesByMonth]);
  const portfolioTrendSeries = useMemo(() => {
    const rows = portfolioTrendGranularity === 'DAY' ? portfolioAnalyticsSeriesByDay : portfolioTrendGranularity === 'WEEK' ? portfolioAnalyticsSeriesByWeek : portfolioTrendGranularity === 'YEAR' ? portfolioAnalyticsSeriesByYear : portfolioAnalyticsSeriesByMonth;
    return portfolioTrendYear === 'ALL' || portfolioTrendGranularity === 'DAY' || portfolioTrendGranularity === 'WEEK' ? rows : rows.filter((row) => row.period.startsWith(portfolioTrendYear));
  }, [portfolioAnalyticsSeriesByDay, portfolioAnalyticsSeriesByMonth, portfolioAnalyticsSeriesByWeek, portfolioAnalyticsSeriesByYear, portfolioTrendGranularity, portfolioTrendYear]);
  const scopedPortfolioReturns = useMemo(() => {
    const convert = (amountMinor: string, currency: string): bigint => {
      return moneyPlnMinor({amountMinor,currency},portfolioFxRates) ?? 0n;
    };
    const openCost = accountScopedOpenPositionRows.reduce((sum, row) => sum + convert((BigInt(row.source.value.amountMinor) - BigInt(row.source.pnl.amountMinor)).toString(), row.source.value.currency), 0n);
    const openProfit = accountScopedOpenPositionRows.reduce((sum, row) => sum + convert(row.source.pnl.amountMinor, row.source.pnl.currency), 0n);
    const closedCost = filteredClosedInvestmentRows.reduce((sum, row) => sum + BigInt(row.source.pln?.purchaseValue.amountMinor ?? (row.source.purchaseValue.currency==='PLN' ? row.source.purchaseValue.amountMinor : '0')), 0n);
    const closedProfit = filteredClosedInvestmentRows.reduce((sum, row) => sum + BigInt(row.source.pln?.profitLoss.amountMinor ?? (row.source.profitLoss.currency==='PLN' ? row.source.profitLoss.amountMinor : '0')), 0n);
    const cost = openCost + closedCost; const profit = openProfit + closedProfit;
    const nominalReturnPct = cost === 0n || portfolioAnalytics.data?.fx?.complete === false ? null : Number(profit) / Number(cost) * 100;
    return { nominalReturnPct };
  }, [accountScopedOpenPositionRows, filteredClosedInvestmentRows, portfolioAnalyticsAccountId, portfolioFxRates]);

  const meaningfulDashboardMonthlySeries = useMemo(() => trimLeadingInactiveMonthlySeries(dashboard.data?.monthlySeries ?? []), [dashboard.data?.monthlySeries]);

  const dashboardMonthlySeries = useMemo(() => {
    const rows = meaningfulDashboardMonthlySeries;
    const config = dashboardSettings.data ?? { mode: 'LAST_MONTHS', months: 12, dateFrom: null, dateTo: null, positionRiskProfile: 'BALANCED' as const, refreshOnStartup: true, attentionCenter: { recurringPayments: true, investmentAnalysis: true, deposits: true, bonds: true, liabilities: true, dataQuality: true, budgetsAndGoals: true }, hiddenTiles: [] as string[] };
    if (config.mode === 'ALL') return rows;
    if (config.mode === 'RANGE') {
      const fromMonth = config.dateFrom?.slice(0, 7) ?? '';
      const toMonth = config.dateTo?.slice(0, 7) ?? '';
      return rows.filter((row) => (!fromMonth || row.month >= fromMonth) && (!toMonth || row.month <= toMonth));
    }
    return rows.slice(-Math.max(1, Math.min(120, Number(config.months) || 12)));
  }, [meaningfulDashboardMonthlySeries, dashboardSettings.data]);

  const dashboardMonthKeys = useMemo(() => new Set(dashboardMonthlySeries.map((row) => row.month)), [dashboardMonthlySeries]);

  const moneyChart = useMemo(() => buildDashboardMoneyChart(chartContext, { dashboardMonthlySeries }), [dashboardMonthlySeries, theme]);

  const categoryChart = useMemo(() => buildDashboardCategoryChart(chartContext, { expensesByCategoryMonthly: dashboard.data?.expensesByCategoryMonthly ?? [], dashboardMonthKeys }), [chartCategoryMode, dashboard.data?.expensesByCategoryMonthly, dashboardMonthKeys, theme]);

  const savingsInvestmentRows = useMemo(() => {
    const allocationAccountId = isReportsTab ? portfolioAnalyticsAccountId : '';
    const selectedAccount = (accounts.data ?? []).find((account) => account.id === allocationAccountId) ?? null;
    const hasSelectedAccount = Boolean(allocationAccountId);
    const selectedInvestmentAccount = selectedAccount?.type === 'INVESTMENT';
    const selectedBankAccount = Boolean(selectedAccount && selectedAccount.type !== 'INVESTMENT');
    const zeroPln = { amountMinor: '0', currency: 'PLN' };
    const allocationBroker = (portfolio.data?.xtbAccounts ?? []).find(account => account.accountId === allocationAccountId);
    const allocationPositions = (portfolio.data?.positions ?? []).filter(position => position.status === 'OPEN' && position.accountId === allocationAccountId);
    const allocationPln = (amount: { amountMinor: string; currency: string }): bigint => {
      return moneyPlnMinor(amount,portfolioFxRates) ?? 0n;
    };
    const livePortfolioValue = portfolio.data ? {
      amountMinor: ((portfolio.data.positions ?? []).filter(position => position.status === 'OPEN').reduce((sum, position) => sum + allocationPln(position.value), 0n)
        + (portfolio.data.xtbAccounts ?? []).reduce((sum, account) => sum + allocationPln(account.cashBalance), 0n)).toString(), currency: 'PLN'
    } : dashboard.data?.portfolioValue ?? zeroPln;
    const livePortfolioNetDeposits = portfolio.data ? {
      amountMinor: (portfolio.data.xtbAccounts ?? []).reduce((sum, account) => sum + (account.netDepositsPln ? BigInt(account.netDepositsPln.amountMinor) : allocationPln(account.netDeposits)), 0n).toString(), currency: 'PLN'
    } : dashboard.data?.portfolioNetDepositsPln ?? zeroPln;
    const scopedPortfolioValue = !hasSelectedAccount
      ? livePortfolioValue
      : selectedInvestmentAccount
        ? { amountMinor: (allocationPositions.reduce((sum, position) => sum + allocationPln(position.value), 0n) + (allocationBroker ? allocationPln(allocationBroker.cashBalance) : 0n)).toString(), currency: 'PLN' }
        : zeroPln;
    const scopedBonds = !hasSelectedAccount ? null : selectedBankAccount ? activeBonds.filter((bond) => bond.accountId === allocationAccountId) : [];
    const scopedDeposits = !hasSelectedAccount ? null : selectedBankAccount ? activeDeposits.filter((deposit) => deposit.accountId === allocationAccountId) : [];
    const scopedBondsValue = scopedBonds === null
      ? dashboard.data?.bondsValue ?? zeroPln
      : { amountMinor: scopedBonds.reduce((sum,bond)=>sum+savingPlnMinor(bond,'currentValue'),0n).toString(), currency: 'PLN' };
    const scopedDepositsValue = scopedDeposits === null
      ? dashboard.data?.depositsValue ?? zeroPln
      : { amountMinor: scopedDeposits.reduce((sum,deposit)=>sum+savingPlnMinor(deposit,'principal')+savingPlnMinor(deposit,'interestToDate'),0n).toString(), currency: 'PLN' };
    const portfolioContribution = hasSelectedAccount && selectedInvestmentAccount
      ? { amountMinor: (allocationBroker ? allocationBroker.netDepositsPln ? BigInt(allocationBroker.netDepositsPln.amountMinor) : allocationPln(allocationBroker.netDeposits) : 0n).toString(), currency: 'PLN' }
      : livePortfolioNetDeposits;
    const scopedPositions = !hasSelectedAccount ? portfolio.data?.positions ?? [] : selectedInvestmentAccount ? allocationPositions : [];
    const portfolioUnrealized = !hasSelectedAccount && !portfolio.data
      ? dashboard.data?.portfolioPnl ?? zeroPln
      : { amountMinor: calculateCurrentPortfolioMetrics(scopedPositions, [], allocationPln).unrealizedPnlMinor.toString(), currency: 'PLN' };
    const bondsContribution = scopedBonds === null
      ? { amountMinor: activeBonds.reduce((sum,bond)=>sum+savingPlnMinor(bond,'nominalValue')*BigInt(bond.quantity),0n).toString(), currency: 'PLN' }
      : { amountMinor: scopedBonds.reduce((sum,bond)=>sum+savingPlnMinor(bond,'nominalValue')*BigInt(bond.quantity),0n).toString(), currency: 'PLN' };
    const depositsContribution = scopedDeposits === null
      ? { amountMinor: activeDeposits.reduce((sum,deposit)=>sum+savingPlnMinor(deposit,'principal'),0n).toString(), currency: 'PLN' }
      : { amountMinor: scopedDeposits.reduce((sum,deposit)=>sum+savingPlnMinor(deposit,'principal'),0n).toString(), currency: 'PLN' };
    return withSavingsResults([
      { classKey: 'CASH_BANKS', name: 'Gotówka i banki', value: hasSelectedAccount ? zeroPln : dashboard.data?.cashBalance ?? zeroPln },
      { classKey: 'INVESTMENT_PORTFOLIO', name: 'Portfel inwestycyjny', value: scopedPortfolioValue, contribution: portfolioContribution, unrealized: portfolioUnrealized },
      { classKey: 'GOVERNMENT_BONDS', name: 'Obligacje skarbowe', value: scopedBondsValue, contribution: bondsContribution },
      { classKey: 'BANK_DEPOSITS', name: 'Lokaty bankowe', value: scopedDepositsValue, contribution: depositsContribution }
    ]);
  }, [accounts.data, activeBonds, activeDeposits, dashboard.data, isReportsTab, portfolioAnalyticsAccountId, portfolio.data?.positions, portfolio.data?.xtbAccounts, portfolioFxRates]);

  const savingsInvestmentChart = useMemo(() => buildSavingsInvestmentChart(chartContext, { savingsInvestmentRows }), [savingsInvestmentRows, theme]);

  const portfolioResultChart = useMemo(() => buildPortfolioResultChart(chartContext, { dashboardData: dashboard.data }), [dashboard.data, theme]);

  const dashboardWealthChart = useMemo(() => buildDashboardWealthChart(chartContext, { dashboardData: dashboard.data, customAssetRows: wealthOverview.data?.customAssets ?? [] }), [dashboard.data, wealthOverview.data?.customAssets, theme]);

  const reportMonthlyRows = report.data?.monthly ?? [];
  const meaningfulReportMonthlyRows = useMemo(() => trimLeadingInactiveMonthlySeries(reportMonthlyRows), [reportMonthlyRows]);
  const filteredReportMonthlyRows = useMemo(() => filterMonthlyRowsByPeriod(meaningfulReportMonthlyRows, reportYear, reportMonth), [meaningfulReportMonthlyRows, reportMonth, reportYear]);
  const reportCategoryRows = report.data?.categories ?? [];
  const reportCategoryTransactions = report.data?.categoryTransactions ?? [];
  const {
    currentMonth: reportCurrentMonth, incomeMinor: reportIncomeMinor, expenseMinor: reportExpenseMinor,
    savingsMinor: reportSavingsMinor, savingsRatePct: reportSavingsRatePct
  } = useMemo(() => summarizeLatestMonth(filteredReportMonthlyRows), [filteredReportMonthlyRows]);
  const reportCategoryTotal = reportCategoryRows.reduce((sum, row) => sum + BigInt(row.amountMinor), 0n);
  const reportMonths = filteredReportMonthlyRows.map((row) => row.month);
  const reportSummaryChart = useMemo(() => buildReportSummaryChart(chartContext, { filteredReportMonthlyRows }), [filteredReportMonthlyRows, theme]);
  const reportCategoryStructureChart = useMemo(() => buildReportCategoryStructureChart(chartContext, { reportCategoryRows, reportCategoryTotal }), [chartCategoryMode, reportCategoryRows, reportCategoryTotal, theme]);
  const reportCategoryDonutChart = useMemo(() => buildReportCategoryDonutChart(chartContext, { reportCategoryRows }), [chartCategoryMode, reportCategoryRows, theme]);
  const reportCategoryTableRows = useMemo(() => {
    const total = reportCategoryRows.reduce((sum, row) => sum + BigInt(row.amountMinor), 0n);
    return reportCategoryRows.map((row) => ({
      categoryId: row.categoryId,
      categoryName: row.categoryName,
      amount: formatMoney({ amountMinor: row.amountMinor, currency: 'PLN' }),
      amountSort: Number(BigInt(row.amountMinor)),
      sharePct: total === 0n ? 0 : (Number(BigInt(row.amountMinor)) / Number(total)) * 100,
      transactions: reportCategoryTransactions
        .filter((tx) => tx.categoryId === row.categoryId && tx.categoryName === row.categoryName)
        .slice(0, 20)
        .map((tx) => ({
          id: tx.id,
          categoryId: tx.categoryId,
          date: formatDateISO(tx.bookingDate),
          accountName: tx.accountName,
          counterpartyName: tx.counterpartyName ?? '-',
          title: tx.title,
          operationType: tx.operationType ?? '-',
          amount: formatMoney({ amountMinor: tx.amountPlnMinor ?? (tx.currency === 'PLN' ? tx.amountMinor : '0'), currency: 'PLN' }),
          amountSort: Number(BigInt(tx.amountPlnMinor ?? (tx.currency === 'PLN' ? tx.amountMinor : '0')))
        }))
    }));
  }, [reportCategoryRows, reportCategoryTransactions]);
  const reportComparison = useMemo(() => compareLatestActiveMonth(filteredReportMonthlyRows), [filteredReportMonthlyRows]);
  const reportBudgetRows = useMemo(()=>(reportBudgets.data ?? []).map(row=>row.pln ? {...row,...row.pln} : row),[reportBudgets.data]);
  const topTrendCategories = useMemo(() => [...reportCategoryRows].sort((a, b) => Number(BigInt(b.amountMinor) - BigInt(a.amountMinor))).slice(0, 5), [reportCategoryRows]);
  const reportBudgetChart = useMemo(() => buildReportBudgetChart(chartContext, { reportBudgetRows }), [chartCategoryMode, reportBudgetRows, theme]);
  const reportCategoryMonthlyShareChart = useMemo(() => buildReportCategoryMonthlyShareChart(chartContext, { categoryMonthly: report.data?.categoryMonthly ?? [] }), [chartCategoryMode, report.data?.categoryMonthly, theme]);
  const reportBudgetMonthlyShareChart = useMemo(() => buildReportBudgetMonthlyShareChart(chartContext, { reportBudgetRows }), [chartCategoryMode, reportBudgetRows, theme]);
  const reportCategoryTrendChart = useMemo(() => buildReportCategoryTrendChart(chartContext, { topTrendCategories, reportMonths, categoryMonthly: report.data?.categoryMonthly ?? [] }), [chartCategoryMode, report.data, reportMonths, topTrendCategories, theme]);
  const filteredPortfolioDividends = useMemo(() => (portfolioAnalytics.data?.dividendsByMonth ?? []).filter((row) => {
    const monthDate = `${row.month}-01`;
    if (portfolioDateFrom && monthDate < `${portfolioDateFrom.slice(0, 7)}-01`) return false;
    if (portfolioDateTo && monthDate > `${portfolioDateTo.slice(0, 7)}-01`) return false;
    return true;
  }), [portfolioAnalytics.data?.dividendsByMonth, portfolioDateFrom, portfolioDateTo]);
  const portfolioDividendsChart = useMemo(() => buildPortfolioDividendsChart(chartContext, { filteredPortfolioDividends }), [filteredPortfolioDividends, theme]);
  const portfolioValueVsDepositsChart = useMemo(() => buildPortfolioValueVsDepositsChart(chartContext, { portfolioTrendSeries, portfolioTrendGranularity }), [portfolioTrendGranularity, portfolioTrendSeries, theme]);
  const portfolioProfitLossTrendChart = useMemo(() => buildPortfolioProfitLossTrendChart(chartContext, { portfolioTrendSeries, portfolioTrendGranularity }), [portfolioTrendGranularity, portfolioTrendSeries, theme]);
  const closedProfitChart = useMemo(() => buildClosedProfitChart(chartContext, { closedInvestmentTickerPnlRows }), [closedInvestmentTickerPnlRows, theme]);
  const openReturnChart = useMemo(() => buildOpenReturnChart(chartContext, { topOpenReturnRows }), [topOpenReturnRows, theme]);
  const closedReturnDistributionChart = useMemo(() => buildClosedReturnDistributionChart(chartContext, { filteredClosedInvestmentRows }), [filteredClosedInvestmentRows, theme]);
  const wealthAssetRows = useMemo(() => buildWealthAssetRows(wealthOverview.data), [wealthOverview.data]);
  const wealthAssetsChart = useMemo(() => buildWealthAssetsChart(chartContext, { wealthAssetRows }), [wealthAssetRows, theme]);
  const wealthTrendRows = useMemo(() => buildWealthTrendRows(meaningfulDashboardMonthlySeries, wealthTrendPeriod), [meaningfulDashboardMonthlySeries, wealthTrendPeriod]);
  const wealthTrendChart = useMemo(() => buildWealthTrendChart(chartContext, { wealthTrendRows }), [wealthTrendRows, theme]);
  const portfolioHeatmapChart = useMemo(() => buildPortfolioHeatmapChart(chartContext, { heatmapRows: buildCompanyAllocation(openPortfolioRows as PortfolioPositionLike[], selectedClosedPositions as ClosedPositionLike[]) }), [openPortfolioRows, selectedClosedPositions, theme]);

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const isDesktop = useMediaQuery(theme.breakpoints.up('md'));
  const [sidebarCollapsed, toggleSidebarCollapsed] = useSidebarCollapsed();
  useNavShortcuts((next) => { setTab(next); setSidebarOpen(false); });
  usePaletteShortcut(appAccessGranted, () => setPaletteOpen((value) => !value));

  const paletteCommands = useMemo(() => buildPaletteCommands(mode, {
    onNavigate: (next) => { if (next === TAB.WEALTH) setWealthSection('BUDGETS'); setTab(next); setSidebarOpen(false); },
    onOpenWealthOverview: () => { setWealthSection('WEALTH'); setTab(TAB.WEALTH); setSidebarOpen(false); },
    onOpenSettingsSection: (section) => { setSettingsSection(section); setTab(TAB.SETTINGS); setSidebarOpen(false); },
    onToggleMode: () => setMode(mode === 'dark' ? 'light' : 'dark')
  }), [mode]);

  const historyPosition = useTabHistory(tab, setTab);
  const { navigateHistory } = historyPosition;
  // Ekran, który sam ma dokąd wrócić (karta spółki otwarta w Analizie), ma pierwszeństwo przed poprzednią zakładką.
  const [innerBack, setInnerBackState] = useState<(() => void) | null>(null);
  const setInnerBack = useCallback((back: (() => void) | null) => setInnerBackState(() => back), []);

  const navigateToTab = (next: TabId): void => {
    if (next === TAB.WEALTH) setWealthSection('BUDGETS');
    setTab(next);
    setSidebarOpen(false);
  };
  const goToTourPlace = ({ tab: nextTab, wealthSection: nextWealth, settingsSection: nextSettings }: TourPlace): void => {
    if (nextSettings) setSettingsSection(nextSettings);
    navigateToTab(nextTab);
    if (nextWealth) setWealthSection(nextWealth);
    if (nextTab === TAB.PLANNER) setPlanningSection('RECURRING');
    window.scrollTo(0, 0);
  };
  const finishOnboarding = (): void => {
    try {
      window.localStorage.setItem(profileOnboardingKey(ONBOARDING_DISMISSED_KEY, profiles.data?.activeProfileId), '1');
      window.localStorage.removeItem(profileOnboardingKey(ONBOARDING_STEP_KEY, profiles.data?.activeProfileId));
    } catch { /* Zamknięcie działa także bez localStorage. */ }
    setOnboardingOpen(false);
  };
  const toggleMode = (): void => setMode(mode === 'dark' ? 'light' : 'dark');
  const shownRefresh = refreshWithStoredReport(startupRefresh, lastRefreshReport.data ?? null);
  const openSystemSettings = (): void => { setSettingsSection('SYSTEM'); setTab(TAB.SETTINGS); setSidebarOpen(false); };

  const sidebarContent = (
    <AppSidebar
      mode={mode}
      tab={tab}
      onNavigate={navigateToTab}
      startupRefresh={shownRefresh}
      refreshDisabled={!appAccessGranted}
      onRefresh={() => setStartupRefreshRequestId((value) => value + 1)}
      profiles={profiles.data?.profiles ?? []}
      switchingProfile={switchProfile.isLoading}
      onSwitchProfile={(id) => switchProfile.mutate({ id })}
      onOpenSettings={openSystemSettings}
      onToggleMode={toggleMode}
    />
  );


  if (!appAccessGranted) {
    return (
      <ThemeProvider theme={theme}>
        <CssBaseline />
        <LockScreen
          checking={securityStatus.isLoading}
          checkError={securityStatus.isError ? securityStatus.error.message : null}
          passwordEnabled={Boolean(securityStatus.data?.passwordEnabled)}
          unlocking={unlockApp.isLoading}
          unlockError={unlockApp.isError ? unlockApp.error.message : null}
          onUnlock={(password) => unlockApp.mutate({ password })}
        />
      </ThemeProvider>
    );
  }

  return (
    <ThemeProvider theme={theme}>
      <CssBaseline />
      <OnboardingDialog
        open={onboardingOpen}
        step={onboardingStep}
        onClose={() => setOnboardingOpen(false)}
        creatingProfile={createProfile.isLoading}
        profileError={createProfile.isError ? createProfile.error.message : null}
        onCreateProfile={(name) => createProfile.mutate({ name }, { onSuccess: (created) => { try { window.localStorage.setItem(profileOnboardingKey(ONBOARDING_STEP_KEY, created.id), '1'); } catch { /* Kontynuuj bez zapisu kroku. */ } setOnboardingStep(1); } })}
        account={{ name: newAccountName, institution: newAccountInstitution, type: newAccountType, currency: newAccountCurrency, taxTreatment: newAccountTaxTreatment }}
        onAccountChange={(patch) => {
          if (patch.name !== undefined) setNewAccountName(patch.name);
          if (patch.institution !== undefined) setNewAccountInstitution(patch.institution);
          if (patch.type !== undefined) setNewAccountType(patch.type);
          if (patch.currency !== undefined) setNewAccountCurrency(patch.currency);
          if (patch.taxTreatment !== undefined) setNewAccountTaxTreatment(patch.taxTreatment);
        }}
        accountTypes={ACCOUNT_TYPES}
        accountTypeLabels={ACCOUNT_TYPE_LABELS}
        currencies={CURRENCIES}
        creatingAccount={createAccount.isLoading}
        accountError={createAccount.isError ? createAccount.error.message : null}
        onCreateAccount={() => createAccount.mutate({ name: newAccountName.trim(), institution: newAccountInstitution.trim(), type: newAccountType, currency: newAccountCurrency, ...(newAccountType === 'INVESTMENT' ? { taxTreatment: newAccountTaxTreatment } : {}) }, { onSuccess: () => { try { window.localStorage.setItem(profileOnboardingKey(ONBOARDING_STEP_KEY, profiles.data?.activeProfileId), '2'); } catch { /* Kontynuuj bez zapisu kroku. */ } setOnboardingStep(2); } })}
        onGoToImport={() => { const first = visibleAccounts[0]; if (first) setSelectedAccountId(first.id); setTab(TAB.ACCOUNTS); setOnboardingOpen(false); }}
        onSkipImport={() => { try { window.localStorage.setItem(profileOnboardingKey(ONBOARDING_STEP_KEY, profiles.data?.activeProfileId), '3'); } catch { /* Kontynuuj bez zapisu kroku. */ } setOnboardingStep(3); }}
        onFinish={() => { finishOnboarding(); setSettingsSection('CATEGORIES'); setTab(TAB.SETTINGS); }}
        onStartTour={() => { finishOnboarding(); setTourOpen(true); }}
        onDismiss={() => {
          try { window.localStorage.setItem(profileOnboardingKey(ONBOARDING_DISMISSED_KEY, profiles.data?.activeProfileId), '1'); } catch { /* Brak dostępu do localStorage nie blokuje zamknięcia. */ }
          setOnboardingOpen(false);
        }}
      />

      <GuidedTour open={tourOpen} onClose={() => setTourOpen(false)} onGoTo={goToTourPlace} narrow={!isDesktop} />

      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} commands={paletteCommands} />

      {!isDesktop && (
        <MobileTopBar mode={mode} onToggleMode={toggleMode} onOpenMenu={() => setSidebarOpen(true)} onOpenSearch={() => setPaletteOpen(true)} />
      )}

      <Box sx={{ display: 'flex', minHeight: '100vh', bgcolor: 'background.default' }}>
        {isDesktop ? (
          <Box sx={{ width: sidebarCollapsed ? SIDEBAR_COLLAPSED_WIDTH : SIDEBAR_WIDTH, flexShrink: 0, position: 'sticky', top: 0, height: '100vh', overflowY: 'auto', overflowX: 'hidden', transition: 'width 180ms ease', '@media (prefers-reduced-motion: reduce)': { transition: 'none' } }}>
            {cloneElement(sidebarContent, { collapsed: sidebarCollapsed, onToggleCollapsed: toggleSidebarCollapsed })}
          </Box>
        ) : (
          <Drawer open={sidebarOpen} onClose={() => setSidebarOpen(false)} PaperProps={{ sx: { width: SIDEBAR_WIDTH } }}>
            {sidebarContent}
          </Drawer>
        )}

        <Box component="main" sx={{ ...fillHeightSx, flexGrow: 1, minWidth: 0, pt: isDesktop ? 0 : 7 }}>
          {/* Ukryty wizualnie nagłówek dla czytników ekranu. Wymiary w px: w sx MUI liczba 1 oznacza 100% i wypychała stronę. */}
          <Typography component="h1" sx={{ position: 'absolute', width: '1px', height: '1px', m: '-1px', p: 0, border: 0, overflow: 'hidden', clip: 'rect(0 0 0 0)', whiteSpace: 'nowrap' }}>{screenTitle(tab, wealthSection)}</Typography>
          {isDesktop && (
            <DesktopTopBar
              mode={mode}
              onToggleMode={toggleMode}
              canBack={Boolean(innerBack) || historyPosition.canBack}
              canForward={historyPosition.canForward}
              onBack={innerBack ?? (() => navigateHistory(-1))}
              onForward={() => navigateHistory(1)}
              onOpenSearch={() => setPaletteOpen(true)}
              settingsActive={tab === TAB.SETTINGS}
              onOpenSettings={openSystemSettings}
            />
          )}
          <Container maxWidth={false} sx={{ ...fillHeightSx, py: { xs: 2, md: 3 }, px: { xs: 2, md: 3 }, width: '100%', maxWidth: 'none' }}>
            <Stack spacing={3} sx={fillHeightSx}>


          <ErrorBoundary key={tab}>
          <FxNotice statuses={tab===TAB.DASHBOARD ? [dashboard.data?.fx,portfolio.data?.fx,wealthOverview.data?.fx,...(bankDeposits.data ?? []).map(d=>d.fx)] : tab===TAB.ACCOUNTS ? [accountMetrics.data?.fx] : tab===TAB.PORTFOLIO ? [portfolio.data?.fx] : tab===TAB.SAVINGS ? [...(bankDeposits.data ?? []).map(d=>d.fx),...(bonds.data ?? []).map(b=>b.fx)] : tab===TAB.REPORTS ? reportSection==='TRANSACTIONS' ? [report.data?.fx,...(reportBudgets.data ?? []).map(b=>b.fx)] : [portfolioAnalytics.data?.fx] : tab===TAB.WEALTH ? [wealthOverview.data?.fx,...(budgets.data ?? []).map(b=>b.fx)] : []} />
          {tab === TAB.DASHBOARD && (
            <DashboardTab
              dashboard={dashboard}
              depositUnrealizedPnl={depositUnrealizedPnl}
              moneyChart={moneyChart}
              categoryChart={categoryChart}
              dashboardWealthChart={dashboardWealthChart}
              profileId={profiles.data?.activeProfileId}
              savingsInvestmentRows={savingsInvestmentRows}
              portfolioAllocationTargets={portfolioAllocationTargets}
              upsertPortfolioAllocationTarget={upsertPortfolioAllocationTarget}
              previousAppCheckAt={previousAppCheckAt}
              startupRefresh={shownRefresh}
              dashboardSettings={dashboardSettings}
              saveDashboardSettings={saveDashboardSettings}
              dataQuality={dataQuality}
              wealthOverview={wealthOverview}
              budgets={budgets}
              portfolioPositions={portfolio.data?.positions ?? []}
              portfolioSnapshot={portfolio.data}
              portfolioFxRates={portfolio.data?.fxRatesPln ?? []}
              portfolioLoaded={portfolio.data !== undefined}
              bonds={bonds}
              bankDeposits={bankDeposits}
              recurringPayments={recurringPayments}
              onOpenPortfolio={(instrumentId?: string) => {
                const position = instrumentId ? portfolio.data?.positions.find((item) => item.instrumentId === instrumentId) : undefined;
                if (position) handleStartTickerEdit(position);
                setTab(TAB.PORTFOLIO);
              }}
              onOpenSavings={() => setTab(TAB.SAVINGS)}
              onOpenPlanner={() => setTab(TAB.PLANNER)}
              onOpenReports={() => setTab(TAB.REPORTS)}
              onOpenAccounts={() => setTab(TAB.ACCOUNTS)}
              onOpenBudgets={() => { setWealthSection('BUDGETS'); setTab(TAB.WEALTH); }}
              onOpenWealth={() => { setWealthSection('WEALTH'); setTab(TAB.WEALTH); }}
            />
          )}

          {tab === TAB.ACCOUNTS && (
            <AccountsTab
              accountMetrics={accountMetrics}
              accountSummaries={accountSummaries.data ?? []}
              lastAccountImport={lastAccountImport}
              accounts={accounts}
              isAllBankAccountsSelected={isAllBankAccountsSelected}
              allBankAccountsId={ALL_BANK_ACCOUNTS_ID}
              accountId={accountId}
              setSelectedAccountId={setSelectedAccountId}
              accountTypeLabels={ACCOUNT_TYPE_LABELS}
              onOpenSettings={() => { setSettingsSection('ACCOUNTS'); setTab(TAB.SETTINGS); }}
              accountPanel={accountPanel}
              setAccountPanel={setAccountPanel}
              activeAccount={activeAccount}
              newAccountName={newAccountName}
              setNewAccountName={setNewAccountName}
              newAccountInstitution={newAccountInstitution}
              setNewAccountInstitution={setNewAccountInstitution}
              newAccountType={newAccountType}
              newAccountTaxTreatment={newAccountTaxTreatment}
              setNewAccountTaxTreatment={setNewAccountTaxTreatment}
              setNewAccountType={setNewAccountType}
              accountTypes={ACCOUNT_TYPES}
              newAccountCurrency={newAccountCurrency}
              setNewAccountCurrency={setNewAccountCurrency}
              currencies={CURRENCIES}
              createAccount={createAccount}
              accountNameDraft={accountNameDraft}
              setAccountNameDraft={setAccountNameDraft}
              accountTypeDraft={accountTypeDraft}
              setAccountTypeDraft={setAccountTypeDraft}
              accountCurrencyDraft={accountCurrencyDraft}
              setAccountCurrencyDraft={setAccountCurrencyDraft}
              updateAccount={updateAccount}
              clearAccountTransactions={clearAccountTransactions}
              deleteAccount={deleteAccount}
              transactionPanel={transactionPanel}
              setTransactionPanel={setTransactionPanel}
              desc={desc}
              setDesc={setDesc}
              manualCounterpartyName={manualCounterpartyName}
              setManualCounterpartyName={setManualCounterpartyName}
              manualOperationType={manualOperationType}
              setManualOperationType={setManualOperationType}
              manualTransactionDate={manualTransactionDate}
              setManualTransactionDate={setManualTransactionDate}
              amount={amount}
              setAmount={setAmount}
              type={type}
              setType={setType}
              txTypes={TX_TYPES}
              transactionTypeLabels={TRANSACTION_TYPE_LABELS}
              categoryId={categoryId}
              setCategoryId={setCategoryId}
              activeCategories={activeCategories}
              handleAddTransaction={handleAddTransaction}
              createTransaction={createTransaction}
              importAccountId={importAccountId}
              setImportAccountId={setImportAccountId}
              visibleAccounts={visibleAccounts}
              importInstitution={importInstitution}
              setImportInstitution={setImportInstitution}
              banks={BANKS}
              previewImport={previewImport}
              handleImportFile={handleImportFile}
              canConfirmImport={isImportMappingReady(importMappingDraft) && Boolean(importFilePayload) && (importPreview?.institution !== 'CUSTOM' || Boolean(customParserName.trim()))}
              handleConfirmImport={handleConfirmImport}
              customParserName={customParserName}
              setCustomParserName={setCustomParserName}
              assignCustomParser={assignCustomParser}
              setAssignCustomParser={setAssignCustomParser}
              importTransactions={importTransactions}
              importPreview={importPreview}
              importMappingDraft={importMappingDraft}
              setImportMappingDraft={setImportMappingDraft}
              importResult={importResult}
              transactions={transactions}
              transactionLimit={transactionLimit}
              setTransactionLimit={setTransactionLimit}
              transactionVisibleColumns={transactionVisibleColumns}
              setTransactionVisibleColumns={setTransactionVisibleColumns}
              transactionFilters={transactionFilters}
              setTransactionFilters={setTransactionFilters}
              transactionFilterOptions={transactionFilterOptions}
              transactionSort={transactionSort}
              setTransactionSort={setTransactionSort}
              transactionTableRows={transactionTableRows}
              transactionTableScrollTop={transactionTableScrollTop}
              setTransactionTableScrollTop={setTransactionTableScrollTop}
              transactionCursor={transactionCursor}
              setTransactionCursor={setTransactionCursor}
              transactionCursorStack={transactionCursorStack}
              setTransactionCursorStack={setTransactionCursorStack}
              transactionExportQuery={{
                accountId: accountId ?? undefined,
                sortKey: transactionSort.key,
                sortDir: transactionSort.dir,
                filters: transactionServerFilters
              }}
              transactionExportAccounts={accounts.data ?? []}
              transactionExportCategories={categories.data ?? []}
              updateTransaction={updateTransaction}
              deleteTransaction={deleteTransaction}
            />
          )}

          {tab === TAB.SETTINGS && (
            <SettingsTab
              settingsSection={settingsSection}
              onStartTour={() => setTourOpen(true)}
              setSettingsSection={setSettingsSection}
              appInfo={appInfo}
              securityStatus={securityStatus}
              setAppPassword={setAppPassword}
              clearAppPassword={clearAppPassword}
              newAppPassword={newAppPassword}
              setNewAppPassword={setNewAppPassword}
              newAppPasswordRepeat={newAppPasswordRepeat}
              setNewAppPasswordRepeat={setNewAppPasswordRepeat}
              clearAppPasswordValue={clearAppPasswordValue}
              setClearAppPasswordValue={setClearAppPasswordValue}
              databaseLocation={databaseLocation}
              chooseDatabasePath={chooseDatabasePath}
              profiles={profiles}
              newProfileName={newProfileName}
              setNewProfileName={setNewProfileName}
              createProfile={createProfile}
              switchProfile={switchProfile}
              renameProfile={renameProfile}
              deleteProfile={deleteProfile}
              dataQuality={dataQuality}
              updateTransaction={updateTransaction}
              updateInstrument={updateInstrument}
              ignoreDuplicateTransactionGroup={ignoreDuplicateTransactionGroup}
              importCategoriesAndRules={importCategoriesAndRules}
              handleCategoriesRulesImport={handleCategoriesRulesImport}
              newCategoryName={newCategoryName}
              setNewCategoryName={setNewCategoryName}
              newCategoryKind={newCategoryKind}
              setNewCategoryKind={setNewCategoryKind}
              categoryKinds={CATEGORY_KINDS}
              categoryKindLabels={CATEGORY_KIND_LABELS}
              createCategory={createCategory}
              categories={categories}
              updateCategory={updateCategory}
              deleteCategory={deleteCategory}
              hiddenReportCategoryIds={hiddenReportCategoryIds}
              updateHiddenReportCategory={updateHiddenReportCategory}
              autoCategorize={autoCategorize}
              suggestCategorization={suggestCategorization}
              applyCategorizationSuggestion={applyCategorizationSuggestion}
              rulePattern={rulePattern}
              setRulePattern={setRulePattern}
              ruleField={ruleField}
              setRuleField={setRuleField}
              ruleMatchType={ruleMatchType}
              setRuleMatchType={setRuleMatchType}
              rulePriority={rulePriority}
              setRulePriority={setRulePriority}
              ruleCategoryId={ruleCategoryId}
              setRuleCategoryId={setRuleCategoryId}
              createRule={createRule}
              ruleSearch={ruleSearch}
              setRuleSearch={setRuleSearch}
              editingRuleId={editingRuleId}
              setEditingRuleId={setEditingRuleId}
              editingRulePattern={editingRulePattern}
              setEditingRulePattern={setEditingRulePattern}
              editingRuleField={editingRuleField}
              setEditingRuleField={setEditingRuleField}
              editingRuleMatchType={editingRuleMatchType}
              setEditingRuleMatchType={setEditingRuleMatchType}
              editingRulePriority={editingRulePriority}
              setEditingRulePriority={setEditingRulePriority}
              editingRuleCategoryId={editingRuleCategoryId}
              setEditingRuleCategoryId={setEditingRuleCategoryId}
              editingRuleEnabled={editingRuleEnabled}
              setEditingRuleEnabled={setEditingRuleEnabled}
              updateRule={updateRule}
              deleteRule={deleteRule}
              ruleFieldLabels={RULE_FIELD_LABELS}
              ruleMatchTypeLabels={RULE_MATCH_TYPE_LABELS}
              rules={rules}
              visibleRules={visibleRules}
              createBackup={createBackup}
              createDemoBackup={createDemoBackup}
              restoreBackup={restoreBackup}
              deleteBackup={deleteBackup}
              exportPortableBackup={exportPortableBackup}
              importPortableBackup={importPortableBackup}
              backups={backups}
              backupSchedule={backupSchedule}
              updateBackupSchedule={updateBackupSchedule}
              dashboardSettings={dashboardSettings}
              saveDashboardSettings={saveDashboardSettings}
              handleRestoreBackup={handleRestoreBackup}
              resetPhrase={resetPhrase}
              setResetPhrase={setResetPhrase}
              resetAllData={resetAllData}
              accounts={accounts}
              accountTypeLabels={ACCOUNT_TYPE_LABELS}
              accountTypes={ACCOUNT_TYPES}
              currencies={CURRENCIES}
              newAccountName={newAccountName}
              setNewAccountName={setNewAccountName}
              newAccountInstitution={newAccountInstitution}
              setNewAccountInstitution={setNewAccountInstitution}
              newAccountType={newAccountType}
              newAccountTaxTreatment={newAccountTaxTreatment}
              setNewAccountTaxTreatment={setNewAccountTaxTreatment}
              accountOwners={accountOwners.data ?? []}
              newAccountOwnerId={newAccountOwnerId}
              setNewAccountOwnerId={setNewAccountOwnerId}
              setNewAccountType={setNewAccountType}
              newAccountCurrency={newAccountCurrency}
              setNewAccountCurrency={setNewAccountCurrency}
              createAccount={createAccount}
              newBrokerName={newBrokerName}
              setNewBrokerName={setNewBrokerName}
              newBrokerInstitution={newBrokerInstitution}
              setNewBrokerInstitution={setNewBrokerInstitution}
              newBrokerCurrency={newBrokerCurrency}
              setNewBrokerCurrency={setNewBrokerCurrency}
              createBrokerAccount={createBrokerAccount}
              updateAccount={updateAccount}
              clearAccountTransactions={clearAccountTransactions}
              deleteAccount={deleteAccount}
            />
          )}


          {tab === TAB.HELP && <HelpTab onStartTour={() => setTourOpen(true)} />}
          {tab === TAB.LOANS && <Suspense fallback={<Alert severity="info">Wczytywanie modułu kredytów…</Alert>}><LoansTab accounts={visibleAccounts} /></Suspense>}
          {tab === TAB.TAX && <Suspense fallback={<Alert severity="info">Wczytywanie modułu podatkowego…</Alert>}><TaxFundingTab /></Suspense>}

          {tab === TAB.PORTFOLIO && (
            <Stack spacing={2.5} sx={fillHeightSx}>
              <BrokerAccountsPanel
                brokerAccountSummaries={brokerAccountSummaries}
                isAllBrokerAccountsSelected={isAllBrokerAccountsSelected}
                setSelectedPortfolioAccountId={setSelectedPortfolioAccountId}
                allBrokerAccountsId={ALL_BROKER_ACCOUNTS_ID}
                selectedBrokerSummary={selectedBrokerSummary}
                brokerAccountPanel={brokerAccountPanel}
                setBrokerAccountPanel={setBrokerAccountPanel}
                selectedPortfolioAccount={selectedPortfolioAccount}
                deleteAccount={deleteAccount}
                newBrokerName={newBrokerName}
                setNewBrokerName={setNewBrokerName}
                newBrokerInstitution={newBrokerInstitution}
                setNewBrokerInstitution={setNewBrokerInstitution}
                newBrokerCurrency={newBrokerCurrency}
                setNewBrokerCurrency={setNewBrokerCurrency}
                currencies={CURRENCIES}
                createBrokerAccount={createBrokerAccount}
                brokerAccountNameDraft={brokerAccountNameDraft}
                setBrokerAccountNameDraft={setBrokerAccountNameDraft}
                brokerInstitutionDraft={brokerInstitutionDraft}
                setBrokerInstitutionDraft={setBrokerInstitutionDraft}
                brokerCurrencyDraft={brokerCurrencyDraft}
                setBrokerCurrencyDraft={setBrokerCurrencyDraft}
                updateAccount={updateAccount}
                handleSaveBrokerAccount={handleSaveBrokerAccount}
                displayedBrokerSummaries={displayedBrokerSummaries}
                displayedBrokerCashMinor={displayedBrokerCashMinor}
                displayedBrokerPositionsMinor={displayedBrokerPositionsMinor}
                displayedBrokerDividendMinor={displayedBrokerDividendMinor}
                displayedBrokerOpenPositionsCount={displayedBrokerOpenPositionsCount}
                portfolioDisplayCurrency={portfolioDisplayCurrency}
                brokerTradePanelOpen={brokerTradePanelOpen}
                setBrokerTradePanelOpen={setBrokerTradePanelOpen}
                ticker={ticker}
                setTicker={setTicker}
                instrumentName={instrumentName}
                setInstrumentName={setInstrumentName}
                instrumentType={instrumentType}
                setInstrumentType={setInstrumentType}
                tradeProviderSymbol={tradeProviderSymbol}
                setTradeProviderSymbol={setTradeProviderSymbol}
                tradeQuoteProvider={tradeQuoteProvider}
                setTradeQuoteProvider={setTradeQuoteProvider}
                instrumentTypes={INSTRUMENT_TYPES}
                instrumentTypeLabels={INSTRUMENT_TYPE_LABELS}
                tradeSide={tradeSide}
                setTradeSide={setTradeSide}
                tradeSides={TRADE_SIDES}
                tradeSideLabels={TRADE_SIDE_LABELS}
                tradeDate={tradeDate}
                setTradeDate={setTradeDate}
                quantity={quantity}
                setQuantity={setQuantity}
                tradePrice={tradePrice}
                setTradePrice={setTradePrice}
                handleCreateTrade={handleCreateTrade}
                createTrade={createTrade}
                brokerCashOperationType={brokerCashOperationType}
                setBrokerCashOperationType={setBrokerCashOperationType}
                brokerCashOperationDate={brokerCashOperationDate}
                setBrokerCashOperationDate={setBrokerCashOperationDate}
                brokerCashOperationAmount={brokerCashOperationAmount}
                setBrokerCashOperationAmount={setBrokerCashOperationAmount}
                brokerCashOperationComment={brokerCashOperationComment}
                setBrokerCashOperationComment={setBrokerCashOperationComment}
                handleCreateBrokerCashOperation={handleCreateBrokerCashOperation}
                createBrokerCashOperation={createBrokerCashOperation}
                importXtb={importXtb}
                handleXtbImport={handleXtbImport}
                previewBrokerTradeImport={previewBrokerTradeImport}
                importBrokerTrades={importBrokerTrades}
                handleBrokerTradeImportFile={handleBrokerTradeImportFile}
                handleConfirmBrokerTradeImport={handleConfirmBrokerTradeImport}
                brokerImportPreview={brokerImportPreview}
                brokerImportMappingDraft={brokerImportMappingDraft}
                setBrokerImportMappingDraft={setBrokerImportMappingDraft}
                brokerImportResult={brokerImportResult}
                brokerImportAutoFundCash={brokerImportAutoFundCash}
                setBrokerImportAutoFundCash={setBrokerImportAutoFundCash}
                brokerImportProfileName={brokerImportProfileName}
                setBrokerImportProfileName={setBrokerImportProfileName}
                handleRefreshBrokerPreview={handleRefreshBrokerPreview}
                lastPortfolioImport={lastPortfolioImport}
                onOpenSettings={() => { setSettingsSection('ACCOUNTS'); setTab(TAB.SETTINGS); }}
                />
              <PortfolioSummaryMetrics
                valuationComplete={currentPortfolioMetrics.complete}
                flowsComplete={currentPortfolioMetrics.flowsComplete}
                missingCurrencies={currentPortfolioMetrics.missingCurrencies}
                estimatedPositionsCount={openPortfolioRows.filter(p => !p.currentPrice).length}
                currentPortfolioValueMinor={currentPortfolioMetrics.totalValueMinor}
                unrealizedPortfolioPnlMinor={currentPortfolioMetrics.unrealizedPnlMinor}
                displayedBrokerSummaries={displayedBrokerSummaries}
                displayedBrokerCashMinor={displayedBrokerCashMinor}
                displayedBrokerNetDepositsMinor={displayedBrokerNetDepositsMinor}
                closedPositionsPnlMinor={closedPositionsPnlMinor}
                closedPositionsYearPnlMinor={closedPositionsYearPnlMinor}
                portfolioDisplayCurrency={portfolioDisplayCurrency}
                dailyMarketChangePct={portfolioDailyMarketChangePct}
                valuationPending={!portfolio.data || startupRefresh.status === 'running'}
              />
              <QuoteIntegrityPanel />
              <SectionTabs
                label="Sekcje portfela"
                value={portfolioSection}
                onChange={setPortfolioSection}
                options={[
                  { value: 'POSITIONS', label: 'Pozycje' },
                  { value: 'CASH', label: 'Gotówka i dywidendy' },
                  { value: 'ALLOCATION', label: 'Alokacja spółek' },
                  { value: 'TAX', label: 'PIT-38' }
                ]}
              />
              {portfolioSection === 'POSITIONS' && (
                <PortfolioPositionsTable
                  portfolioPositionView={portfolioPositionView}
                  setPortfolioPositionView={setPortfolioPositionView}
                  openPositionVisibleColumns={openPositionVisibleColumns}
                  setOpenPositionVisibleColumns={setOpenPositionVisibleColumns}
                  closedPositionVisibleColumns={closedPositionVisibleColumns}
                  setClosedPositionVisibleColumns={setClosedPositionVisibleColumns}
                  refreshMarketPrices={refreshMarketPrices}
                  marketRefreshInput={marketRefreshInput}
                  lastMarketRefreshAt={(portfolio.data?.positions ?? []).reduce<string | null>((latest, position) => !position.quoteDate ? latest : !latest || position.quoteDate > latest ? position.quoteDate : latest, null)}
                  openPositionFilters={openPositionFilters}
                  setOpenPositionFilters={setOpenPositionFilters}
                  openPositionFilterOptions={openPositionFilterOptions}
                  closedPositionFilters={closedPositionFilters}
                  setClosedPositionFilters={setClosedPositionFilters}
                  closedPositionFilterOptions={closedPositionFilterOptions}
                  positionSort={positionSort}
                  setPositionSort={setPositionSort}
                  filteredOpenPortfolioRows={filteredOpenPortfolioRows}
                  filteredClosedPortfolioRows={filteredClosedPortfolioRows}
                  editingTickerInstrumentId={editingTickerInstrumentId}
                  editingTickerValue={editingTickerValue}
                  setEditingTickerValue={setEditingTickerValue}
                  editingProviderSymbol={editingProviderSymbol}
                  setEditingProviderSymbol={setEditingProviderSymbol}
                  editingQuoteProvider={editingQuoteProvider}
                  setEditingQuoteProvider={setEditingQuoteProvider}
                  updateInstrument={updateInstrument}
                  deleteOpenPosition={deleteOpenPosition}
                  deleteTrade={deleteTrade}
                  handleSaveTicker={handleSaveTicker}
                  handleStartTickerEdit={handleStartTickerEdit}
                  handleDeleteOpenPosition={handleDeleteOpenPosition}
                  handleDeletePositionLot={handleDeletePositionLot}
                  setEditingTickerInstrumentId={setEditingTickerInstrumentId}
                  negativeColor={NEGATIVE_COLOR}
                  positiveColor={POSITIVE_COLOR}
                />
                )}
              {portfolioSection === 'CASH' && (
                <PortfolioCashOperationsTable
                  displayedBrokerSummaries={displayedBrokerSummaries}
                  cashOpsLimit={cashOpsLimit}
                  setCashOpsLimit={setCashOpsLimit}
                  cashOperationFilters={cashOperationFilters}
                  setCashOperationFilters={setCashOperationFilters}
                  cashOperationFilterOptions={cashOperationFilterOptions}
                  cashOperationSort={cashOperationSort}
                  setCashOperationSort={setCashOperationSort}
                  pagedCashOperations={pagedCashOperations}
                  cashOpsPage={cashOpsPage}
                  setCashOpsPage={setCashOpsPage}
                  cashOpsPageCount={cashOpsPageCount}
                  cashOperationVisibleColumns={cashOperationVisibleColumns}
                  setCashOperationVisibleColumns={setCashOperationVisibleColumns}
                />
                )}
              {portfolioSection === 'ALLOCATION' && (
                <PortfolioCompanyCharts companyAllocationPnlChart={companyAllocationPnlChart} />
                )}
              {portfolioSection === 'TAX' && (
                <PortfolioTaxPanel onOpenTax={() => setTab(TAB.TAX)} contextAccountId={isAllBrokerAccountsSelected ? null : selectedPortfolioAccount?.id ?? null} />
                )}
            </Stack>
          )}

          {tab === TAB.SAVINGS && (
            <SavingsTab
              visibleAccounts={savingsAccounts}
              savingsCurrentValueMinor={savingsCurrentValueMinor}
              savingsBondValueMinor={savingsBondValueMinor}
              savingsDepositValueMinor={savingsDepositValueMinor}
              savingsCurrentProfitMinor={savingsCurrentProfitMinor}
              savingsPeriodProfitMinor={savingsPeriodProfitMinor}
              nextSavingEnd={nextSavingEnd}
              savingForm={savingForm}
              setSavingForm={setSavingForm}
              bondAccountId={bondAccountId}
              setBondAccountId={setBondAccountId}
              bondType={bondType}
              setBondType={setBondType}
              bondSeries={bondSeries}
              setBondSeries={setBondSeries}
              bondPurchaseDate={bondPurchaseDate}
              setBondPurchaseDate={setBondPurchaseDate}
              bondMaturityDate={bondMaturityDate}
              setBondMaturityDate={setBondMaturityDate}
              bondNominal={bondNominal}
              setBondNominal={setBondNominal}
              bondQty={bondQty}
              setBondQty={setBondQty}
              bondRateBps={bondRateBps}
              setBondRateBps={setBondRateBps}
              bondMarginBps={bondMarginBps}
              setBondMarginBps={setBondMarginBps}
              bondEarlyRedemptionFee={bondEarlyRedemptionFee}
              setBondEarlyRedemptionFee={setBondEarlyRedemptionFee}
              bondTypeHasMargin={bondTypeHasMargin}
              bondRateBpsError={bondRateBpsError}
              bondMarginBpsError={bondMarginBpsError}
              bondSeriesError={bondSeriesError}
              canCreateBond={canCreateBond}
              createBond={createBond}
              handleCreateBond={handleCreateBond}
              depositAccountId={depositAccountId}
              setDepositAccountId={setDepositAccountId}
              depositName={depositName}
              setDepositName={setDepositName}
              depositPrincipal={depositPrincipal}
              setDepositPrincipal={setDepositPrincipal}
              depositStartDate={depositStartDate}
              setDepositStartDate={setDepositStartDate}
              depositMonths={depositMonths}
              setDepositMonths={setDepositMonths}
              depositRatePct={depositRatePct}
              setDepositRatePct={setDepositRatePct}
              depositCapitalization={depositCapitalization}
              setDepositCapitalization={setDepositCapitalization}
              depositBelkaTax={depositBelkaTax}
              setDepositBelkaTax={setDepositBelkaTax}
              createBankDeposit={createBankDeposit}
              handleCreateDeposit={handleCreateDeposit}
              deleteBankDeposit={deleteBankDeposit}
              accountNameById={accountNameById}
              refreshBondRates={refreshBondRates}
              bonds={bonds.data ?? []}
              bankDeposits={bankDeposits.data ?? []}
              handleRedeemBond={handleRedeemBond}
              handleEditBond={handleEditBond}
              deleteBond={deleteBond}
              bondTypes={BOND_TYPES}
              depositCapitalizations={DEPOSIT_CAPITALIZATIONS}
              depositCapitalizationLabels={DEPOSIT_CAPITALIZATION_LABELS}
              positiveColor={POSITIVE_COLOR}
              negativeColor={NEGATIVE_COLOR}
            />
          )}

          {tab === TAB.REPORTS && (
            <ReportsTab
              reportSection={reportSection}
              setReportSection={setReportSection}
              reportAccountId={reportAccountId}
              setReportAccountId={setReportAccountId}
              reportOwnerId={reportOwnerId}
              setReportOwnerId={setReportOwnerId}
              accountOwners={accountOwners.data ?? []}
              reportMonth={reportMonth}
              setReportMonth={setReportMonth}
              reportYear={reportYear}
              setReportYear={setReportYear}
              reportDateFrom={reportDateFrom}
              setReportDateFrom={setReportDateFrom}
              reportDateTo={reportDateTo}
              setReportDateTo={setReportDateTo}
              visibleAccounts={visibleAccounts}
              nowForFilters={nowForFilters}
              reportCurrentMonth={reportCurrentMonth}
              reportIncomeMinor={reportIncomeMinor}
              reportExpenseMinor={reportExpenseMinor}
              reportSavingsMinor={reportSavingsMinor}
              reportSavingsRatePct={reportSavingsRatePct}
              reportComparison={reportComparison}
              reportSummaryChart={reportSummaryChart}
              reportCategoryStructureChart={reportCategoryStructureChart}
              reportCategoryDonutChart={reportCategoryDonutChart}
              reportCategoryTableRows={reportCategoryTableRows}
              activeCategories={categories.data ?? []}
              updateTransaction={updateTransaction}
              reportLoading={report.isLoading}
              reportBudgets={reportBudgets}
              reportBudgetChart={reportBudgetChart}
              reportCategoryMonthlyShareChart={reportCategoryMonthlyShareChart}
              reportBudgetMonthlyShareChart={reportBudgetMonthlyShareChart}
              reportCategoryTrendChart={reportCategoryTrendChart}
              dashboard={dashboard}
              savingsInvestmentRows={savingsInvestmentRows}
              portfolioAnalyticsAccountId={portfolioAnalyticsAccountId}
              setPortfolioAnalyticsAccountId={setPortfolioAnalyticsAccountId}
              portfolioDateFrom={portfolioDateFrom}
              setPortfolioDateFrom={setPortfolioDateFrom}
              portfolioDateTo={portfolioDateTo}
              setPortfolioDateTo={setPortfolioDateTo}
              portfolioTrendGranularity={portfolioTrendGranularity}
              setPortfolioTrendGranularity={setPortfolioTrendGranularity}
              portfolioTrendYear={portfolioTrendYear}
              setPortfolioTrendYear={setPortfolioTrendYear}
              portfolioTrendYears={portfolioTrendYears}
              portfolioAnalyticsAccountOptions={portfolioAnalyticsAccountOptions}
              portfolioAllocationTargets={portfolioAllocationTargets}
              upsertPortfolioAllocationTarget={upsertPortfolioAllocationTarget}
              portfolioAnalyticsSection={(
                <PortfolioAnalyticsSection
              portfolioAnalytics={portfolioAnalytics}
                  savingsInvestmentChart={savingsInvestmentChart}
                  portfolioAnalyticsAccountId={portfolioAnalyticsAccountId}
                  setPortfolioAnalyticsAccountId={setPortfolioAnalyticsAccountId}
                  portfolioAnalyticsAccountOptions={portfolioAnalyticsAccountOptions}
                  portfolioValueVsDepositsChart={portfolioValueVsDepositsChart}
                  portfolioProfitLossTrendChart={portfolioProfitLossTrendChart}
                  portfolioTrendGranularity={portfolioTrendGranularity}
                  setPortfolioTrendGranularity={setPortfolioTrendGranularity}
                  portfolioTrendYear={portfolioTrendYear}
                  setPortfolioTrendYear={setPortfolioTrendYear}
                  portfolioTrendYears={portfolioTrendYears}
                  scopedPortfolioReturns={scopedPortfolioReturns}
                  closedProfitChart={closedProfitChart}
                  openReturnChart={openReturnChart}
                  closedReturnDistributionChart={closedReturnDistributionChart}
                  portfolioHeatmapChart={portfolioHeatmapChart}
                  portfolioDividendsChart={portfolioDividendsChart}
                  closedInvestmentsExport={closedInvestmentsExport}
                  filteredClosedInvestmentRows={filteredClosedInvestmentRows}
                  closedInvestmentsSummary={closedInvestmentsSummary}
                  closedInvestmentsLimit={closedInvestmentsLimit}
                  setClosedInvestmentsLimit={setClosedInvestmentsLimit}
                  closedInvestmentFilters={closedInvestmentFilters}
                  setClosedInvestmentFilters={setClosedInvestmentFilters}
                  closedInvestmentSort={closedInvestmentSort}
                  setClosedInvestmentSort={setClosedInvestmentSort}
                  closedInvestmentFilterOptions={closedInvestmentFilterOptions}
                  pagedClosedInvestments={pagedClosedInvestments}
                  negativeColor={NEGATIVE_COLOR}
                  positiveColor={POSITIVE_COLOR}
                  closedInvestmentsPage={closedInvestmentsPage}
                  setClosedInvestmentsPage={setClosedInvestmentsPage}
                  closedInvestmentsPageCount={closedInvestmentsPageCount}
                />
              )}
            />
          )}

          {tab === TAB.WEALTH && (
            <Stack spacing={2.5} sx={fillHeightSx}>
              <PageToolbar title="Plan finansowy i majątek" context={wealthSection === 'BUDGETS' ? 'Budżety i cele' : 'Majątek'} actions={wealthSection === 'BUDGETS' ? <><Button variant="outlined" data-tour="add-goal" onClick={() => setBudgetPanel('GOAL')}>+ Cel finansowy</Button><Button variant="contained" data-tour="add-budget" onClick={() => setBudgetPanel('BUDGET')}>+ Budżet</Button></> : undefined} />
              <SectionTabs label="Sekcje planu" value={wealthSection} onChange={setWealthSection} options={[{ value: 'BUDGETS', label: 'Budżety i cele' }, { value: 'WEALTH', label: 'Majątek' }]} />
              {wealthSection === 'WEALTH' && (
                <WealthTab
              wealthOverview={wealthOverview}
              wealthAssetsChart={wealthAssetsChart}
              wealthTrendPeriod={wealthTrendPeriod}
              setWealthTrendPeriod={setWealthTrendPeriod}
              wealthTrendChart={wealthTrendChart}
              customAssetName={customAssetName}
              setCustomAssetName={setCustomAssetName}
              customAssetType={customAssetType}
              setCustomAssetType={setCustomAssetType}
              customAssetTypes={CUSTOM_ASSET_TYPES}
              customAssetLabels={CUSTOM_ASSET_LABELS}
              customAssetValue={customAssetValue}
              setCustomAssetValue={setCustomAssetValue}
              createCustomAsset={createCustomAsset}
              deleteCustomAsset={deleteCustomAsset}
              liabilityName={liabilityName}
              setLiabilityName={setLiabilityName}
              liabilityType={liabilityType}
              setLiabilityType={setLiabilityType}
              liabilityTypes={LIABILITY_TYPES}
              liabilityLabels={LIABILITY_LABELS}
              liabilityBalance={liabilityBalance}
              setLiabilityBalance={setLiabilityBalance}
              liabilityStartDate={liabilityStartDate}
              setLiabilityStartDate={setLiabilityStartDate}
              liabilityEndDate={liabilityEndDate}
              setLiabilityEndDate={setLiabilityEndDate}
              createLiability={createLiability}
              updateCustomAsset={updateCustomAsset}
              updateLiability={updateLiability}
              deleteLiability={deleteLiability}
                />
              )}

              {wealthSection === 'BUDGETS' && (
                <BudgetsGoalsTab
              panel={budgetPanel}
              setPanel={setBudgetPanel}
              goalName={goalName}
              setGoalName={setGoalName}
              goalType={goalType}
              setGoalType={setGoalType}
              financialGoalTypes={FINANCIAL_GOAL_TYPES}
              financialGoalLabels={FINANCIAL_GOAL_LABELS}
              goalTarget={goalTarget}
              setGoalTarget={setGoalTarget}
              goalCurrent={goalCurrent}
              setGoalCurrent={setGoalCurrent}
              goalTargetDate={goalTargetDate}
              setGoalTargetDate={setGoalTargetDate}
              createFinancialGoal={createFinancialGoal}
              createMonthlyBudget={createMonthlyBudget}
              createAnnualBudget={createAnnualBudget}
              updateFinancialGoal={updateFinancialGoal}
              budgetMonth={budgetMonth}
              setBudgetMonth={setBudgetMonth}
              budgetScope={budgetScope}
              setBudgetScope={setBudgetScope}
              budgetCategoryName={budgetCategoryName}
              setBudgetCategoryName={setBudgetCategoryName}
              activeCategories={activeCategories}
              budgetAmount={budgetAmount}
              setBudgetAmount={setBudgetAmount}
              handleCreateMonthlyBudget={handleCreateMonthlyBudget}
              wealthOverview={wealthOverview}
              deleteFinancialGoal={deleteFinancialGoal}
              budgetFilterMonth={budgetFilterMonth}
              setBudgetFilterMonth={setBudgetFilterMonth}
              budgetFilterCategory={budgetFilterCategory}
              setBudgetFilterCategory={setBudgetFilterCategory}
              budgets={budgets}
              filteredBudgets={filteredBudgets}
              editingBudgetId={editingBudgetId}
              editingBudgetCategoryName={editingBudgetCategoryName}
              setEditingBudgetCategoryName={setEditingBudgetCategoryName}
              editingBudgetAmount={editingBudgetAmount}
              setEditingBudgetAmount={setEditingBudgetAmount}
              updateMonthlyBudget={updateMonthlyBudget}
              handleSaveBudgetEdit={handleSaveBudgetEdit}
              setEditingBudgetId={setEditingBudgetId}
              handleStartBudgetEdit={handleStartBudgetEdit}
              deleteMonthlyBudget={deleteMonthlyBudget}
                />
              )}
            </Stack>
          )}

          {tab === TAB.PLANNER && (
            <Stack spacing={2.5} sx={fillHeightSx}>
              <PageToolbar title="Planer" context={planningSection === 'RECURRING' ? 'Płatności cykliczne' : 'Notatki'} />
              <TaxDeadlinesCard accounts={accounts.data ?? []} />
              <SectionTabs label="Sekcje planera" value={planningSection} onChange={setPlanningSection} options={[{ value: 'RECURRING', label: 'Płatności cykliczne' }, { value: 'NOTES', label: 'Notatki' }]} />
              {planningSection === 'RECURRING' && (
                <RecurringPaymentsPanel
                  recurringPayments={recurringPayments}
                  visibleAccounts={visibleAccounts}
                  activeCategories={activeCategories}
                  upsertRecurringPayment={upsertRecurringPayment}
                  deleteRecurringPayment={deleteRecurringPayment}
                />
              )}
              {planningSection === 'NOTES' && (
                <NotesPanel
                  notes={notes}
                  upsertNote={upsertNote}
                  deleteNote={deleteNote}
                />
              )}
            </Stack>
          )}

          <SavingsDialogs
            visibleAccounts={visibleAccounts}
            bondTypes={BOND_TYPES}
            bondEditDraft={bondEditDraft}
            setBondEditDraft={setBondEditDraft}
            bondEditSeriesError={bondEditSeriesError}
            bondEditRateError={bondEditRateError}
            bondEditMarginError={bondEditMarginError}
            bondEditQuantityError={bondEditQuantityError}
            canSaveBondEdit={canSaveBondEdit}
            updateBond={updateBond}
            handleSaveBondEdit={handleSaveBondEdit}
            bondRedeemDraft={bondRedeemDraft}
            setBondRedeemDraft={setBondRedeemDraft}
            redeemBond={redeemBond}
            handleConfirmBondRedeem={handleConfirmBondRedeem}
          />
          </ErrorBoundary>

            </Stack>
          </Container>
        </Box>
      </Box>
    </ThemeProvider>
  );
}
