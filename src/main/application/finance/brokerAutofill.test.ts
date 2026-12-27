import { describe, expect, it } from 'vitest';
import { matchInstrument, ruleFor, sideFromSign, sideFromValues, signedNumber } from './brokerAutofill';
import { FinanceService } from './FinanceService';

describe('automatyczne uzupełnianie importu brokera', () => {
  it('reguła: tekst w wybranej lub dowolnej kolumnie, bez polskich znaków i wielkości liter', () => {
    const row = { Opis: 'KUPNO Orlen S.A.', Kwota: '-1 200,00' };
    const rules = [{ contains: 'sprzedaż', side: 'SELL' as const }, { contains: 'kupno', column: 'Opis', side: 'BUY' as const }, { contains: 'orlen', ticker: 'pkn' }];
    expect(ruleFor(row, rules, 'side')?.value).toBe('BUY');
    expect(ruleFor(row, rules, 'ticker')?.value).toBe('PKN');
    expect(ruleFor({ Opis: 'SPRZEDAZ CDR' }, rules, 'side')?.value).toBe('SELL');
    expect(ruleFor({ Inna: 'kupno' }, [{ contains: 'kupno', column: 'Opis', side: 'BUY' }], 'side')).toBeNull();
  });
  it('znak kwoty: różne zapisy liczb', () => {
    expect(signedNumber('-1 234,50')).toBe(-1234.5);
    expect(signedNumber('(120.00)')).toBe(-120);
    expect(signedNumber('1.234,50-')).toBe(-1234.5);
    expect(signedNumber('+15,5 PLN')).toBe(15.5);
    expect(signedNumber('abc')).toBeNull();
    expect(sideFromSign({ Kwota: '-100' }, { column: 'Kwota', negativeIs: 'BUY' })).toBe('BUY');
    expect(sideFromSign({ Kwota: '100' }, { column: 'Kwota', negativeIs: 'BUY' })).toBe('SELL');
    expect(sideFromSign({ Ilosc: '-3' }, { column: 'Ilosc', negativeIs: 'SELL' })).toBe('SELL');
    expect(sideFromSign({ Kwota: '0' }, { column: 'Kwota', negativeIs: 'BUY' })).toBeNull();
  });
  it('dopasowanie instrumentu: ISIN, nazwa, ticker w nazwie — tylko jednoznacznie', () => {
    const list = [{ ticker: 'PKN', name: 'Orlen S.A.', isin: 'PLPKN0000018' }, { ticker: 'CDR', name: 'CD Projekt', isin: null }, { ticker: 'CDR', name: 'CD PROJEKT SA', isin: null }, { ticker: 'ALE', name: 'Allegro', isin: null }, { ticker: 'ALL', name: 'Allegro', isin: null }];
    expect(matchInstrument('cokolwiek', 'PLPKN0000018', list)).toEqual({ ticker: 'PKN', how: 'ISIN PLPKN0000018' });
    expect(matchInstrument('ORLEN SA', null, list)?.ticker).toBeUndefined();
    expect(matchInstrument('Orlen S.A.', null, list)?.ticker).toBe('PKN');
    expect(matchInstrument('cd projekt', null, list)?.ticker).toBe('CDR');
    expect(matchInstrument('Zakup CDR na GPW', null, list)?.ticker).toBe('CDR');
    expect(matchInstrument('Allegro', null, list)).toBeNull();
  });
  it('podgląd importu: reguły, znak kwoty i dopasowanie instrumentu z oznaczeniem uzupełnień', async () => {
    const prisma = { appSetting: {}, instrument: { findMany: async () => [{ id: 'i1', ticker: 'CDR', name: 'CD Projekt', isin: 'PLOPTTC00011' }] }, trade: { findMany: async () => [{ instrumentId: 'i1' }] } };
    const service = new FinanceService(prisma as any);
    const text = ['Data;Opis;Ilość;Cena;Kwota', '2026-09-01;KUPNO Orlen;2;50,00;-100,00', '2026-09-02;CD Projekt;1;200,00;200,00', '2026-09-03;Nieznana;1;10,00;'].join('\n');
    const preview = await service.previewBrokerTradeImport({
      accountId: 'acc', format: 'CSV', fileName: 'operacje.csv', text,
      mapping: { executedAt: 'Data', quantity: 'Ilość', price: 'Cena', side: '', ticker: '', instrumentName: 'Opis', rules: [{ contains: 'orlen', ticker: 'PKN' }], sideSign: { column: 'Kwota', negativeIs: 'BUY' } }
    });
    expect(preview.status).toBe('READY');
    expect(preview.rows[0]).toMatchObject({ ticker: 'PKN', side: 'BUY', errors: [] });
    expect(preview.rows[0]!.autofilled).toEqual(['ticker: reguła „orlen”', 'operacja: znak kolumny „Kwota”']);
    expect(preview.rows[1]).toMatchObject({ ticker: 'CDR', side: 'SELL', errors: [] });
    expect(preview.rows[1]!.autofilled).toContain('ticker: nazwa instrumentu');
    expect(preview.rows[2]!.errors).toEqual(expect.arrayContaining(['Brak tickera', 'Brak operacji BUY/SELL']));
  });
  it('słownik wartości kolumny operacji: tekst oraz + i - (także dla liczb)', () => {
    const values = [{ value: '+', side: 'BUY' as const }, { value: '-', side: 'SELL' as const }, { value: 'K', side: 'BUY' as const }, { value: 'Sprzedaż', side: 'SELL' as const }];
    expect(sideFromValues('+', values)).toBe('BUY');
    expect(sideFromValues('-', values)).toBe('SELL');
    expect(sideFromValues('-12,5', values)).toBe('SELL');
    expect(sideFromValues('3', values)).toBe('BUY');
    expect(sideFromValues('k', values)).toBe('BUY');
    expect(sideFromValues('SPRZEDAZ', values)).toBe('SELL');
    expect(sideFromValues('X', values)).toBeNull();
    expect(sideFromValues('+', [])).toBeNull();
  });
  it('podgląd: wartości kolumn, słownik operacji, ticker globalny i wpisany w wierszu', async () => {
    const prisma = { appSetting: {}, instrument: { findMany: async () => [] }, trade: { findMany: async () => [] } };
    const service = new FinanceService(prisma as any);
    const text = ['Data;Nazwa;Znak;Ilość;Cena', '2026-09-01;Spółka A;+;2;50,00', '2026-09-02;Spółka B;-;1;200,00', '2026-09-03;Spółka C;+;1;10,00'].join(String.fromCharCode(10));
    const preview = await service.previewBrokerTradeImport({
      accountId: 'acc', format: 'CSV', fileName: 'p.csv', text,
      mapping: { executedAt: 'Data', quantity: 'Ilość', price: 'Cena', side: 'Znak', ticker: '', instrumentName: 'Nazwa', sideValues: [{ value: '+', side: 'BUY' }, { value: '-', side: 'SELL' }], defaults: { ticker: 'GLOB' }, rowTickers: { '3': 'bbb' } }
    });
    expect(preview.columnValues?.['Znak']).toEqual(['+', '-']);
    expect(preview.totalRows).toBe(3);
    expect(preview.rows.map((r) => [r.ticker, r.side, r.errors.length])).toEqual([['GLOB', 'BUY', 0], ['BBB', 'SELL', 0], ['GLOB', 'BUY', 0]]);
    expect(preview.rows[1]!.autofilled).toContain('ticker: wpisany w wierszu');
  });
});
