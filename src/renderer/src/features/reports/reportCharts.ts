// Opcje wykresów ECharts zakładki Raporty (część transakcyjna). Treść przeniesiona z App.tsx bez zmian;
// App.tsx wywołuje te funkcje w useMemo z tymi samymi zależnościami co wcześniej.
import { escapeHtml } from '../../lib/export';
import { formatChartMoney, minorToChartValue, monthLabel } from '../../lib/chartSeries';
import { categoryChartColor, chartLabelColorFor, NEGATIVE_COLOR, POSITIVE_COLOR } from '../../ui/chartColors';
import { applyChartTheme, type ChartContext } from '../../ui/chartTheme';
import { absMinorString } from './reportSummary';

export type { ChartContext } from '../../ui/chartTheme';

type MonthlyRow = { month: string; incomeMinor: string; expenseMinor: string; cashflowMinor: string };
type CategoryRow = { categoryName: string; amountMinor: string };
type CategoryMonthlyRow = { month: string; categoryName: string; amountMinor: string };
type BudgetRow = { categoryName: string; year: number; month: number; planned: { amountMinor: string }; actual: { amountMinor: string } };

export function buildReportSummaryChart(ctx: ChartContext, { filteredReportMonthlyRows }: { filteredReportMonthlyRows: readonly MonthlyRow[] }): Record<string, any> {
  const { seriesColors } = ctx.palette;
  const withChartTheme = (option: Record<string, any>): Record<string, any> => applyChartTheme(option, ctx.palette);
  return withChartTheme({
    color: [seriesColors[1], seriesColors[4], POSITIVE_COLOR],
    tooltip: {
      trigger: 'axis',
      axisPointer: { type: 'shadow' },
      formatter: (params: any) => {
        const items = Array.isArray(params) ? params : [params];
        const lines = items.map((item) => {
          const value = Number(item.value);
          const formatted = item.seriesName === 'Stopa oszczędności' ? `${value.toFixed(1)}%` : formatChartMoney(value, 'PLN');
          return `${item.marker}${item.seriesName}: ${formatted}`;
        });
        return [escapeHtml(''), ...lines].join('<br/>');
      }
    },
    legend: { data: ['Przychody', 'Wydatki', 'Stopa oszczędności'] },
    grid: { left: 60, right: 24, top: 48, bottom: 34 },
    xAxis: { type: 'category', data: filteredReportMonthlyRows.map((row) => monthLabel(row.month)) },
    yAxis: [
      { type: 'value', axisLabel: { formatter: (value: number) => formatChartMoney(value, 'PLN') } },
      { type: 'value', axisLabel: { formatter: (value: number) => `${value}%` } }
    ],
    series: [
      { name: 'Przychody', type: 'bar', data: filteredReportMonthlyRows.map((row) => minorToChartValue(row.incomeMinor)) },
      { name: 'Wydatki', type: 'bar', data: filteredReportMonthlyRows.map((row) => minorToChartValue(absMinorString(row.expenseMinor))) },
      { name: 'Stopa oszczędności', type: 'line', yAxisIndex: 1, smooth: true, label: { show: true, formatter: ({ value }: { value: number }) => `${value.toFixed(0)}%` }, data: filteredReportMonthlyRows.map((row) => {
        const income = Number(BigInt(row.incomeMinor));
        return income === 0 ? 0 : Number(BigInt(row.cashflowMinor)) / income * 100;
      }) }
    ]
});
}

