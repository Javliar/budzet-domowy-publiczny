import { describe, expect, it } from 'vitest';
import { isXtbCommission, parseXtbCash, parseXtbClosed, xtbAccountNumber, xtbCashIdentity, xtbCashKind, xtbClosedIdentity, xtbDecimal, xtbFileCurrency, xtbInstrument, xtbMinor, xtbReportRange, xtbTables, xtbTime, xtbTradeComment } from './xtbReport';

// Dane wyłącznie demonstracyjne.
const table = (columns: string[], ...rows: string[][]) => ({ columns, rows: rows.map((row) => Object.fromEntries(columns.map((column, index) => [column, row[index] ?? '']))) });

describe('liczby i daty z raportu XTB', () => {
  it('czyta polski i angielski zapis liczb', () => {
    const cases: Array<[string, string | null]> = [
      ['1 234,56', '1234.56'], ['1,234.56', '1234.56'], ['1.234,56', '1234.56'], ['1,234,567', '1234567'], ['-500', '-500'],
      ['(12.5)', '-12.5'], ['12.30 PLN', '12.30'], ['12,50 zł', '12.50'], ['$7', '7'], ['0.75', '0.75'], ['+3', '3'], ['', null], ['-', null], ['brak', null], ['1-2', null]
    ];
    for (const [input, output] of cases) expect(xtbDecimal(input), input).toBe(output);
    expect([xtbMinor('-1234.567'), xtbMinor('0.5'), xtbMinor('7')]).toEqual([-123456n, 50n, 700n]);
  });

  it('czyta daty jako UTC i odrzuca nieczytelne', () => {
    for (const input of ['2026-01-05 10:00:00', '05.01.2026 10:00:00', '05-01-2026 10:00', '1/5/26 10:00', '46027.416666666664', '2026-01-05T11:00:00+01:00']) {
      expect(xtbTime(input), input).toBe('2026-01-05T10:00:00.000Z');
    }
    for (const input of ['', '31.02.2026', '2026-01-05 25:00:00', '13/01/2026', 'wczoraj']) expect(() => xtbTime(input), input).toThrow(/nieczytelna data/);
  });
});

describe('rozpoznawanie raportu', () => {
  it('wybiera arkusze po nazwie, a CSV po kolumnach', () => {
    const cash = table(['Type', 'Time', 'Amount']);
    const closed = table(['Position ID', 'Close Price']);
    expect(xtbTables({ 'Closed Positions': closed, 'Cash Operations': cash })).toEqual({ cash, closed, open: null });
    expect(xtbTables({ 'Operacje gotówkowe': cash, 'Zamknięte pozycje': closed, 'Otwarte pozycje': closed })).toEqual({ cash, closed, open: closed });
    expect(xtbTables({ CSV: cash }).cash).toBe(cash);
    expect(xtbTables({ CSV: closed }).closed).toBe(closed);
    expect(xtbTables({ CSV: table(['Kolumna 1']) })).toEqual({ cash: null, closed: null, open: null });
  });

  it('rozpoznaje typy operacji i prowizje', () => {
    expect(['Stock sale', 'DIVIDENT', 'Podatek od odsetek', 'Podatek u źródła', 'Wpłata', 'IKE Deposit', 'Zwrot IKE częściowy', 'Prowizja', 'Subaccount transfer', 'Sprzedaż akcji/ETF'].map(xtbCashKind))
      .toEqual(['STOCK_SELL', 'DIVIDEND', 'FREE_FUNDS_INTEREST_TAX', 'WITHHOLDING_TAX', 'DEPOSIT', 'IKE_DEPOSIT', 'WITHDRAWAL', 'OTHER', 'OTHER', 'STOCK_SELL']);
    expect([isXtbCommission('Prowizja'), isXtbCommission('Commission'), isXtbCommission('Stock sale')]).toEqual([true, true, false]);
  });

  it('czyta komentarz, symbol, rachunek, walutę i okres', () => {
    expect(xtbTradeComment('CLOSE BUY 4/10 @ 200,50')).toEqual({ quantity: '4', price: '200.50' });
    expect(xtbTradeComment('@ 200.50')).toBeNull();
    expect(xtbInstrument('novob.dk')).toEqual({ ticker: 'NOVOB', exchange: 'Nasdaq Copenhagen', providerSymbol: 'NOVOB.CO', confidence: 80 });
    expect(xtbInstrument('ABC.CONSTRUCTOR').providerSymbol).toBe('ABC.CONSTRUCTOR');
    expect(['PLN_12345678_2006-01-01_2026-12-09.xlsx', 'IKZE_12345678_a.xlsx', 'raport_2026-01-01.csv'].map(xtbAccountNumber)).toEqual(['12345678', '12345678', null]);
    expect(['USD_12345678_a.xlsx', 'IKE_12345678_a.xlsx'].map(xtbFileCurrency)).toEqual(['USD', null]);
    expect(xtbReportRange('PLN_1_2026-01-01_2026-01-31.xlsx', [])).toEqual({ from: '2026-01-01T00:00:00.000Z', toExclusive: '2026-02-01T00:00:00.000Z' });
    expect(xtbReportRange('demo.csv', ['2026-02-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'])).toEqual({ from: '2026-01-01T00:00:00.000Z', toExclusive: '2026-02-01T00:00:00.001Z' });
    expect(xtbReportRange('demo.csv', [])).toBeNull();
  });
});

