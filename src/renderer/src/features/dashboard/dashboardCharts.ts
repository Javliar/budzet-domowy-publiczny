// Opcje wykresów ECharts Dashboardu. Treść przeniesiona z App.tsx bez zmian;
// App.tsx wywołuje te funkcje w useMemo z tymi samymi zależnościami co wcześniej.
import { escapeHtml } from '../../lib/export';
import { formatChartMoney, monthLabel } from '../../lib/chartSeries';
import { categoryChartColor, chartLabelColorFor, NEGATIVE_COLOR, POSITIVE_COLOR } from '../../ui/chartColors';
import { applyChartTheme, type ChartContext } from '../../ui/chartTheme';

type MonthlyFlowRow = { month: string; incomeMinor: string; expenseMinor: string; cashflowMinor: string };
type CategoryMonthlyRow = { month: string; categoryName: string; amountMinor: string };

/** Stopa oszczędności miesiąca: cashflow / przychody × 100; brak przychodów → brak punktu (null), nie 0%. */
export function savingsRatePct(row: MonthlyFlowRow): number | null {
  const income = Number(BigInt(row.incomeMinor));
  return income > 0 ? Math.round(Number(BigInt(row.cashflowMinor)) / income * 1000) / 10 : null;
}

export function buildDashboardMoneyChart(ctx: ChartContext, { dashboardMonthlySeries }: { dashboardMonthlySeries: readonly MonthlyFlowRow[] }): Record<string, any> {
  const { seriesColors } = ctx.palette;
  const withChartTheme = (option: Record<string, any>): Record<string, any> => applyChartTheme(option, ctx.palette);
  return withChartTheme({
    color: seriesColors,
    tooltip: {
      trigger: 'axis',
      formatter: (params: any) => {
        const items = Array.isArray(params) ? params : [params];
        const lines = items.filter((item) => item.value !== null && item.value !== undefined).map((item) => `${item.marker}${escapeHtml(String(item.seriesName ?? ''))}: ${item.seriesName === 'Stopa oszczędności' ? `${Number(item.value).toLocaleString('pl-PL', { maximumFractionDigits: 1 })}%` : formatChartMoney(Number(item.value), 'PLN')}`);
        return [escapeHtml(String(items[0]?.axisValueLabel ?? items[0]?.axisValue ?? '')), ...lines].join('<br/>');
      }
    },
    legend: { data: ['Przychody', 'Wydatki', 'Cashflow', 'Stopa oszczędności'] },
    grid: { left: 86, right: 56, top: 44, bottom: 34 },
    xAxis: { type: 'category', data: dashboardMonthlySeries.map((row) => monthLabel(row.month)) },
    yAxis: [
      { type: 'value', axisLabel: { formatter: (value: number) => formatChartMoney(value, 'PLN') } },
      { type: 'value', splitLine: { show: false }, axisLabel: { formatter: (value: number) => `${value}%` } }
    ],
    series: [
      { name: 'Przychody', type: 'bar', data: dashboardMonthlySeries.map((row) => Number(row.incomeMinor) / 100) },
      { name: 'Wydatki', type: 'bar', itemStyle: { color: ctx.errorColor }, data: dashboardMonthlySeries.map((row) => Math.abs(Number(row.expenseMinor)) / 100) },
      { name: 'Cashflow', type: 'line', smooth: true, data: dashboardMonthlySeries.map((row) => Number(row.cashflowMinor) / 100) },
      { name: 'Stopa oszczędności', type: 'line', yAxisIndex: 1, smooth: true, connectNulls: false, itemStyle: { color: POSITIVE_COLOR }, lineStyle: { type: 'dashed', width: 2 }, label: { show: true, fontSize: 11, formatter: ({ value }: { value: number }) => `${Math.round(value)}%` }, data: dashboardMonthlySeries.map(savingsRatePct) }
    ]
});
}

