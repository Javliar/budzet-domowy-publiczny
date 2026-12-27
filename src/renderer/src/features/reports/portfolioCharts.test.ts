import { describe, expect, it } from 'vitest';
import { chartPaletteFor, type ChartContext } from '../../ui/chartTheme';
import { NEGATIVE_COLOR, POSITIVE_COLOR } from '../../ui/chartColors';
import { buildClosedProfitChart, buildClosedReturnDistributionChart, buildPortfolioValueVsDepositsChart } from './portfolioCharts';

const ctx: ChartContext = {
  palette: chartPaletteFor('light', { text: { primary: '#111111', secondary: '#555555' }, divider: '#DDDDDD' }),
  categoryMode: 'light',
  paperColor: '#FFFFFF',
  errorColor: '#C62828'
};

describe('portfolioCharts', () => {
  it('trend: miesiące jako MM\'RR, inne okresy bez zmian, wartości w złotych', () => {
    const series = [{ period: '2026-01', accountValueMinor: 150000n, netDepositsMinor: 100000n, profitLossMinor: 50000n }];
    const monthly = buildPortfolioValueVsDepositsChart(ctx, { portfolioTrendSeries: series, portfolioTrendGranularity: 'MONTH' });
    expect(monthly.xAxis.data).toEqual(["01'26"]);
    expect(monthly.series.map((s: any) => s.data)).toEqual([[1500], [1000]]);
    const yearly = buildPortfolioValueVsDepositsChart(ctx, { portfolioTrendSeries: [{ ...series[0]!, period: '2026' }], portfolioTrendGranularity: 'YEAR' });
    expect(yearly.xAxis.data).toEqual(['2026']);
  });

  it('wynik zamkniętych pozycji: kolor wg znaku', () => {
    const chart = buildClosedProfitChart(ctx, { closedInvestmentTickerPnlRows: [{ ticker: 'AAA', profitLossSort: -2500 }, { ticker: 'BBB', profitLossSort: 1000 }] });
    expect(chart.series[0].data).toEqual([{ value: -25, itemStyle: { color: NEGATIVE_COLOR } }, { value: 10, itemStyle: { color: POSITIVE_COLOR } }]);
  });

  it('rozkład zwrotów liczy pozycje w przedziałach', () => {
    const chart = buildClosedReturnDistributionChart(ctx, { filteredClosedInvestmentRows: [{ returnPctSort: -30 }, { returnPctSort: -5 }, { returnPctSort: 0 }, { returnPctSort: 60 }, { returnPctSort: 50 }] });
    expect(chart.series[0].data.map((d: any) => d.value)).toEqual([1, 1, 1, 0, 2]);
  });
});