describe('rekordy', () => {
  it('oddaje wszystkie operacje gotówkowe z kwotą w groszach', () => {
    const parsed = parseXtbCash(table(['Type', 'Instrument', 'Ticker', 'Time', 'Amount', 'Comment'],
      ['Deposit', '', '', '2026-01-01 08:00:00', '1 000,00', 'wpłata'],
      ['Stock purchase', 'Demo', 'demo.us', '2026-01-02 10:00:00', '-500.22', 'OPEN BUY 0.75 @ 200.50'],
      ['Withholding tax', 'Demo', 'DEMO.US', '2026-01-03 10:00:00', '-1.50', ''],
      ['Total', '', '', '', '498.28', '']));
    expect(parsed.errors).toEqual([]);
    expect(parsed.records.map((r) => [r.row, r.type, r.ticker, r.amountMinor])).toEqual([[2, 'DEPOSIT', '', '100000'], [3, 'STOCK_PURCHASE', 'DEMO.US', '-50022'], [4, 'WITHHOLDING_TAX', 'DEMO.US', '-150']]);
  });

  it('zgłasza wiersz z błędną datą lub kwotą zamiast go pominąć', () => {
    const parsed = parseXtbCash(table(['Type', 'Time', 'Amount'], ['Deposit', 'jutro', '1'], ['Deposit', '2026-01-01', 'x']));
    expect(parsed.records).toEqual([]);
    expect(parsed.errors).toEqual(['Cash Operations wiersz 2: nieczytelna data „jutro”', 'Cash Operations wiersz 3: nieczytelna kwota operacji']);
  });

  it('oddaje zamknięte pozycje z kwotami rozliczenia potrzebnymi do PIT-38', () => {
    const parsed = parseXtbClosed(table(['Symbol', 'Type', 'Volume', 'Open Time (UTC)', 'Open Price', 'Close Time (UTC)', 'Close Price', 'Purchase Value', 'Sale Value', 'Commission', 'Position ID'],
      ['DEMO.PL', 'BUY', '4', '2026-01-05 10:00:00', '50', '2026-03-05 10:00:00', '60', '200', '240', '-1.20', '77'],
      ['DEMO.PL', 'BUY', '', '2026-01-05 10:00:00', '50', '2026-03-05 10:00:00', '60', '', '', '', '78']));
    expect(parsed.records).toMatchObject([{ positionId: '77', side: 'BUY', volume: '4', openPrice: '50', purchaseValueMinor: '20000', saleValueMinor: '24000', commissionMinor: '-120', profitLossMinor: null }]);
    expect(parsed.errors).toEqual(['Closed Positions wiersz 3: nieczytelna ilość zamkniętej pozycji']);
  });

  it('tożsamość operacji nie zależy od odstępów i wielkości liter', () => {
    const base = { rawType: 'Stock purchase', ticker: 'DEMO.PL', instrumentName: 'Demo  SA', time: '2026-01-02T10:00:00.000Z', amountMinor: '-100', comment: 'OPEN BUY 1 @ 1', product: 'STC' };
    expect(xtbCashIdentity(base, 'PLN')).toBe(xtbCashIdentity({ ...base, instrumentName: 'demo sa', comment: ' open buy 1 @ 1 ' }, 'PLN'));
    expect(xtbCashIdentity(base, 'PLN')).not.toBe(xtbCashIdentity(base, 'USD'));
  });

  it('częściowe zamknięcia jednej pozycji mają różną tożsamość', () => {
    const { records } = parseXtbClosed(table(['Ticker', 'Type', 'Volume', 'Open Time', 'Close Time', 'Position ID', 'Instrument/Position'],
      ['DEMO.PL', 'BUY', '1', '2026-01-05', '2026-02-05', '77', 'x'], ['DEMO.PL', 'BUY', '1', '2026-01-05', '2026-03-05', '77', 'x']));
    expect(records.map((record) => record.positionId)).toEqual(['77', '77']);
    expect(new Set(records.map(xtbClosedIdentity)).size).toBe(2);
  });
});
