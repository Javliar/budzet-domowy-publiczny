import { Box, MenuItem, Stack, TextField, Typography } from '@mui/material';
import type { ReactNode } from 'react';
import { formatMoney } from '../../lib/format';
import { Chart } from '../../ui/Chart';
import { TwoColumns } from '../../ui/layout';
import { KpiCard, PageToolbar, SectionCard, SectionTabs } from '../../ui/kit';
import { ReportCategoryTable } from './ReportCategoryTable';
import { ACCOUNT_OWNER_NONE, accountsForOwner } from '@shared/accountOwnership';
import { fillHeightSx } from '../../ui/fillHeight';

/** Kompaktowy pasek filtrów raportu — te same pola i zachowanie co wcześniej. */
function ReportFilterCard({ children, subheader }: { children: ReactNode; subheader: string }): JSX.Element {
  return (
    <Box component="section" aria-label="Filtry raportów" sx={{ p: 1.75, border: 1, borderColor: 'divider', borderRadius: '12px', bgcolor: 'background.paper' }}>
      <Stack direction="row" spacing={1.5} useFlexGap flexWrap="wrap" alignItems="center">
        <Typography variant="overline" component="p" sx={{ color: 'primary.main', m: 0, mr: 0.5, fontSize: 10.5 }}>Filtry</Typography>
        {children}
      </Stack>
      <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 1 }}>{subheader}</Typography>
    </Box>
  );
}

function ReportFilters({ reportAccountId, setReportAccountId, reportOwnerId = '', setReportOwnerId, accountOwners, reportMonth, setReportMonth, reportYear, setReportYear, reportDateFrom, setReportDateFrom, reportDateTo, setReportDateTo, visibleAccounts, nowForFilters }: any): JSX.Element {
  const owners: Array<{ id: string; name: string }> = accountOwners ?? [];
  const accounts = accountsForOwner(visibleAccounts ?? [], owners.length > 0 ? reportOwnerId : '');
  const currentDate = nowForFilters ?? new Date();
  const chooseOwner = (ownerId: string): void => {
    setReportOwnerId?.(ownerId);
    if (reportAccountId && !accountsForOwner(visibleAccounts ?? [], ownerId).some((account: any) => account.id === reportAccountId)) setReportAccountId('');
  };
  return (
    <ReportFilterCard subheader={owners.length > 0 ? 'Właściciel, konto i okres obowiązują we wszystkich raportach w tej sekcji.' : 'Konto i okres obowiązują we wszystkich raportach w tej sekcji.'}>
          {owners.length > 0 && <TextField select size="small" label="Właściciel" SelectProps={{ displayEmpty: true }} InputLabelProps={{ shrink: true }} value={reportOwnerId} onChange={(event) => chooseOwner(event.target.value)} sx={{ minWidth: 180 }}>
            <MenuItem value="">Wszyscy</MenuItem>
            {owners.map((owner) => <MenuItem key={owner.id} value={owner.id}>{owner.name}</MenuItem>)}
            <MenuItem value={ACCOUNT_OWNER_NONE}>Bez właściciela</MenuItem>
          </TextField>}
          <TextField select size="small" label="Konto" value={reportAccountId} onChange={(event) => setReportAccountId(event.target.value)} sx={{ minWidth: 240 }}>
            <MenuItem value="">Wszystkie konta</MenuItem>
            {accounts.map((account: any) => <MenuItem key={account.id} value={account.id}>{account.name}</MenuItem>)}
          </TextField>
          <TextField select size="small" label="Rok" value={String(reportYear)} onChange={(event) => { setReportYear(event.target.value === 'ALL' ? 'ALL' : Number(event.target.value)); setReportDateFrom(''); setReportDateTo(''); }} sx={{ minWidth: 130 }}>
            <MenuItem value="ALL">Wszystkie</MenuItem>
            {Array.from({ length: 8 }, (_, index) => currentDate.getFullYear() - index).map((year) => <MenuItem key={year} value={year}>{year}</MenuItem>)}
          </TextField>
          <TextField select size="small" label="Miesiąc" value={String(reportMonth)} onChange={(event) => { setReportMonth(event.target.value === 'ALL' ? 'ALL' : Number(event.target.value)); setReportDateFrom(''); setReportDateTo(''); }} sx={{ minWidth: 130 }}>
            <MenuItem value="ALL">Wszystkie</MenuItem>
            {Array.from({ length: 12 }, (_, index) => index + 1).map((month) => <MenuItem key={month} value={month}>{month}</MenuItem>)}
          </TextField>
          <TextField size="small" label="Od" type="date" value={reportDateFrom} onChange={(event) => { setReportDateFrom(event.target.value); if (event.target.value) { setReportMonth('ALL'); setReportYear('ALL'); } }} InputLabelProps={{ shrink: true }} sx={{ minWidth: 160 }} />
          <TextField size="small" label="Do" type="date" value={reportDateTo} onChange={(event) => { setReportDateTo(event.target.value); if (event.target.value) { setReportMonth('ALL'); setReportYear('ALL'); } }} InputLabelProps={{ shrink: true }} sx={{ minWidth: 160 }} />
    </ReportFilterCard>
  );
}

