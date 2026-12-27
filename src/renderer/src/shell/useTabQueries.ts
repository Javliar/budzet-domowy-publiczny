import { trpc } from '../trpc';
import type { SettingsSectionId } from './navConfig';
import { budgetReportQueryInput, reportQueryInput, type ReportFilterValues, type ReportSection } from '../features/reports/useReportFilters';
import type { activeTabFlags } from '../navigation';

export type TabQueriesContext = ReturnType<typeof activeTabFlags> & {
  appAccessGranted: boolean;
  settingsSection: SettingsSectionId;
  reportSection: ReportSection;
  reportFilterValues: ReportFilterValues;
};

/**
 * Zapytania tRPC współdzielone przez kilka zakładek. Każde jest włączone tylko wtedy, gdy potrzebuje go
 * aktywny widok (np. `dashboard` — Dashboard, Majątek i inwestycyjna część Raportów).
 * Warunki są przeniesione z App.tsx bez zmian.
 */
export function useTabQueries({ appAccessGranted, isDashboardTab, isAccountsTab, isPortfolioTab, isSavingsTab, isReportsTab, isWealthTab, isBudgetsTab, isPlanningTab, isSettingsTab, settingsSection, reportSection, reportFilterValues }: TabQueriesContext) {
  const categories = trpc.finance.listCategories.useQuery(undefined, { enabled: appAccessGranted && (isAccountsTab || isBudgetsTab || isPlanningTab || isReportsTab || (isSettingsTab && (settingsSection === 'CATEGORIES' || settingsSection === 'QUALITY'))) });
  const rules = trpc.finance.listCategorizationRules.useQuery(undefined, { enabled: appAccessGranted && isSettingsTab && settingsSection === 'CATEGORIES' });
  const dashboardSettings = trpc.finance.dashboardSettings.useQuery(undefined, { enabled: appAccessGranted && (isDashboardTab || isSettingsTab || isPortfolioTab) });
  const dashboard = trpc.finance.dashboard.useQuery(undefined, { enabled: appAccessGranted && (isDashboardTab || isWealthTab || (isReportsTab && reportSection === 'INVESTMENTS')), refetchInterval: appAccessGranted && isDashboardTab ? 30000 : false });
  const portfolio = trpc.finance.portfolioSummary.useQuery(undefined, { enabled: appAccessGranted && (isDashboardTab || isPortfolioTab || (isReportsTab && reportSection === 'INVESTMENTS')), refetchInterval: appAccessGranted && isDashboardTab ? 30000 : false });
  const bonds = trpc.finance.listBonds.useQuery(undefined, { enabled: appAccessGranted && (isDashboardTab || isSavingsTab || (isReportsTab && reportSection === 'INVESTMENTS')) });
  const bankDeposits = trpc.finance.listBankDeposits.useQuery(undefined, { enabled: appAccessGranted && (isDashboardTab || isSavingsTab || (isReportsTab && reportSection === 'INVESTMENTS')) });
  const report = trpc.finance.report.useQuery(reportQueryInput(reportFilterValues), { enabled: appAccessGranted && (isDashboardTab || (isReportsTab && reportSection === 'TRANSACTIONS')) });
  const wealthOverview = trpc.finance.wealthOverview.useQuery(undefined, { enabled: appAccessGranted && (isDashboardTab || isWealthTab || isBudgetsTab) });
  const portfolioAnalytics = trpc.finance.portfolioAnalytics.useQuery(undefined, { enabled: appAccessGranted && isReportsTab && reportSection === 'INVESTMENTS' });
  const portfolioAllocationTargets = trpc.finance.listPortfolioAllocationTargets.useQuery(undefined, { enabled: appAccessGranted && isDashboardTab });
  const budgets = trpc.finance.listMonthlyBudgets.useQuery(undefined, { enabled: appAccessGranted && (isDashboardTab || isBudgetsTab) });
  const recurringPayments = trpc.finance.listRecurringPayments.useQuery(undefined, { enabled: appAccessGranted && (isDashboardTab || isPlanningTab) });
  const notes = trpc.finance.listNotes.useQuery(undefined, { enabled: appAccessGranted && isPlanningTab });
  const reportBudgets = trpc.finance.budgetReport.useQuery(budgetReportQueryInput(reportFilterValues), { enabled: appAccessGranted && isReportsTab && reportSection === 'TRANSACTIONS' });
  const backups = trpc.finance.listBackups.useQuery(undefined, { enabled: appAccessGranted && isSettingsTab && settingsSection === 'BACKUP' });
  const backupSchedule = trpc.finance.backupSchedule.useQuery(undefined, { enabled: appAccessGranted && isSettingsTab && settingsSection === 'BACKUP' });
  return { categories, rules, dashboardSettings, dashboard, portfolio, bonds, bankDeposits, report, wealthOverview, portfolioAnalytics, portfolioAllocationTargets, budgets, recurringPayments, notes, reportBudgets, backups, backupSchedule };
}
