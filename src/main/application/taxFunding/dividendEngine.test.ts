import { describe, expect, it } from 'vitest';
import { calculateDividends, type CashOperationForTax, type DividendRate } from './dividendEngine';

const op = (id: string, type: string, ticker: string | null, time: string, amountMinor: bigint, currency = 'USD', accountId = 'a'): CashOperationForTax => ({ id, accountId, type, ticker, time: new Date(time), amountMinor, currency });
const rate = (currency: string, paidOn: string) => currency === 'USD' && paidOn === '2026-03-10' ? { rate: 4, date: '2026-03-09' } : null;

describe('dywidendy w PIT-38', () => {
  it('zagraniczna: 19% minus podatek u źródła, kurs NBP z dnia poprzedzającego', () => {
    // 10 USD × 4 = 40 zł; podatek USA 1,50 USD = 6 zł; 19% × 40 = 7,60 zł → do zapłaty 1,60 zł (zaokr. 2 zł)
    const r = calculateDividends({ year: 2026, accountIds: new Set(['a']), rate, operations: [op('d', 'DIVIDEND', 'AAPL.US', '2026-03-10T12:00:00Z', 1000n), op('w', 'WITHHOLDING_TAX', 'AAPL.US', '2026-03-10T12:00:00Z', -150n)] });
    expect(r.lines).toEqual([expect.objectContaining({ grossPlnMinor: '4000', withheldPlnMinor: '600', taxDueMinor: '160', rateDate: '2026-03-09', approximated: false })]);
    expect(r.totals).toEqual({ grossMinor: '4000', withheldMinor: '600', taxDueMinor: '200' });
    expect(r.errors).toEqual([]);
  });
  it('podatek pobrany za granicą wyższy niż 19% nie daje zwrotu', () => {
    const r = calculateDividends({ year: 2026, accountIds: new Set(['a']), rate, operations: [op('d', 'DIVIDEND', 'X.US', '2026-03-10T12:00:00Z', 1000n), op('w', 'WITHHOLDING_TAX', 'X.US', '2026-03-10T12:00:00Z', -300n)] });
    expect(r.totals.taxDueMinor).toBe('0');
  });
  it('polska dywidenda i odsetki od wolnych środków tylko informacyjnie; rachunek PLN oznaczony jako przybliżenie', () => {
    const r = calculateDividends({ year: 2026, accountIds: new Set(['a']), rate, operations: [
      op('pl', 'DIVIDEND', 'PKO.PL', '2026-06-01T10:00:00Z', 8100n, 'PLN'), op('plw', 'WITHHOLDING_TAX', 'PKO.PL', '2026-06-01T10:00:00Z', -1900n, 'PLN'),
      op('eur', 'DIVIDEND', 'SAP.DE', '2026-05-20T10:00:00Z', 5000n, 'PLN'),
      op('i', 'FREE_FUNDS_INTEREST', null, '2026-07-01T10:00:00Z', 1000n, 'PLN'), op('it', 'FREE_FUNDS_INTEREST_TAX', null, '2026-07-01T10:00:00Z', -190n, 'PLN')
    ] });
    expect(r.domestic).toEqual({ grossMinor: '8100', withheldMinor: '1900', count: 1 });
    expect(r.interest).toEqual({ grossMinor: '1000', taxMinor: '190' });
    expect(r.lines).toEqual([expect.objectContaining({ ticker: 'SAP.DE', grossPlnMinor: '5000', taxDueMinor: '950', approximated: true })]);
    expect(r.warnings.some((w) => w.includes('przeliczonych przez brokera'))).toBe(true);
  });
  it('brak kursu NBP blokuje kwotę; inne lata i rachunki są pomijane', () => {
    const r = calculateDividends({ year: 2026, accountIds: new Set(['a']), rate, operations: [op('d', 'DIVIDEND', 'MSFT.US', '2026-04-01T12:00:00Z', 1000n), op('old', 'DIVIDEND', 'MSFT.US', '2025-04-01T12:00:00Z', 1000n), op('other', 'DIVIDEND', 'MSFT.US', '2026-03-10T12:00:00Z', 1000n, 'USD', 'b')] });
    expect(r.totals.taxDueMinor).toBeNull();
    expect(r.errors).toHaveLength(1);
    expect(r.lines).toHaveLength(0);
  });
});

describe('daty dywidend w czasie polskim', () => {
  it('wypłata 1 stycznia o 0:30 czasu polskiego należy do nowego roku i bierze kurs sprzed 1 stycznia', () => {
    const asked: string[] = [];
    const rate: DividendRate = (_c, paidOn) => { asked.push(paidOn); return { rate: 4, date: '2026-12-31' }; };
    const ops = [op('d', 'DIVIDEND', 'AAPL.US', '2026-12-31T23:30:00Z', 1000n), op('w', 'WITHHOLDING_TAX', 'AAPL.US', '2026-12-31T23:30:00Z', -150n)];
    expect(calculateDividends({ year: 2026, accountIds: new Set(['a']), rate, operations: ops }).lines).toHaveLength(0);
    const r = calculateDividends({ year: 2027, accountIds: new Set(['a']), rate, operations: ops });
    expect(r.lines).toHaveLength(1);
    expect(r.lines[0]!.date).toBe('2027-01-01');
    expect(r.lines[0]!.withheldPlnMinor).toBe('600');
    expect(asked).toEqual(['2027-01-01']);
  });
});
