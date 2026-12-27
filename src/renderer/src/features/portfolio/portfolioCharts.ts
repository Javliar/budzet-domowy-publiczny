// Opcje wykresów ECharts zakładki Portfel Inwestycyjny (alokacja spółek, mapa cieplna).
// Treść przeniesiona z App.tsx bez zmian; App.tsx wywołuje je w useMemo z tymi samymi zależnościami.
import { escapeHtml } from '../../lib/export';
import { formatChartMoney } from '../../lib/chartSeries';
import { applyChartTheme, type ChartContext } from '../../ui/chartTheme';

type AllocationRow = { ticker: string; valueMinor: string; pnlMinor: string };

export function buildCompanyAllocationPnlChart(ctx: ChartContext, { companyAllocation, portfolioDisplayCurrency }: { companyAllocation: readonly AllocationRow[]; portfolioDisplayCurrency: string }): Record<string, any> {
  const { seriesColors } = ctx.palette;
  const withChartTheme = (option: Record<string, any>): Record<string, any> => applyChartTheme(option, ctx.palette);
  return withChartTheme({
    color: seriesColors,
    tooltip: {
      trigger: 'axis',
      axisPointer: { type: 'shadow' },
      formatter: (params: any) => {
        const items = Array.isArray(params) ? params : [params];
        const title = items[0]?.axisValueLabel ?? items[0]?.axisValue ?? '';
        const lines = items.map((item) => item.seriesName === 'Alokacja'
          ? `${item.marker}${item.seriesName}: ${formatChartMoney(Number(item.value), portfolioDisplayCurrency)}`
          : `${item.marker}${item.seriesName}: ${Number(item.value).toFixed(2)}%`);
        return [escapeHtml(title), ...lines].join('<br/>');
      }
    },
    legend: { data: ['Alokacja', 'Zwrot %'] },
    grid: { left: 72, right: 66, top: 52, bottom: 46 },
    xAxis: { type: 'category', data: companyAllocation.map((item) => item.ticker), axisLabel: { interval: 0, rotate: companyAllocation.length > 8 ? 30 : 0 } },
    yAxis: [
      { type: 'value', name: portfolioDisplayCurrency, axisLabel: { formatter: (value: number) => formatChartMoney(value, portfolioDisplayCurrency) } },
      { type: 'value', name: '%', axisLabel: { formatter: (value: number) => `${value}%` } }
    ],
    series: [
      { name: 'Alokacja', type: 'bar', label: { show: true, position: 'top', formatter: ({ value }: { value: number }) => formatChartMoney(value, portfolioDisplayCurrency) }, data: companyAllocation.map((item) => Number(item.valueMinor) / 100) },
      { name: 'Zwrot %', type: 'line', yAxisIndex: 1, smooth: true, symbolSize: 7, label: { show: true, position: 'top', formatter: ({ value }: { value: number }) => `${Number(value).toFixed(1)}%` }, data: companyAllocation.map((item) => {
        const value = Number(item.valueMinor);
        const pnl = Number(item.pnlMinor);
        return value === 0 ? 0 : pnl / Math.max(1, value - pnl) * 100;
      }) }
    ]
});
}

export function buildPortfolioHeatmapChart(ctx: ChartContext, { heatmapRows }: { heatmapRows: readonly AllocationRow[] }): Record<string, any> {
  const { seriesColors, chartPrimaryTextColor } = ctx.palette;
  const withChartTheme = (option: Record<string, any>): Record<string, any> => applyChartTheme(option, ctx.palette);
  return withChartTheme({
    color: seriesColors,
    tooltip: { formatter: (p: { name: string; value: number }) => `${escapeHtml(p.name)}<br/>Wartość: ${formatChartMoney(p.value, 'PLN')}` },
    series: [{
      type: 'treemap',
      roam: false,
      label: { color: chartPrimaryTextColor },
      data: heatmapRows.map((row) => ({ name: row.ticker, value: Number(row.valueMinor) / 100 }))
    }]
});
}
