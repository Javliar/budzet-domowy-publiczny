import { describe, expect, it } from 'vitest';
import { chartPaletteFor } from '../../ui/chartTheme';
import { NEGATIVE_COLOR } from '../../ui/chartColors';
import { buildReportBudgetChart, buildReportCategoryMonthlyShareChart, buildReportSummaryChart, type ChartContext } from './reportCharts';

const ctx: ChartContext = {
  palette: chartPaletteFor('light', { text: { primary: '#111111', secondary: '#555555' }, divider: '#DDDDDD' }),
  categoryMode: 'light',
  paperColor: '#FFFFFF',
  errorColor: '#C62828'
};

describe('reportCharts', () => {
  it('podsumowanie: przychody, wydatki (wartość bezwzględna) i stopa oszczędności', () => {
    const chart = buildReportSummaryChart(ctx, { filteredReportMonthlyRows: [{ month: '2026-01', incomeMinor: '200000', expenseMinor: '-150000', cashflowMinor: '50000' }] });
    expect(chart.xAxis.data).toEqual(["01'26"]);
    expect(chart.series.map((s: any) => s.data)).toEqual([[2000], [1500], [25]]);
    expect(chart.backgroundColor).toBe('transparent');
  });

  it('budżet: przekroczenie planu oznaczone kolorem straty', () => {
    const chart = buildReportBudgetChart(ctx, { reportBudgetRows: [
      { categoryName: 'Transport', year: 2026, month: 1, planned: { amountMinor: '10000' }, actual: { amountMinor: '12000' } },
      { categoryName: 'Zdrowie', year: 2026, month: 1, planned: { amountMinor: '10000' }, actual: { amountMinor: '5000' } }
    ] });
    expect(chart.series[0].data[0]).toEqual({ value: 120, itemStyle: { color: NEGATIVE_COLOR } });
    expect(chart.series[0].data[1].itemStyle.color).not.toBe(NEGATIVE_COLOR);
    expect(chart.xAxis.max).toBeCloseTo(138);
  });

  it('udział kategorii w miesiącu sumuje się do 100%', () => {
    const chart = buildReportCategoryMonthlyShareChart(ctx, { categoryMonthly: [
      { month: '2026-01', categoryName: 'A', amountMinor: '300' },
      { month: '2026-01', categoryName: 'B', amountMinor: '100' }
    ] });
    const total = chart.series.reduce((sum: number, s: any) => sum + s.data[0], 0);
    expect(total).toBeCloseTo(100);
    expect(chart.series.map((s: any) => s.name)).toEqual(['A', 'B']);
  });
});
