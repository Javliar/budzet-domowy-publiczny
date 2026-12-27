export type PortfolioPositionLike = {
  ticker: string;
  name: string;
  value: { amountMinor: string };
  pnl: { amountMinor: string };
  returnPct: number;
  openedAt: string;
};

export type ClosedPositionLike = {
  ticker: string;
  instrumentName: string;
  saleValue: { amountMinor: string };
  profitLoss: { amountMinor: string };
  purchaseValue: { amountMinor: string };
  openTime: string;
};

export function sumMinor(values: string[]): bigint {
  return values.reduce((sum, value) => sum + BigInt(value), 0n);
}

export function buildCompanyAllocation(openRows: PortfolioPositionLike[], closedRows: ClosedPositionLike[]): Array<{ ticker: string; valueMinor: string; pnlMinor: string }> {
  const map = new Map<string, { ticker: string; value: bigint; pnl: bigint }>();
  const add = (ticker: string, value: string, pnl: string): void => {
    // Zamknięte pozycje XTB mają ticker z sufiksem giełdy (AAPL.US), otwarte — bez (AAPL).
    const key = ticker.replace(/\.[A-Z]{2}$/i, '').toUpperCase() || '-';
    const current = map.get(key) ?? { ticker: key, value: 0n, pnl: 0n };
    current.value += BigInt(value);
    current.pnl += BigInt(pnl);
    map.set(key, current);
  };
  openRows.forEach((row) => add(row.ticker, row.value.amountMinor, row.pnl.amountMinor));
  closedRows.forEach((row) => add(row.ticker, row.saleValue.amountMinor, row.profitLoss.amountMinor));
  return Array.from(map.values())
    .sort((a, b) => Number(b.value - a.value))
    .map((item) => ({ ticker: item.ticker, valueMinor: item.value.toString(), pnlMinor: item.pnl.toString() }));
}
