// Opcje wykresów ECharts zakładki Majątek. Treść przeniesiona z App.tsx bez zmian.
import { formatChartMoney, monthLabel } from '../../lib/chartSeries';
import { applyChartTheme, type ChartContext } from '../../ui/chartTheme';

export function buildWealthAssetsChart(ctx: ChartContext, { wealthAssetRows }: { wealthAssetRows: readonly { name: string; value: { amountMinor: string } }[] }): Record<string, any> {
  const { seriesColors } = ctx.palette;
  const withChartTheme = (option: Record<string, any>): Record<string, any> => applyChartTheme(option, ctx.palette);
  return withChartTheme({
    color: seriesColors,
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
    grid: { left: 120, right: 20, top: 20, bottom: 30 },
    xAxis: { type: 'value', axisLabel: { formatter: (value: number) => formatChartMoney(value, 'PLN') } },
    yAxis: { type: 'category', inverse: true, data: wealthAssetRows.map((row) => row.name) },
    series: [{ name: 'Wartość', type: 'bar', label: { show: true, position: 'right', formatter: ({ value }: { value: number }) => formatChartMoney(value, 'PLN') }, data: wealthAssetRows.map((row) => Number(row.value.amountMinor) / 100) }]
});
}

export function buildWealthTrendChart(ctx: ChartContext, { wealthTrendRows }: { wealthTrendRows: readonly { label: string; value: number }[] }): Record<string, any> {
  const { seriesColors } = ctx.palette;
  const withChartTheme = (option: Record<string, any>): Record<string, any> => applyChartTheme(option, ctx.palette);
  return withChartTheme({
    color: [seriesColors[0]],
    tooltip: { trigger: 'axis' },
    grid: { left: 92, right: 40, top: 28, bottom: 34, containLabel: true },
    xAxis: { type: 'category', data: wealthTrendRows.map((row) => row.label) },
    yAxis: { type: 'value', axisLabel: { formatter: (value: number) => formatChartMoney(value, 'PLN') } },
    series: [{ type: 'line', name: 'Majątek netto', smooth: true, areaStyle: { opacity: 0.16 }, label: { show: false }, data: wealthTrendRows.map((row) => row.value) }]
});
}

type Money = { amountMinor: string; currency: string };
const ZERO_PLN: Money = { amountMinor: '0', currency: 'PLN' };

/** Składniki majątku do wykresu i tabeli zakładki Majątek (brak danych = 0 zł). */
export function buildWealthAssetRows(overview: { cashBalance: Money; portfolioValue: Money; bondsValue: Money; depositsValue: Money; customAssetsValue: Money; customAssets?: ReadonlyArray<{ type: string; currentValuePln?: Money | null }> } | undefined) {
  // Gotówka poza bankiem (aktywo własne) pokazujemy razem z kontami — suma majątku bez zmian.
  const outside = (overview?.customAssets ?? []).filter((a) => a.type === 'CASH_OUTSIDE_BANK').reduce((n, a) => n + BigInt(a.currentValuePln?.amountMinor ?? '0'), 0n);
  const plus = (m: Money | undefined, d: bigint): Money => ({ amountMinor: (BigInt(m?.amountMinor ?? '0') + d).toString(), currency: m?.currency ?? 'PLN' });
  return [
    { name: 'Gotówka i banki', value: outside ? plus(overview?.cashBalance, outside) : overview?.cashBalance ?? ZERO_PLN },
    { name: 'Portfel inwestycyjny', value: overview?.portfolioValue ?? ZERO_PLN },
    { name: 'Obligacje skarbowe', value: overview?.bondsValue ?? ZERO_PLN },
    { name: 'Lokaty bankowe', value: overview?.depositsValue ?? ZERO_PLN },
    { name: 'Aktywa własne', value: outside ? plus(overview?.customAssetsValue, -outside) : overview?.customAssetsValue ?? ZERO_PLN }
  ];
}

/** Majątek netto w czasie: każdy miesiąc albo wartość z ostatniego miesiąca każdego roku. */
export function buildWealthTrendRows(monthly: readonly { month: string; netWorthMinor: string }[], period: 'MONTHS' | 'YEARS'): { label: string; value: number }[] {
  if (period === 'MONTHS') return monthly.map((row) => ({ label: monthLabel(row.month), value: Number(row.netWorthMinor) / 100 }));
  const grouped = new Map<string, number>();
  monthly.forEach((row) => grouped.set(row.month.slice(0, 4), Number(row.netWorthMinor) / 100));
  return Array.from(grouped.entries()).map(([label, value]) => ({ label, value }));
}
