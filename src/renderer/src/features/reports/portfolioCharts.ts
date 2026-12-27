// Opcje wykresów ECharts inwestycyjnej części Raportów (dywidendy, trend portfela, wyniki pozycji).
// Treść przeniesiona z App.tsx bez zmian; App.tsx wywołuje je w useMemo z tymi samymi zależnościami.
import { formatChartMoney, monthLabel } from '../../lib/chartSeries';
import { NEGATIVE_COLOR, POSITIVE_COLOR } from '../../ui/chartColors';
import { applyChartTheme, type ChartContext } from '../../ui/chartTheme';
import type { PortfolioTrendGranularity } from './usePortfolioAnalyticsFilters';

type TrendRow = { period: string; accountValueMinor: bigint; netDepositsMinor: bigint; profitLossMinor: bigint };

export function buildPortfolioDividendsChart(ctx: ChartContext, { filteredPortfolioDividends }: { filteredPortfolioDividends: readonly { month: string; netMinor: string }[] }): Record<string, any> {
  const { seriesColors } = ctx.palette;
  const withChartTheme = (option: Record<string, any>): Record<string, any> => applyChartTheme(option, ctx.palette);
  return withChartTheme({
    color: seriesColors,
    tooltip: { trigger: 'axis' },
    grid: { left: 78, right: 24, top: 38, bottom: filteredPortfolioDividends.length > 12 ? 74 : 42 },
    xAxis: { type: 'category', data: filteredPortfolioDividends.map((row) => monthLabel(row.month)), axisLabel: { rotate: filteredPortfolioDividends.length > 12 ? 38 : 0, hideOverlap: true } },
    yAxis: { type: 'value', axisLabel: { formatter: (value: number) => formatChartMoney(value, 'PLN') } },
    series: [{
      type: 'bar',
      name: 'Dywidendy netto',
      barMaxWidth: 46,
      label: { show: filteredPortfolioDividends.length <= 18, position: 'top', formatter: ({ value }: { value: number }) => formatChartMoney(value, 'PLN') },
      data: filteredPortfolioDividends.map((row) => Number(row.netMinor) / 100)
    }]
});
}

export function buildPortfolioValueVsDepositsChart(ctx: ChartContext, { portfolioTrendSeries, portfolioTrendGranularity }: { portfolioTrendSeries: readonly TrendRow[]; portfolioTrendGranularity: PortfolioTrendGranularity }): Record<string, any> {
  const { seriesColors } = ctx.palette;
  const withChartTheme = (option: Record<string, any>): Record<string, any> => applyChartTheme(option, ctx.palette);
  return withChartTheme({
    color: [seriesColors[0], seriesColors[1]],
    tooltip: { trigger: 'axis', valueFormatter: (value: number) => formatChartMoney(Number(value), 'PLN') },
    legend: { data: ['Wartość konta', 'Wpłaty netto'] },
    grid: { left: 70, right: 24, top: 48, bottom: 34 },
    xAxis: { type: 'category', data: portfolioTrendSeries.map((row) => portfolioTrendGranularity === 'MONTH' ? monthLabel(row.period) : row.period) },
    yAxis: { type: 'value', axisLabel: { formatter: (value: number) => formatChartMoney(value, 'PLN') } },
    series: [
      { name: 'Wartość konta', type: 'line', smooth: portfolioTrendGranularity !== 'DAY', symbol: 'circle', areaStyle: { opacity: 0.12 }, data: portfolioTrendSeries.map((row) => Number(row.accountValueMinor) / 100) },
      { name: 'Wpłaty netto', type: 'line', smooth: portfolioTrendGranularity !== 'DAY', symbol: 'circle', data: portfolioTrendSeries.map((row) => Number(row.netDepositsMinor) / 100) }
    ]
});
}

export function buildPortfolioProfitLossTrendChart(ctx: ChartContext, { portfolioTrendSeries, portfolioTrendGranularity }: { portfolioTrendSeries: readonly TrendRow[]; portfolioTrendGranularity: PortfolioTrendGranularity }): Record<string, any> {
  const withChartTheme = (option: Record<string, any>): Record<string, any> => applyChartTheme(option, ctx.palette);
  return withChartTheme({
    color: [POSITIVE_COLOR],
    tooltip: { trigger: 'axis', valueFormatter: (value: number) => formatChartMoney(Number(value), 'PLN') },
    legend: { data: ['Zysk/strata'] },
    grid: { left: 70, right: 24, top: 48, bottom: 34 },
    xAxis: { type: 'category', data: portfolioTrendSeries.map((row) => portfolioTrendGranularity === 'MONTH' ? monthLabel(row.period) : row.period) },
    yAxis: { type: 'value', axisLabel: { formatter: (value: number) => formatChartMoney(value, 'PLN') } },
    series: [
      { name: 'Zysk/strata', type: 'line', smooth: portfolioTrendGranularity !== 'YEAR', symbol: 'circle', data: portfolioTrendSeries.map((row) => Number(row.profitLossMinor) / 100) }
    ]
});
}

