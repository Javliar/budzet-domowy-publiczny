import { describe, expect, it } from 'vitest';
import { chartPaletteFor, type ChartContext } from '../../ui/chartTheme';
import { NEGATIVE_COLOR, POSITIVE_COLOR } from '../../ui/chartColors';
import { buildDashboardCategoryChart, buildDashboardMoneyChart, buildPortfolioResultChart, dashboardNetWorth } from './dashboardCharts';

const ctx: ChartContext = {
  palette: chartPaletteFor('dark', { text: { primary: '#EEEEEE', secondary: '#AAAAAA' }, divider: '#333333' }),
  categoryMode: 'dark',
  paperColor: '#111111',
  errorColor: '#FF5555'
};

describe('dashboardCharts', () => {
  it('przepływy: wydatki dodatnie i w kolorze błędu motywu', () => {
    const chart = buildDashboardMoneyChart(ctx, { dashboardMonthlySeries: [{ month: '2026-02', incomeMinor: '10000', expenseMinor: '-2500', cashflowMinor: '7500' }] });
    expect(chart.series.map((s: any) => s.data)).toEqual([[100], [25], [75], [75]]);
    expect(chart.series[1].itemStyle.color).toBe('#FF5555');
  });

  it('przepływy: stopa oszczędności w % na prawej osi, bez punktu przy braku przychodów', () => {
    const chart = buildDashboardMoneyChart(ctx, { dashboardMonthlySeries: [
      { month: '2026-01', incomeMinor: '1000000', expenseMinor: '-842400', cashflowMinor: '157600' },
      { month: '2026-02', incomeMinor: '0', expenseMinor: '-5000', cashflowMinor: '-5000' },
      { month: '2026-03', incomeMinor: '100000', expenseMinor: '-150000', cashflowMinor: '-50000' }
    ] });
    const rate = chart.series[3];
    expect(rate).toMatchObject({ name: 'Stopa oszczędności', yAxisIndex: 1 });
    expect(rate.data).toEqual([15.8, null, -50]);
  });

  it('kategorie: tylko wybrane miesiące, udziały sumują się do 100%', () => {
    const chart = buildDashboardCategoryChart(ctx, {
      expensesByCategoryMonthly: [
        { month: '2026-01', categoryName: 'A', amountMinor: '-300' },
        { month: '2026-01', categoryName: 'B', amountMinor: '-100' },
        { month: '2025-12', categoryName: 'A', amountMinor: '-999' }
      ],
      dashboardMonthKeys: new Set(['2026-01'])
    });
    expect(chart.xAxis.data).toEqual(["01'26"]);
    expect(chart.series.reduce((sum: number, s: any) => sum + s.data[0].value, 0)).toBeCloseTo(100);
  });

  it('wynik portfela: kolor zależy od znaku zysku, brak danych daje zera', () => {
    const loss = buildPortfolioResultChart(ctx, { dashboardData: { portfolioValue: { amountMinor: '100000' }, portfolioPnl: { amountMinor: '-5000' } } });
    expect(loss.color[1]).toBe(NEGATIVE_COLOR);
    expect(loss.series[1].data).toEqual([-50]);
    const empty = buildPortfolioResultChart(ctx, { dashboardData: undefined });
    expect(empty.color[1]).toBe(POSITIVE_COLOR);
    expect(empty.series[0].data).toEqual([0]);
  });
});

describe('dashboardNetWorth', () => {
  const pln = (amountMinor: string) => ({ amountMinor, currency: 'PLN' });
  const holdings = [pln('8824019'), pln('10559426'), pln('2112604'), pln('4860066')];
  const flat = { currentValue: pln('82000000') };
  const gold = { currentValue: pln('4200000') };

  it('odejmuje długi, więc zgadza się z „Majątkiem netto” w zakładce Majątek', () => {
    expect(dashboardNetWorth(holdings, { customAssets: [flat, gold], liabilitiesValue: pln('31200000') }))
      .toEqual({ netWorthMinor: 81356115n, liabilitiesMinor: 31200000n, hiddenAssetsMinor: 0n });
  });

  it('aktywo wyłączone z dashboardu nie wchodzi do sumy, ale jest podane osobno', () => {
    expect(dashboardNetWorth(holdings, { customAssets: [{ ...flat, includeInDashboard: false }, gold], liabilitiesValue: pln('31200000') }))
      .toEqual({ netWorthMinor: -643885n, liabilitiesMinor: 31200000n, hiddenAssetsMinor: 82000000n });
  });

  it('waluty obce bierze z wyceny w PLN, a bez kursu nie dodaje obcej kwoty jako złotych', () => {
    const usd = { amountMinor: '10000', currency: 'USD' };
    expect(dashboardNetWorth([], { customAssets: [{ currentValue: usd, currentValuePln: pln('36512') }, { currentValue: usd }], liabilitiesValue: pln('0') }).netWorthMinor).toBe(36512n);
  });

  it('bez długów i aktywów zostaje suma kont i inwestycji', () => {
    expect(dashboardNetWorth(holdings, { customAssets: [], liabilitiesValue: pln('0') }).netWorthMinor).toBe(26356115n);
  });
});