export function buildDashboardCategoryChart(ctx: ChartContext, { expensesByCategoryMonthly, dashboardMonthKeys }: { expensesByCategoryMonthly: readonly CategoryMonthlyRow[]; dashboardMonthKeys: ReadonlySet<string> }): Record<string, any> {
  const chartCategoryMode = ctx.categoryMode;
  const withChartTheme = (option: Record<string, any>): Record<string, any> => applyChartTheme(option, ctx.palette);
    const totalsByCategory = new Map<string, number>();
    const rows = expensesByCategoryMonthly.filter((row) => dashboardMonthKeys.size === 0 || dashboardMonthKeys.has(row.month));
    rows.forEach((row) => totalsByCategory.set(row.categoryName, (totalsByCategory.get(row.categoryName) ?? 0) + Math.abs(Number(row.amountMinor))));
    const months = Array.from(new Set(rows.map((row) => row.month))).sort();
    const visibleCategories = Array.from(totalsByCategory.entries()).sort(([, a], [, b]) => b - a).slice(0, 8).map(([name]) => name);
    const categoryNames = totalsByCategory.size > visibleCategories.length ? [...visibleCategories, 'Inne'] : visibleCategories;
    const totalsByMonth = new Map(months.map((month) => [month, 0]));
    const visibleSet = new Set(visibleCategories);
    const amountByMonthCategory = new Map<string, number>();
    rows.forEach((row) => {
      const month = row.month;
      const amount = Math.abs(Number(row.amountMinor));
      const categoryName = visibleSet.has(row.categoryName) ? row.categoryName : 'Inne';
      totalsByMonth.set(month, (totalsByMonth.get(month) ?? 0) + amount);
      amountByMonthCategory.set(`${month}:${categoryName}`, (amountByMonthCategory.get(`${month}:${categoryName}`) ?? 0) + amount);
    });
    const amountFor = (month: string, categoryName: string): number => amountByMonthCategory.get(`${month}:${categoryName}`) ?? 0;
    return withChartTheme({
      color: categoryNames.map((categoryName) => categoryChartColor(categoryName, chartCategoryMode)),
      tooltip: {
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
        formatter: (params: any) => {
          const items = Array.isArray(params) ? params : [params];
          const lines = items
            .filter((item) => Number(item.value) > 0)
            .map((item) => `${item.marker}${escapeHtml(String(item.seriesName ?? ''))}: ${Number(item.value).toFixed(1)}%`);
          const month = items[0]?.axisValueLabel ?? items[0]?.axisValue ?? '';
          return [escapeHtml(month), ...lines].join('<br/>');
        }
      },
      legend: { type: 'scroll', top: 0 },
      grid: { left: 54, right: 18, top: 58, bottom: 34 },
      xAxis: { type: 'category', data: months.map(monthLabel) },
      yAxis: { type: 'value', max: 100, axisLabel: { formatter: (value: number) => `${value}%` } },
      series: categoryNames.map((categoryName) => ({
        name: categoryName,
        type: 'bar',
        stack: 'wydatki',
        emphasis: { focus: 'series' },
        label: {
          show: true,
          position: 'inside',
          color: chartLabelColorFor(categoryChartColor(categoryName, chartCategoryMode)),
          fontWeight: 600,
          formatter: ({ value }: { value: number }) => Number(value) >= 7 ? `${Number(value).toFixed(0)}%` : ''
        },
        data: months.map((month) => {
          const amountMinor = amountFor(month, categoryName);
          const totalMinor = totalsByMonth.get(month) ?? 0;
          return { value: totalMinor === 0 ? 0 : amountMinor / totalMinor * 100, amountMinor };
        })
      }))
    });
}

export function buildSavingsInvestmentChart(ctx: ChartContext, { savingsInvestmentRows }: { savingsInvestmentRows: readonly { name: string; value: { amountMinor: string } }[] }): Record<string, any> {
  const { seriesColors } = ctx.palette;
  const withChartTheme = (option: Record<string, any>): Record<string, any> => applyChartTheme(option, ctx.palette);
  return withChartTheme({
    color: seriesColors,
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
    grid: { left: 150, right: 24, top: 24, bottom: 30 },
    xAxis: { type: 'value', axisLabel: { formatter: (value: number) => formatChartMoney(value, 'PLN') } },
    yAxis: { type: 'category', inverse: true, data: savingsInvestmentRows.map((row) => row.name) },
    series: [{ name: 'Wartość', type: 'bar', label: { show: true, position: 'right', formatter: ({ value }: { value: number }) => formatChartMoney(value, 'PLN') }, data: savingsInvestmentRows.map((row) => Number(row.value.amountMinor) / 100) }]
});
}

export function buildPortfolioResultChart(ctx: ChartContext, { dashboardData }: { dashboardData: { portfolioValue: { amountMinor: string }; portfolioPnl: { amountMinor: string } } | undefined }): Record<string, any> {
  const { seriesColors } = ctx.palette;
  const withChartTheme = (option: Record<string, any>): Record<string, any> => applyChartTheme(option, ctx.palette);
  return withChartTheme({
    color: [seriesColors[0], dashboardData && BigInt(dashboardData.portfolioPnl.amountMinor) < 0n ? NEGATIVE_COLOR : POSITIVE_COLOR],
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
    legend: { data: ['Wartość', 'Zysk/strata'] },
    xAxis: { type: 'category', data: ['Portfel'] },
    yAxis: { type: 'value', axisLabel: { formatter: (value: number) => formatChartMoney(value, 'PLN') } },
    series: [
      { name: 'Wartość', type: 'bar', label: { show: true, position: 'top', formatter: ({ value }: { value: number }) => formatChartMoney(value, 'PLN') }, data: [dashboardData ? Number(dashboardData.portfolioValue.amountMinor) / 100 : 0] },
      { name: 'Zysk/strata', type: 'bar', label: { show: true, position: 'top', formatter: ({ value }: { value: number }) => formatChartMoney(value, 'PLN') }, data: [dashboardData ? Number(dashboardData.portfolioPnl.amountMinor) / 100 : 0] }
    ]
});
}

