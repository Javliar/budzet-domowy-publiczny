import { describe, expect, it } from 'vitest';
import { sumAccountSeriesByPeriod, type AccountSeriesRow } from './portfolioSeries';

const row = (period: string, currency: string, value: string, deposits: string, pnl: string, pln?: AccountSeriesRow['pln']): AccountSeriesRow =>
  ({ period, currency, accountValueMinor: value, netDepositsMinor: deposits, profitLossMinor: pnl, pln });

describe('sumAccountSeriesByPeriod', () => {
  it('sumuje rachunki w tym samym okresie i sortuje okresy rosnąco', () => {
    expect(sumAccountSeriesByPeriod([
      row('2026-02', 'PLN', '300', '200', '100'),
      row('2026-01', 'PLN', '1000', '900', '100'),
      row('2026-02', 'PLN', '50', '40', '10')
    ])).toEqual([
      { period: '2026-01', accountValueMinor: 1000n, netDepositsMinor: 900n, profitLossMinor: 100n },
      { period: '2026-02', accountValueMinor: 350n, netDepositsMinor: 240n, profitLossMinor: 110n }
    ]);
  });

  it('dla obcej waluty używa przeliczenia PLN, a bez niego liczy zero', () => {
    expect(sumAccountSeriesByPeriod([
      row('2026', 'USD', '100', '100', '0', { accountValueMinor: '400', netDepositsMinor: '380', profitLossMinor: '20' }),
      row('2026', 'EUR', '999', '999', '999', null)
    ])).toEqual([{ period: '2026', accountValueMinor: 400n, netDepositsMinor: 380n, profitLossMinor: 20n }]);
  });

  it('przeliczenie PLN ma pierwszeństwo także dla serii w PLN', () => {
    expect(sumAccountSeriesByPeriod([row('2026-11-16', 'PLN', '1', '1', '1', { accountValueMinor: '5', netDepositsMinor: '4', profitLossMinor: '1' })]))
      .toEqual([{ period: '2026-11-16', accountValueMinor: 5n, netDepositsMinor: 4n, profitLossMinor: 1n }]);
  });

  it('seria bez waluty i bez przeliczenia liczy się jako zero', () => {
    expect(sumAccountSeriesByPeriod([{ period: '2026', accountValueMinor: '7', netDepositsMinor: '7', profitLossMinor: '7' }]))
      .toEqual([{ period: '2026', accountValueMinor: 0n, netDepositsMinor: 0n, profitLossMinor: 0n }]);
  });

  it('pusta lista daje pusty wynik', () => {
    expect(sumAccountSeriesByPeriod([])).toEqual([]);
  });
});
