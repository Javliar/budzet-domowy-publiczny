import { describe, expect, it } from 'vitest';
import { withSavingsResults } from './savingsInvestmentRows';

const pln = (amountMinor: string) => ({ amountMinor, currency: 'PLN' });

describe('withSavingsResults', () => {
  it('niezrealizowany zysk portfela to wynik otwartych pozycji, a nie wartość minus wpłaty', () => {
    // Wartość minus wpłaty (16 394,38 zł) zawiera też sprzedane pozycje, dywidendy i opłaty.
    const [row] = withSavingsResults([{ classKey: 'INVESTMENT_PORTFOLIO', name: 'Portfel', value: pln('10559438'), contribution: pln('8920000'), unrealized: pln('1353074') }]);
    expect(row!.profit).toEqual(pln('1639438'));
    expect(row!.unrealized).toEqual(pln('1353074'));
  });

  it('zerowy niezrealizowany zysk zostaje zerem także przy zysku ze sprzedaży', () => {
    const [row] = withSavingsResults([{ classKey: 'INVESTMENT_PORTFOLIO', name: 'Portfel', value: pln('110000'), contribution: pln('100000'), unrealized: pln('0') }]);
    expect(row!.unrealized.amountMinor).toBe('0');
    expect(row!.profit.amountMinor).toBe('10000');
  });

  it('dla obligacji i lokat oba wyniki są równe, a gotówka nie ma wyniku', () => {
    const [cash, bonds] = withSavingsResults([
      { classKey: 'CASH_BANKS', name: 'Gotówka', value: pln('300000') },
      { classKey: 'GOVERNMENT_BONDS', name: 'Obligacje', value: pln('100000'), contribution: pln('101000') }
    ]);
    expect(cash).toMatchObject({ contribution: pln('300000'), profit: pln('0'), unrealized: pln('0'), sharePct: 75 });
    expect(bonds).toMatchObject({ profit: pln('-1000'), unrealized: pln('-1000'), sharePct: 25 });
  });

  it('pusty majątek nie dzieli przez zero', () => {
    expect(withSavingsResults([{ classKey: 'CASH_BANKS', name: 'Gotówka', value: pln('0') }])[0]!.sharePct).toBe(0);
  });
});