type ValuedAsset = { currentValuePln?: { amountMinor: string } | null; currentValue: { amountMinor: string; currency: string }; includeInDashboard?: boolean | null };
const assetPlnMinor = (asset: ValuedAsset): bigint => BigInt(asset.currentValuePln?.amountMinor ?? (asset.currentValue.currency === 'PLN' ? asset.currentValue.amountMinor : '0'));
const assetPln = (asset: ValuedAsset): number => Number(assetPlnMinor(asset)) / 100;

/**
 * Majątek netto na Dashboardzie: konta i inwestycje (w PLN) + aktywa własne − długi.
 * Aktywa wyłączone z Dashboardu zwracamy osobno, bo o tyle wynik różni się od zakładki Majątek.
 */
export function dashboardNetWorth(holdings: readonly { amountMinor: string }[], wealth: { customAssets: readonly ValuedAsset[]; liabilitiesValue: { amountMinor: string } }): { netWorthMinor: bigint; liabilitiesMinor: bigint; hiddenAssetsMinor: bigint } {
  const sum = (assets: readonly ValuedAsset[]): bigint => assets.reduce((total, asset) => total + assetPlnMinor(asset), 0n);
  const liabilitiesMinor = BigInt(wealth.liabilitiesValue.amountMinor);
  const holdingsMinor = holdings.reduce((total, amount) => total + BigInt(amount.amountMinor), 0n);
  return {
    netWorthMinor: holdingsMinor + sum(wealth.customAssets.filter((asset) => asset.includeInDashboard !== false)) - liabilitiesMinor,
    liabilitiesMinor,
    hiddenAssetsMinor: sum(wealth.customAssets.filter((asset) => asset.includeInDashboard === false))
  };
}

/** Gotówka poza bankiem z Majątku (zaznaczona do dashboardu) — w PLN, część „Wolnych środków”. */
export function outsideCashMinor(customAssetRows: readonly any[] | undefined): bigint {
  return (customAssetRows ?? []).filter((a) => a.type === 'CASH_OUTSIDE_BANK' && a.includeInDashboard !== false).reduce((sum: bigint, a: any) => sum + BigInt(a.currentValuePln?.amountMinor ?? (a.currentValue.currency === 'PLN' ? a.currentValue.amountMinor : '0')), 0n);
}

export function buildDashboardWealthChart(ctx: ChartContext, { dashboardData, customAssetRows }: { dashboardData: { cashBalance: { amountMinor: string }; portfolioValue: { amountMinor: string }; bondsValue: { amountMinor: string }; depositsValue: { amountMinor: string } } | undefined; customAssetRows: readonly { includeInDashboard?: boolean | null; currentValuePln?: { amountMinor: string } | null; currentValue: { amountMinor: string; currency: string } }[] }): Record<string, any> {
  const { seriesColors } = ctx.palette;
  const withChartTheme = (option: Record<string, any>): Record<string, any> => applyChartTheme(option, ctx.palette);
    const shown = customAssetRows.filter((asset) => asset.includeInDashboard !== false);
    const outsideCash = shown.filter((asset: any) => asset.type === 'CASH_OUTSIDE_BANK').reduce((sum, asset) => sum + assetPln(asset), 0);
    const customAssets = shown.filter((asset: any) => asset.type !== 'CASH_OUTSIDE_BANK').reduce((sum, asset) => sum + assetPln(asset), 0);
    return withChartTheme({
    color: [seriesColors[0], seriesColors[1], seriesColors[2], seriesColors[3], seriesColors[4], POSITIVE_COLOR],
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
    grid: { left: 138, right: 28, top: 24, bottom: 34 },
    xAxis: { type: 'value', axisLabel: { formatter: (value: number) => formatChartMoney(value, 'PLN') } },
    yAxis: { type: 'category', inverse: true, data: ['Gotówka i konta', 'Portfel Inwestycyjny', 'Obligacje', 'Lokaty', 'Aktywa własne'] },
    series: [{
      name: 'Wartość',
      type: 'bar',
      label: { show: true, position: 'right', formatter: ({ value }: { value: number }) => formatChartMoney(value, 'PLN') },
      data: [
        dashboardData ? Number(dashboardData.cashBalance.amountMinor) / 100 + outsideCash : 0,
        dashboardData ? Number(dashboardData.portfolioValue.amountMinor) / 100 : 0,
        dashboardData ? Number(dashboardData.bondsValue.amountMinor) / 100 : 0,
        dashboardData ? Number(dashboardData.depositsValue.amountMinor) / 100 : 0,
        customAssets
      ]
    }]
  });
}