export function buildReportCategoryStructureChart(ctx: ChartContext, { reportCategoryRows, reportCategoryTotal }: { reportCategoryRows: readonly CategoryRow[]; reportCategoryTotal: bigint }): Record<string, any> {
  const chartCategoryMode = ctx.categoryMode;
  const withChartTheme = (option: Record<string, any>): Record<string, any> => applyChartTheme(option, ctx.palette);
  return withChartTheme({
    color: reportCategoryRows.map((row) => categoryChartColor(row.categoryName, chartCategoryMode)),
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
    grid: { left: 238, right: 56, top: 20, bottom: 30 },
    xAxis: { type: 'value', axisLabel: { formatter: (value: number) => formatChartMoney(value, 'PLN') } },
    yAxis: {
      type: 'category',
      data: reportCategoryRows.map((row) => row.categoryName),
      inverse: true,
      axisLabel: {
        width: 220,
        overflow: 'truncate',
        ellipsis: '...'
      }
    },
    series: [{
      name: 'Wydatki',
      type: 'bar',
      label: {
        show: true,
        position: 'right',
        formatter: ({ value, dataIndex }: { value: number; dataIndex: number }) => {
          const row = reportCategoryRows[dataIndex];
          const share = row && reportCategoryTotal > 0n ? Number(BigInt(row.amountMinor)) / Number(reportCategoryTotal) * 100 : 0;
          return `${formatChartMoney(value, 'PLN')} | ${share.toFixed(1)}%`;
        }
      },
      data: reportCategoryRows.map((row) => ({ value: minorToChartValue(row.amountMinor), itemStyle: { color: categoryChartColor(row.categoryName, chartCategoryMode) } }))
    }]
});
}

export function buildReportCategoryDonutChart(ctx: ChartContext, { reportCategoryRows }: { reportCategoryRows: readonly CategoryRow[] }): Record<string, any> {
  const { chartPrimaryTextColor } = ctx.palette;
  const chartCategoryMode = ctx.categoryMode;
  const withChartTheme = (option: Record<string, any>): Record<string, any> => applyChartTheme(option, ctx.palette);
  return withChartTheme({
    color: reportCategoryRows.map((row) => categoryChartColor(row.categoryName, chartCategoryMode)),
    tooltip: { trigger: 'item', formatter: (p: any) => `${escapeHtml(p.name)}<br/>${formatChartMoney(Number(p.value), 'PLN')} | ${Number(p.percent).toFixed(1)}%` },
    legend: { type: 'scroll', bottom: 0, left: 'center' },
    series: [{
      type: 'pie',
      radius: ['46%', '72%'],
      center: ['50%', '44%'],
      avoidLabelOverlap: true,
      itemStyle: { borderColor: ctx.paperColor, borderWidth: 2, borderRadius: 4 },
      label: { show: true, formatter: (p: any) => (Number(p.percent) >= 4 ? `${Number(p.percent).toFixed(1)}%\n${formatChartMoney(Number(p.value), 'PLN')}` : ''), color: chartPrimaryTextColor },
      data: reportCategoryRows.map((row) => ({ name: row.categoryName, value: minorToChartValue(row.amountMinor), itemStyle: { color: categoryChartColor(row.categoryName, chartCategoryMode) } }))
    }]
});
}

export function buildReportBudgetChart(ctx: ChartContext, { reportBudgetRows }: { reportBudgetRows: readonly BudgetRow[] }): Record<string, any> {
  const { seriesColors } = ctx.palette;
  const chartCategoryMode = ctx.categoryMode;
  const withChartTheme = (option: Record<string, any>): Record<string, any> => applyChartTheme(option, ctx.palette);
    const maxValue = Math.max(1, ...reportBudgetRows.map((row) => Math.max(minorToChartValue(row.planned.amountMinor), minorToChartValue(row.actual.amountMinor))));
    return withChartTheme({
      color: seriesColors,
      tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
      grid: { left: 238, right: 78, top: 20, bottom: 30 },
      xAxis: { type: 'value', max: maxValue * 1.15, axisLabel: { formatter: (value: number) => formatChartMoney(value, 'PLN') } },
      yAxis: {
        type: 'category',
        data: reportBudgetRows.map((row) => row.categoryName),
        inverse: true,
        axisLabel: {
          width: 220,
          overflow: 'truncate',
          ellipsis: '...'
        }
      },
      series: [{
        name: 'Wykonanie',
        type: 'bar',
        showBackground: true,
        backgroundStyle: { color: 'rgba(127, 127, 127, 0.18)' },
        label: {
          show: true,
          position: 'right',
          formatter: ({ value, dataIndex }: { value: number; dataIndex: number }) => {
            const row = reportBudgetRows[dataIndex];
            const planned = row ? minorToChartValue(row.planned.amountMinor) : 0;
            const pct = planned > 0 ? value / planned * 100 : 0;
            return row ? `${formatChartMoney(value, 'PLN')} / ${formatChartMoney(planned, 'PLN')} | ${pct.toFixed(0)}%` : '';
          }
        },
        data: reportBudgetRows.map((row) => {
          const actual = BigInt(row.actual.amountMinor);
          const planned = BigInt(row.planned.amountMinor);
          return { value: minorToChartValue(row.actual.amountMinor), itemStyle: { color: actual > planned ? NEGATIVE_COLOR : categoryChartColor(row.categoryName, chartCategoryMode) } };
        })
      }]
    });
}

