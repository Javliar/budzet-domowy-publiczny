import { useState } from 'react';

export type PortfolioTrendGranularity = 'DAY' | 'WEEK' | 'MONTH' | 'YEAR';

/** Stan filtrów analityki portfela w Raportach (rachunek, zakres dat, szczegółowość i rok wykresu trendu). */
export function usePortfolioAnalyticsFilters() {
  const [portfolioAnalyticsAccountId, setPortfolioAnalyticsAccountId] = useState<string>('');
  const [portfolioDateFrom, setPortfolioDateFrom] = useState('');
  const [portfolioDateTo, setPortfolioDateTo] = useState('');
  const [portfolioTrendGranularity, setPortfolioTrendGranularity] = useState<PortfolioTrendGranularity>('MONTH');
  const [portfolioTrendYear, setPortfolioTrendYear] = useState<string>('ALL');
  return {
    portfolioAnalyticsAccountId, setPortfolioAnalyticsAccountId,
    portfolioDateFrom, setPortfolioDateFrom,
    portfolioDateTo, setPortfolioDateTo,
    portfolioTrendGranularity, setPortfolioTrendGranularity,
    portfolioTrendYear, setPortfolioTrendYear
  };
}
