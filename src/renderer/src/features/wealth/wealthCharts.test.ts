import { describe, expect, it } from 'vitest';
import { chartPaletteFor, type ChartContext } from '../../ui/chartTheme';
import { buildWealthAssetRows, buildWealthTrendChart, buildWealthTrendRows } from './wealthCharts';
import { buildDashboardWealthChart } from '../dashboard/dashboardCharts';
import { buildCompanyAllocationPnlChart, buildPortfolioHeatmapChart } from '../portfolio/portfolioCharts';

const ctx: ChartContext = {
  palette: chartPaletteFor('light', { text: { primary: '#111111', secondary: '#555555' }, divider: '#DDDDDD' }),
  categoryMode: 'light',
  paperColor: '#FFFFFF',
  errorColor: '#C62828'
};
const pln = (amountMinor: string) => ({ amountMinor, currency: 'PLN' });

describe('wykresy majątku i portfela', () => {
  it('trend majątku: miesiące albo ostatnia wartość roku', () => {
    const monthly = [{ month: '2025-12', netWorthMinor: '100000' }, { month: '2026-01', netWorthMinor: '120000' }, { month: '2026-02', netWorthMinor: '150000' }];
    expect(buildWealthTrendRows(monthly, 'MONTHS')).toEqual([{ label: "12'25", value: 1000 }, { label: "01'26", value: 1200 }, { label: "02'26", value: 1500 }]);
    expect(buildWealthTrendRows(monthly, 'YEARS')).toEqual([{ label: '2025', value: 1000 }, { label: '2026', value: 1500 }]);
    expect(buildWealthTrendChart(ctx, { wealthTrendRows: [{ label: '2026', value: 5 }] }).series[0].data).toEqual([5]);
  });

  it('składniki majątku: brak danych daje 0 zł', () => {
    expect(buildWealthAssetRows(undefined).map((row) => row.value.amountMinor)).toEqual(['0', '0', '0', '0', '0']);
  });

  it('majątek na Dashboardzie liczy tylko aktywa własne oznaczone do Dashboardu, w PLN', () => {
    const chart = buildDashboardWealthChart(ctx, {
      dashboardData: { cashBalance: pln('100'), portfolioValue: pln('200'), bondsValue: pln('300'), depositsValue: pln('400') },
      customAssetRows: [
        { currentValue: pln('1000') },
        { includeInDashboard: false, currentValue: pln('5000') },
        { currentValue: { amountMinor: '7000', currency: 'EUR' }, currentValuePln: pln('3000') },
        { currentValue: { amountMinor: '9000', currency: 'USD' }, currentValuePln: null }
      ]
    });
    expect(chart.series[0].data).toEqual([1, 2, 3, 4, 40]);
  });

  it('alokacja spółek: zwrot liczony od kosztu (wartość − wynik)', () => {
    const chart = buildCompanyAllocationPnlChart(ctx, { companyAllocation: [{ ticker: 'AAA', valueMinor: '15000', pnlMinor: '5000' }], portfolioDisplayCurrency: 'PLN' });
    expect(chart.series[0].data).toEqual([150]);
    expect(chart.series[1].data).toEqual([50]);
    expect(buildPortfolioHeatmapChart(ctx, { heatmapRows: [{ ticker: 'AAA', valueMinor: '15000', pnlMinor: '0' }] }).series[0].data).toEqual([{ name: 'AAA', value: 150 }]);
  });
  it('gotówka poza bankiem w klasie Gotówka i banki, suma bez zmian', () => {
    const pln = (amountMinor: string) => ({ amountMinor, currency: 'PLN' });
    const rows = buildWealthAssetRows({ cashBalance: pln('10000'), portfolioValue: pln('0'), bondsValue: pln('0'), depositsValue: pln('0'), customAssetsValue: pln('50000'), customAssets: [{ type: 'CASH_OUTSIDE_BANK', currentValuePln: pln('20000') }, { type: 'REAL_ESTATE', currentValuePln: pln('30000') }] });
    expect(rows[0]!.value.amountMinor).toBe('30000');
    expect(rows[4]!.value.amountMinor).toBe('30000');
  });
});