export function buildClosedProfitChart(ctx: ChartContext, { closedInvestmentTickerPnlRows }: { closedInvestmentTickerPnlRows: readonly { ticker: string; profitLossSort: number }[] }): Record<string, any> {
  const { seriesColors } = ctx.palette;
  const withChartTheme = (option: Record<string, any>): Record<string, any> => applyChartTheme(option, ctx.palette);
  return withChartTheme({
    color: seriesColors,
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, valueFormatter: (value: number) => `${Number(value).toFixed(2)}%` },
    grid: { left: 90, right: 30, top: 20, bottom: 34 },
    xAxis: { type: 'value', axisLabel: { formatter: (value: number) => formatChartMoney(value, 'PLN') } },
    yAxis: { type: 'category', inverse: true, data: closedInvestmentTickerPnlRows.map((row) => row.ticker) },
    series: [{ name: 'Wynik', type: 'bar', label: { show: true, position: 'right', formatter: ({ value }: { value: number }) => formatChartMoney(value, 'PLN') }, data: closedInvestmentTickerPnlRows.map((row) => ({ value: row.profitLossSort / 100, itemStyle: { color: row.profitLossSort < 0 ? NEGATIVE_COLOR : POSITIVE_COLOR } })) }]
});
}

export function buildOpenReturnChart(ctx: ChartContext, { topOpenReturnRows }: { topOpenReturnRows: readonly { ticker: string; returnPctSort: number }[] }): Record<string, any> {
  const { seriesColors } = ctx.palette;
  const withChartTheme = (option: Record<string, any>): Record<string, any> => applyChartTheme(option, ctx.palette);
  return withChartTheme({
    color: seriesColors,
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
    grid: { left: 110, right: 30, top: 20, bottom: 34 },
    xAxis: { type: 'value', axisLabel: { formatter: (value: number) => `${value}%` } },
    yAxis: { type: 'category', inverse: true, data: topOpenReturnRows.map((row) => row.ticker) },
    series: [{ name: 'Zwrot', type: 'bar', label: { show: true, position: 'right', formatter: ({ value }: { value: number }) => `${value.toFixed(2)}%` }, data: topOpenReturnRows.map((row) => ({ value: Number(row.returnPctSort.toFixed(2)), itemStyle: { color: row.returnPctSort < 0 ? NEGATIVE_COLOR : POSITIVE_COLOR } })) }]
});
}

export function buildClosedReturnDistributionChart(ctx: ChartContext, { filteredClosedInvestmentRows }: { filteredClosedInvestmentRows: readonly { returnPctSort: number }[] }): Record<string, any> {
  const { seriesColors } = ctx.palette;
  const withChartTheme = (option: Record<string, any>): Record<string, any> => applyChartTheme(option, ctx.palette);
    const buckets = [
      { label: '< -20%', min: -Infinity, max: -20, count: 0 },
      { label: '-20% - 0%', min: -20, max: 0, count: 0 },
      { label: '0% - 20%', min: 0, max: 20, count: 0 },
      { label: '20% - 50%', min: 20, max: 50, count: 0 },
      { label: '> 50%', min: 50, max: Infinity, count: 0 }
    ];
    filteredClosedInvestmentRows.forEach((row) => {
      const bucket = buckets.find((item) => row.returnPctSort >= item.min && row.returnPctSort < item.max);
      if (bucket) bucket.count++;
    });
    return withChartTheme({
      color: seriesColors,
      tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
      grid: { left: 55, right: 24, top: 20, bottom: 34 },
      xAxis: { type: 'category', data: buckets.map((bucket) => bucket.label) },
      yAxis: { type: 'value' },
      series: [{ name: 'Liczba inwestycji', type: 'bar', label: { show: true, position: 'top' }, data: buckets.map((bucket, index) => ({ value: bucket.count, itemStyle: { color: seriesColors[index % seriesColors.length] } })) }]
    });
}
