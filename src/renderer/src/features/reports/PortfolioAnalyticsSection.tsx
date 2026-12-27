import { Alert, Button, Card, CardContent, CardHeader, MenuItem, Stack, Table, TableBody, TableCell, TableHead, TableRow, TextField, Typography } from '@mui/material';
import { Chart } from '../../ui/Chart';
import { Metric, MetricGrid, TwoColumns } from '../../ui/layout';
import { FilterHeader, ProfitLossSignFilterHeader, ReturnPctRangeFilterHeader, toggleSort } from '../../ui/tableTools';
import { CLOSED_INVESTMENT_COLUMNS, type ClosedInvestmentFilterKey } from '../tables/columns';
import { ReportExportButtons } from './ReportExportButtons';

export function PortfolioAnalyticsSection({
  portfolioAnalytics,
  savingsInvestmentChart,
  portfolioValueVsDepositsChart,
  portfolioProfitLossTrendChart,
  portfolioTrendGranularity,
  setPortfolioTrendGranularity,
  portfolioTrendYear,
  setPortfolioTrendYear,
  portfolioTrendYears,
  scopedPortfolioReturns,
  closedProfitChart,
  openReturnChart,
  closedReturnDistributionChart,
  portfolioHeatmapChart,
  portfolioDividendsChart,
  filteredClosedInvestmentRows,
  closedInvestmentsExport,
  closedInvestmentsSummary,
  closedInvestmentsLimit,
  setClosedInvestmentsLimit,
  closedInvestmentFilters,
  setClosedInvestmentFilters,
  closedInvestmentSort,
  setClosedInvestmentSort,
  closedInvestmentFilterOptions,
  pagedClosedInvestments,
  negativeColor,
  positiveColor,
  closedInvestmentsPage,
  setClosedInvestmentsPage,
  closedInvestmentsPageCount
}: any): JSX.Element {
  const safePortfolioAnalytics = portfolioAnalytics ?? {};
  const safeFilteredClosedInvestmentRows = filteredClosedInvestmentRows ?? [];
  const safePagedClosedInvestments = pagedClosedInvestments ?? [];
  const safeClosedInvestmentFilters = closedInvestmentFilters ?? {};
  const safeClosedInvestmentSort = closedInvestmentSort ?? { key: 'closeTime', dir: 'desc' };
  const safeClosedInvestmentFilterOptions = closedInvestmentFilterOptions ?? {};
  const filter = (field: string, value: string): void => setClosedInvestmentFilters((current: any) => ({ ...current, [field]: value }));
  const sort = (field: string): void => setClosedInvestmentSort(toggleSort(safeClosedInvestmentSort, field as ClosedInvestmentFilterKey));

  return (
    <Stack spacing={3}>
      {safePortfolioAnalytics.isError && (
        <Alert severity="error">
          Nie udało się pobrać analityki portfela: {safePortfolioAnalytics.error?.message ?? 'nieznany błąd'}
        </Alert>
      )}
      <MetricGrid>
        <Metric title="Nominalna stopa zwrotu" value={scopedPortfolioReturns?.nominalReturnPct === null || scopedPortfolioReturns?.nominalReturnPct === undefined ? '—' : `${scopedPortfolioReturns.nominalReturnPct.toFixed(2)}%`} tone={scopedPortfolioReturns?.nominalReturnPct < 0 ? 'negative' : 'positive'} />
        <Metric title="Szac. IRR" value={safePortfolioAnalytics.data?.irrPct === null || safePortfolioAnalytics.data?.irrPct === undefined ? '—' : `${safePortfolioAnalytics.data.irrPct.toFixed(2)}%`} />
        <Metric title="Zamknięte inwestycje" value={safeFilteredClosedInvestmentRows.length} />
        <Metric title="Stopa po filtrach" value={closedInvestmentsSummary ? `${closedInvestmentsSummary.returnPct.toFixed(2)}%` : '—'} tone={closedInvestmentsSummary && closedInvestmentsSummary.returnPct < 0 ? 'negative' : 'positive'} />
      </MetricGrid>
      <Card variant="outlined"><CardHeader title="Alokacja oszczędności" /><CardContent><Chart option={savingsInvestmentChart} /></CardContent></Card>
      <TwoColumns>
        <Card variant="outlined"><CardHeader title="Wartość portfela po filtrach" subheader="Historia jest szacowana na podstawie gotówki i ostatnich cen transakcji, a nie dawnych notowań giełdowych. Wpłaty netto obejmują zapisane wpłaty minus wypłaty, przeliczone na PLN według daty operacji. Wartość historyczną przeliczamy po kursie NBP z końca okresu lub ostatnim wcześniejszym. Braki kursów są oznaczone nad raportem. Punkt bieżący pokazuje aktualną wartość." /><CardContent><Chart option={portfolioValueVsDepositsChart} height={360} /></CardContent></Card>
        <Card variant="outlined"><CardHeader title="Zysk i straty zamkniętych pozycji" subheader="Zrealizowany wynik zamkniętych pozycji narastająco według wspólnego zakresu analizy." /><CardContent><Chart option={portfolioProfitLossTrendChart} height={360} /></CardContent></Card>
      </TwoColumns>
      <TwoColumns>
        <Card variant="outlined"><CardHeader title="Wynik zamkniętych inwestycji" subheader="Zgrupowane po tickerach i liczone według aktywnych filtrów." /><CardContent><Chart option={closedProfitChart} height={360} /></CardContent></Card>
        <Card variant="outlined"><CardHeader title="Zwrot otwartych pozycji" subheader="Bieżące stopy zwrotu aktywnych pozycji." /><CardContent><Chart option={openReturnChart} height={360} /></CardContent></Card>
      </TwoColumns>
      <Card variant="outlined"><CardHeader title="Rozkład stóp zwrotu zamkniętych inwestycji" /><CardContent><Chart option={closedReturnDistributionChart} height={320} /></CardContent></Card>
      <Card variant="outlined"><CardHeader title="Dywidendy netto miesięcznie" subheader="Wpływy z dywidend zgodne z zakresem analizy." /><CardContent><Chart option={portfolioDividendsChart} height={380} /></CardContent></Card>
      <Card variant="outlined"><CardHeader title="Mapa ciepła portfela" subheader="Wielkość pola = wartość pozycji, etykieta = stopa zwrotu." /><CardContent><Chart option={portfolioHeatmapChart} height={340} /></CardContent></Card>
      <Card variant="outlined">
        <CardHeader
          title="Zamknięte inwestycje"
          action={(
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1} alignItems={{ xs: 'flex-end', sm: 'center' }}>
              <ReportExportButtons
                baseName="zamkniete-inwestycje"
                headers={['Liczba inwestycji', 'Suma zakupu', 'Suma sprzedaży', 'Wynik', 'Stopa zwrotu (%)']}
                rows={safeFilteredClosedInvestmentRows.length ? [[safeFilteredClosedInvestmentRows.length, closedInvestmentsSummary?.purchase ?? '', closedInvestmentsSummary?.sale ?? '', closedInvestmentsSummary?.profit ?? '', Number((closedInvestmentsSummary?.returnPct ?? 0).toFixed(2))]] : []}
                allHeaders={closedInvestmentsExport?.headers}
                allRows={closedInvestmentsExport?.rows}
                summaryLabel="Eksportuj tylko podsumowanie"
                allLabel="Eksportuj wszystko"
              />
              <TextField select label="Na stronie" value={closedInvestmentsLimit} onChange={(event) => setClosedInvestmentsLimit(Number(event.target.value))} size="small" sx={{ width: 130 }}>
                {[10, 25, 50, 100, 200, 500].map((limit) => <MenuItem key={limit} value={limit}>{limit}</MenuItem>)}
              </TextField>
            </Stack>
          )}
        />
        <CardContent sx={{ p: 0, overflowX: 'auto' }}>
          <Table size="small" sx={{ minWidth: 1520 }}>
            <TableHead>
              <TableRow>
                {CLOSED_INVESTMENT_COLUMNS.map((column) => {
                  if (column.key === 'profitLoss') {
                    return <ProfitLossSignFilterHeader key={column.key} value={safeClosedInvestmentFilters.profitLoss} sortKey={safeClosedInvestmentSort.key} sortDir={safeClosedInvestmentSort.dir} onFilter={filter} onSort={sort} />;
                  }
                  if (column.key === 'returnPct') {
                    return <ReturnPctRangeFilterHeader key={column.key} value={safeClosedInvestmentFilters.returnPct} sortKey={safeClosedInvestmentSort.key} sortDir={safeClosedInvestmentSort.dir} onFilter={filter} onSort={sort} />;
                  }
                  return <FilterHeader key={column.key} label={column.label} field={column.key} value={safeClosedInvestmentFilters[column.key]} options={safeClosedInvestmentFilterOptions[column.key]} sortKey={safeClosedInvestmentSort.key} sortDir={safeClosedInvestmentSort.dir} onFilter={filter} onSort={sort} align={['volume', 'purchaseValue', 'saleValue'].includes(column.key) ? 'right' : undefined} />;
                })}
              </TableRow>
            </TableHead>
            <TableBody>
              {safePagedClosedInvestments.map((row: any) => (
                <TableRow key={row.source.id}>
                  <TableCell>{row.account}</TableCell>
                  <TableCell>{row.ticker}</TableCell>
                  <TableCell>{row.instrumentName}</TableCell>
                  <TableCell>{row.openTime}</TableCell>
                  <TableCell>{row.closeTime}</TableCell>
                  <TableCell align="right">{row.volume}</TableCell>
                  <TableCell align="right">{row.purchaseValue}</TableCell>
                  <TableCell align="right">{row.saleValue}</TableCell>
                  <TableCell align="right" sx={{ color: row.profitLossSort < 0 ? negativeColor : positiveColor, fontWeight: 600 }}>{row.profitLoss}</TableCell>
                  <TableCell align="right" sx={{ color: row.returnPctSort < 0 ? negativeColor : positiveColor, fontWeight: 600 }}>{row.returnPct}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <Stack direction="row" spacing={1} justifyContent="flex-end" alignItems="center" sx={{ p: 2 }}>
            <Typography variant="body2" color="text.secondary">Strona {Math.min(closedInvestmentsPage + 1, closedInvestmentsPageCount)} z {closedInvestmentsPageCount}</Typography>
            <Button size="small" variant="outlined" disabled={closedInvestmentsPage === 0} onClick={() => setClosedInvestmentsPage((page: number) => Math.max(0, page - 1))}>Poprzednia</Button>
            <Button size="small" variant="outlined" disabled={closedInvestmentsPage + 1 >= closedInvestmentsPageCount} onClick={() => setClosedInvestmentsPage((page: number) => Math.min(closedInvestmentsPageCount - 1, page + 1))}>Następna</Button>
          </Stack>
        </CardContent>
      </Card>
    </Stack>
  );
}