export function buildReportCategoryMonthlyShareChart(ctx: ChartContext, { categoryMonthly }: { categoryMonthly: readonly CategoryMonthlyRow[] }): Record<string, any> {
  const chartCategoryMode = ctx.categoryMode;
  const withChartTheme = (option: Record<string, any>): Record<string, any> => applyChartTheme(option, ctx.palette);
    const rows = categoryMonthly;
    const months = Array.from(new Set(rows.map((row) => row.month))).sort();
    const totalsByMonth = new Map<string, bigint>();
    const totalsByCategory = new Map<string, bigint>();
    rows.forEach((row) => {
      const amount = BigInt(row.amountMinor);
      totalsByMonth.set(row.month, (totalsByMonth.get(row.month) ?? 0n) + amount);
      totalsByCategory.set(row.categoryName, (totalsByCategory.get(row.categoryName) ?? 0n) + amount);
    });
    const topCategories = Array.from(totalsByCategory.entries()).sort(([, a], [, b]) => Number(b - a)).slice(0, 9).map(([name]) => name);
    const visibleNames = totalsByCategory.size > topCategories.length ? [...topCategories, 'Inne'] : topCategories;
    const amountByMonthCategory = new Map<string, bigint>();
    rows.forEach((row) => {
      const categoryName = topCategories.includes(row.categoryName) ? row.categoryName : 'Inne';
      const key = `${row.month}:${categoryName}`;
      amountByMonthCategory.set(key, (amountByMonthCategory.get(key) ?? 0n) + BigInt(row.amountMinor));
    });
    return withChartTheme({
      color: visibleNames.map((categoryName) => categoryChartColor(categoryName, chartCategoryMode)),
      tooltip: {
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
        formatter: (params: any) => {
          const items = Array.isArray(params) ? params : [params];
          const lines = items.filter((item) => Number(item.value) > 0).map((item) => `${item.marker}${escapeHtml(item.seriesName)}: ${Number(item.value).toFixed(1)}%`);
          const title = items[0]?.axisValueLabel ?? items[0]?.axisValue ?? '';
          return [escapeHtml(title), ...lines].join('<br/>');
        }
      },
      legend: { type: 'scroll', top: 0 },
      grid: { left: 54, right: 18, top: 58, bottom: 34 },
      xAxis: { type: 'category', data: months.map(monthLabel) },
      yAxis: { type: 'value', max: 100, axisLabel: { formatter: (value: number) => `${value}%` } },
      series: visibleNames.map((categoryName) => ({
        name: categoryName,
        type: 'bar',
        stack: 'category-share',
        emphasis: { focus: 'series' },
        label: {
          show: true,
          position: 'inside',
          color: chartLabelColorFor(categoryChartColor(categoryName, chartCategoryMode)),
          fontWeight: 600,
          formatter: ({ value }: { value: number }) => Number(value) >= 7 ? `${Number(value).toFixed(0)}%` : ''
        },
        data: months.map((month) => {
          const amount = amountByMonthCategory.get(`${month}:${categoryName}`) ?? 0n;
          const total = totalsByMonth.get(month) ?? 0n;
          return total === 0n ? 0 : Number(amount) / Number(total) * 100;
        })
      }))
    });
}