/** Opis zmiany względem poprzedniego miesiąca z już policzonego porównania (bez nowych obliczeń). */
function deltaCaption(deltaPct: number | null | undefined, higherIsBetter: boolean, unit = '%'): { caption: string; tone: 'positive' | 'negative' | 'neutral' } {
  if (deltaPct === null || deltaPct === undefined || !Number.isFinite(deltaPct)) return { caption: 'brak danych z poprzedniego okresu', tone: 'neutral' };
  const up = deltaPct >= 0;
  const good = up === higherIsBetter;
  return { caption: `${up ? '▲' : '▼'} ${Math.abs(deltaPct).toFixed(1)}${unit} względem poprzedniego miesiąca`, tone: good ? 'positive' : 'negative' };
}

const KPI_GRID_SX = { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 1.5 } as const;

export function ReportsTab({
  reportSection,
  setReportSection,
  reportAccountId,
  setReportAccountId,
  reportOwnerId,
  setReportOwnerId,
  accountOwners,
  reportMonth,
  setReportMonth,
  reportYear,
  setReportYear,
  reportDateFrom,
  setReportDateFrom,
  reportDateTo,
  setReportDateTo,
  visibleAccounts,
  nowForFilters,
  reportIncomeMinor,
  reportExpenseMinor,
  reportSavingsMinor,
  reportSavingsRatePct,
  reportComparison,
  reportSummaryChart,
  reportCategoryStructureChart,
  reportCategoryDonutChart,
  reportCategoryTableRows,
  activeCategories,
  updateTransaction,
  reportLoading,
  reportBudgets,
  reportBudgetChart,
  reportCategoryMonthlyShareChart,
  reportBudgetMonthlyShareChart,
  reportCategoryTrendChart,
  dashboard,
  savingsInvestmentRows,
  portfolioAnalyticsAccountId,
  setPortfolioAnalyticsAccountId,
  portfolioDateFrom,
  setPortfolioDateFrom,
  portfolioDateTo,
  setPortfolioDateTo,
  portfolioTrendGranularity,
  setPortfolioTrendGranularity,
  portfolioTrendYear,
  setPortfolioTrendYear,
  portfolioTrendYears,
  portfolioAnalyticsAccountOptions,
  portfolioAllocationTargets,
  upsertPortfolioAllocationTarget,
  portfolioAnalyticsSection
}: any): JSX.Element {
  const filters = { reportAccountId, setReportAccountId, reportOwnerId, setReportOwnerId, accountOwners, reportMonth, setReportMonth, reportYear, setReportYear, reportDateFrom, setReportDateFrom, reportDateTo, setReportDateTo, visibleAccounts, nowForFilters };
  const safeReportComparison = reportComparison ?? { incomeDeltaPct: null, expenseDeltaPct: null, savingsRateDeltaPct: null };
  const safeVisibleAccounts = visibleAccounts ?? [];
  const safeSavingsInvestmentRows = savingsInvestmentRows ?? [];
  const safePortfolioAnalyticsAccountOptions = portfolioAnalyticsAccountOptions ?? [];
  const safeReportBudgets = reportBudgets ?? {};
  const savingsRowByClass = new Map<string, any>(safeSavingsInvestmentRows.map((row: any) => [row.classKey, row]));
  const classValue = (classKey: string): string => {
    const row = savingsRowByClass.get(classKey);
    return row ? formatMoney(row.value) : '—';
  };
  const classProfit = (classKey: string): { label: string; tone: 'positive' | 'negative' } => {
    const row = savingsRowByClass.get(classKey);
    const unrealized = row?.unrealized ?? { amountMinor: '0', currency: 'PLN' };
    return { label: `Niezrealizowany zysk: ${formatMoney(unrealized)}`, tone: BigInt(unrealized.amountMinor ?? '0') < 0n ? 'negative' : 'positive' };
  };
  const savingsRateLabel = typeof reportSavingsRatePct === 'number' && Number.isFinite(reportSavingsRatePct) ? `${reportSavingsRatePct.toFixed(1)}%` : '—';
  const income = deltaCaption(safeReportComparison.incomeDeltaPct, true);
  const expense = deltaCaption(safeReportComparison.expenseDeltaPct, false);
  const savingsRate = deltaCaption(safeReportComparison.savingsRateDeltaPct, true, ' pkt proc.');
  const savingsMinor = BigInt(reportSavingsMinor ?? '0');
  const sectionLabel = reportSection === 'INVESTMENTS' ? 'Oszczędzanie i portfel' : 'Konta i transakcje';

  return (
    <Stack spacing={2.5} sx={fillHeightSx}>
      <PageToolbar title="Raporty" context={sectionLabel} />
      <SectionTabs
        label="Sekcje raportów"
        value={reportSection}
        onChange={setReportSection}
        options={[{ value: 'TRANSACTIONS', label: 'Konta i transakcje' }, { value: 'INVESTMENTS', label: 'Oszczędzanie i portfel' }]}
      />

      {reportSection === 'TRANSACTIONS' && (
        <>
          <ReportFilters {...filters} visibleAccounts={safeVisibleAccounts} />
          <Box component="section" aria-label="Podsumowanie okresu" sx={KPI_GRID_SX}>
            <KpiCard label="Przychody" value={formatMoney({ amountMinor: reportIncomeMinor, currency: 'PLN' })} caption={income.caption} tone={income.tone} />
            <KpiCard label="Wydatki" value={formatMoney({ amountMinor: reportExpenseMinor, currency: 'PLN' })} caption={expense.caption} tone={expense.tone} />
            <KpiCard label="Oszczędności" value={formatMoney({ amountMinor: reportSavingsMinor, currency: 'PLN' })} tone={savingsMinor < 0n ? 'negative' : 'positive'} caption={savingsMinor < 0n ? 'Wydatki wyższe niż przychody' : 'Przychody minus wydatki'} />
            <KpiCard label="Stopa oszczędzania" value={savingsRateLabel} caption={savingsRate.caption} tone={savingsRate.tone} />
          </Box>
          <SectionCard eyebrow="Przepływy" title="Podsumowania miesiąca" subtitle="Przychody, wydatki i stopa oszczędności w ostatnich miesiącach"><Chart option={reportSummaryChart} height={340} /></SectionCard>
          <TwoColumns>
            <SectionCard eyebrow="Kategorie" title="Struktura wydatków według kategorii" subtitle="Kategorie i udział w wydatkach"><Chart option={reportCategoryStructureChart} height={340} /></SectionCard>
            <SectionCard eyebrow="Kategorie" title="Udział kategorii w wydatkach" subtitle="Procentowy rozkład największych kategorii"><Chart option={reportCategoryDonutChart} height={340} /></SectionCard>
          </TwoColumns>
          <TwoColumns>
            <SectionCard eyebrow="Budżet" title="Budżet vs rzeczywiste wydatki" subtitle={safeReportBudgets.isLoading ? 'Ładowanie budżetów' : 'Wykonanie budżetu w wybranym okresie'}><Chart option={reportBudgetChart} height={340} /></SectionCard>
            <SectionCard eyebrow="Trend" title="Trend wydatków kategorii w czasie" subtitle="Największe kategorie z wybranego raportu"><Chart option={reportCategoryTrendChart} height={340} /></SectionCard>
          </TwoColumns>
          {reportMonth === 'ALL' && (
            <TwoColumns>
              <SectionCard eyebrow="Miesiące" title="Struktura wydatków po miesiącach" subtitle="Skumulowany udział kategorii w wydatkach miesięcznych"><Chart option={reportCategoryMonthlyShareChart} height={360} /></SectionCard>
              <SectionCard eyebrow="Miesiące" title="Budżety po miesiącach" subtitle="Skumulowany udział wykonania budżetów"><Chart option={reportBudgetMonthlyShareChart} height={360} /></SectionCard>
            </TwoColumns>
          )}
          <ReportCategoryTable rows={reportCategoryTableRows ?? []} categories={activeCategories ?? []} updateTransaction={updateTransaction} isLoading={reportLoading} />
        </>
      )}

      {reportSection === 'INVESTMENTS' && (
        <>
          <ReportFilterCard subheader="Konto, okres i grupowanie obowiązują we wszystkich raportach w tej sekcji.">
                  <TextField select label="Konto" value={portfolioAnalyticsAccountId} onChange={(event) => setPortfolioAnalyticsAccountId(event.target.value)} size="small" sx={{ minWidth: 240 }}>
                    <MenuItem value="">Wszystkie konta</MenuItem>
                    {safePortfolioAnalyticsAccountOptions.map((account: any) => <MenuItem key={account.id} value={account.id}>{account.name}</MenuItem>)}
                  </TextField>
                  <TextField select size="small" label="Rok" value={portfolioTrendYear} onChange={(event) => { const year = event.target.value; setPortfolioTrendYear(year); setPortfolioDateFrom(year === 'ALL' ? '' : `${year}-01-01`); setPortfolioDateTo(year === 'ALL' ? '' : `${year}-12-31`); }} sx={{ minWidth: 120 }}><MenuItem value="ALL">Wszystkie</MenuItem>{(portfolioTrendYears ?? []).map((year: string) => <MenuItem key={year} value={year}>{year}</MenuItem>)}</TextField>
                  <TextField select size="small" label="Grupowanie" value={portfolioTrendGranularity} onChange={(event) => setPortfolioTrendGranularity(event.target.value)} sx={{ minWidth: 150 }}><MenuItem value="DAY">Dni</MenuItem><MenuItem value="WEEK">Tygodnie</MenuItem><MenuItem value="MONTH">Miesiące</MenuItem><MenuItem value="YEAR">Lata</MenuItem></TextField>
                  <TextField label="Od" type="date" value={portfolioDateFrom} onChange={(event) => setPortfolioDateFrom(event.target.value)} InputLabelProps={{ shrink: true }} size="small" sx={{ minWidth: 150 }} />
                  <TextField label="Do" type="date" value={portfolioDateTo} onChange={(event) => setPortfolioDateTo(event.target.value)} InputLabelProps={{ shrink: true }} size="small" sx={{ minWidth: 150 }} />
          </ReportFilterCard>
          <Box component="section" aria-label="Wartość oszczędności i inwestycji" sx={KPI_GRID_SX}>
            <KpiCard label="Portfel inwestycyjny" value={classValue('INVESTMENT_PORTFOLIO')} caption={classProfit('INVESTMENT_PORTFOLIO').label} tone={classProfit('INVESTMENT_PORTFOLIO').tone} />
            <KpiCard label="Obligacje" value={classValue('GOVERNMENT_BONDS')} caption={classProfit('GOVERNMENT_BONDS').label} tone={classProfit('GOVERNMENT_BONDS').tone} />
            <KpiCard label="Lokaty" value={classValue('BANK_DEPOSITS')} caption={classProfit('BANK_DEPOSITS').label} tone={classProfit('BANK_DEPOSITS').tone} />
          </Box>
          {portfolioAnalyticsSection}
        </>
      )}
    </Stack>
  );
}