export function buildReportBudgetMonthlyShareChart(ctx: ChartContext, { reportBudgetRows }: { reportBudgetRows: readonly BudgetRow[] }): Record<string, any> {
  const chartCategoryMode = ctx.categoryMode;
  const withChartTheme = (option: Record<string, any>): Record<string, any> => applyChartTheme(option, ctx.palette);
    const rows = reportBudgetRows;
    const months = Array.from(new Set(rows.map((row) => `${row.year}-${String(row.month).padStart(2, '0')}`))).sort();
    const totalsByMonth = new Map<string, bigint>();
    const totalsByCategory = new Map<string, bigint>();
    rows.forEach((row) => {
      const key = `${row.year}-${String(row.month).padStart(2, '0')}`;
      const actual = BigInt(row.actual.amountMinor);
      totalsByMonth.set(key, (totalsByMonth.get(key) ?? 0n) + actual);
      totalsByCategory.set(row.categoryName, (totalsByCategory.get(row.categoryName) ?? 0n) + actual);
    });
    const topCategories = Array.from(totalsByCategory.entries()).sort(([, a], [, b]) => Number(b - a)).slice(0, 9).map(([name]) => name);
    const visibleNames = totalsByCategory.size > topCategories.length ? [...topCategories, 'Inne'] : topCategories;
    const amountByMonthCategory = new Map<string, bigint>();
    rows.forEach((row) => {
      const month = `${row.year}-${String(row.month).padStart(2, '0')}`;
      const categoryName = topCategories.includes(row.categoryName) ? row.categoryName : 'Inne';
      const key = `${month}:${categoryName}`;
      amountByMonthCategory.set(key, (amountByMonthCategory.get(key) ?? 0n) + BigInt(row.actual.amountMinor));
    });
    return withChartTheme({
      color: visibleNames.map((categoryName) => categoryChartColor(categoryName, chartCategoryMode)),
      tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, valueFormatter: (value: number) => `${Number(value).toFixed(1)}%` },
      legend: { type: 'scroll', top: 0 },
      grid: { left: 54, right: 18, top: 58, bottom: 34 },
      xAxis: { type: 'category', data: months.map(monthLabel) },
      yAxis: { type: 'value', max: 100, axisLabel: { formatter: (value: number) => `${value}%` } },
      series: visibleNames.map((categoryName) => ({
        name: categoryName,
        type: 'bar',
        stack: 'budget-share',
        emphasis: { focus: 'series' },
        label: {
          show: true,
          position: 'inside',
          color: chartLabelColorFor(categoryChartColor(categoryName, chartCategoryMode)),
          fontWeight: 600,
          formatter: ({ value }: { value: number }) => Number(value) >= 7 ? `${Number(value).toFixed(0)}%` : ''
        },
        data: months.map((month) => {
          const amount = amountByMonthCategory.get(`${month}:${categoryName}`) ?? 0n;
          const total = totalsByMonth.get(month) ?? 0n;
          return total === 0n ? 0 : Number(amount) / Number(total) * 100;
        })
      }))
    });
}

export function buildReportCategoryTrendChart(ctx: ChartContext, { topTrendCategories, reportMonths, categoryMonthly }: { topTrendCategories: readonly CategoryRow[]; reportMonths: readonly string[]; categoryMonthly: readonly CategoryMonthlyRow[] }): Record<string, any> {
  const chartCategoryMode = ctx.categoryMode;
  const withChartTheme = (option: Record<string, any>): Record<string, any> => applyChartTheme(option, ctx.palette);
  return withChartTheme({
    color: topTrendCategories.map((row) => categoryChartColor(row.categoryName, chartCategoryMode)),
    tooltip: { trigger: 'axis' },
    legend: { data: topTrendCategories.map((row) => row.categoryName) },
    grid: { left: 60, right: 28, top: 48, bottom: 34 },
    xAxis: { type: 'category', data: reportMonths.map(monthLabel) },
    yAxis: { type: 'value', axisLabel: { formatter: (value: number) => formatChartMoney(value, 'PLN') } },
    series: topTrendCategories.map((category, index) => ({
      name: category.categoryName,
      type: 'line',
      smooth: true,
      symbol: 'circle',
      lineStyle: { width: 3, type: index === 0 ? 'solid' : 'dashed', color: categoryChartColor(category.categoryName, chartCategoryMode) },
      itemStyle: { color: categoryChartColor(category.categoryName, chartCategoryMode) },
      data: reportMonths.map((month) => {
        const row = categoryMonthly.find((item) => item.month === month && item.categoryName === category.categoryName);
        return minorToChartValue(row?.amountMinor);
      })
    }))
});
}
