import { describe, expect, it } from 'vitest';
import { FinanceService, buildClosedInvestmentsFromTrades, buildPortfolioAccountSeriesFromLedger, isExternalCashFlow, parseTradeFromXtbCashComment, bondAnnualRatesBps } from './FinanceService';
import * as XLSX from 'xlsx';

describe('regresje importu brokera', () => {
  it('nie dopisuje drugiego wyniku sprzedaży, gdy ma rozliczenie brokera', () => {
    const common = { accountId: 'a', instrumentId: 'i', instrument: { ticker: 'META' }, quantity: '2', commissionMinor: 0n, taxMinor: 0n, currency: 'PLN' };
    const trades = [
      { ...common, id: 'buy', side: 'BUY', priceMinor: 100n, executedAt: new Date('2026-01-01T12:00:00Z') },
      { ...common, id: 'sell', side: 'SELL', priceMinor: 150n, executedAt: new Date('2026-01-02T12:00:00Z') }
    ];
    expect(buildClosedInvestmentsFromTrades(trades)).toHaveLength(1);
    expect(buildClosedInvestmentsFromTrades(trades, new Set(['a|i|2026-01-02T12:00:00']))).toEqual([]);
  });

  it('nie liczy ponownie gotówki zakupu, ale uwzględnia niezależną ręczną transakcję', () => {
    const common = { accountId: 'a', instrumentId: 'i', side: 'BUY', quantity: '1', priceMinor: 1000n, commissionMinor: 0n, taxMinor: 0n, executedAt: new Date('2026-01-02') };
    const result = buildPortfolioAccountSeriesFromLedger({
      accounts: [{ id: 'a', name: 'PLN', currency: 'PLN' }], summaries: [], closedInvestments: [],
      trades: [{ ...common, id: 't', externalId: 'XTB:CASH:c' }, { ...common, id: 'manual', externalId: 'MANUAL:TRADE:manual' }],
      cashRows: [
        { accountId: 'a', externalId: 'deposit', type: 'DEPOSIT', amountMinor: 3000n, time: new Date('2026-01-01') },
        { accountId: 'a', externalId: 'c', type: 'STOCK_PURCHASE', amountMinor: -1000n, time: new Date('2026-01-02') }
      ]
    });
    expect(result.monthly.find(row => row.period === '2026-01')).toMatchObject({ netDepositsMinor: '3000', accountValueMinor: '3000' });
  });
  it.each(['CSV', 'XLSX'] as const)('czyta nagłówki %s i pozwala ręcznie podać brakujące wartości', async (format) => {
    const rows = [['Termin', 'Jednostki', 'Cena jednostki'], ['2026-09-01', '2', '123,45']];
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet(rows), 'Operacje');
    const service = new FinanceService({} as any);
    const preview = await service.previewBrokerTradeImport({
      accountId: 'test', format, fileName: `operacje.${format.toLowerCase()}`,
      text: rows.map(row => row.join(';')).join('\n'),
      base64: XLSX.write(workbook, { type: 'base64', bookType: 'xlsx' }),
      mapping: { executedAt: 'Termin', quantity: 'Jednostki', price: 'Cena jednostki', side: '', ticker: '', defaults: { side: 'BUY', ticker: 'TEST' } }
    });
    expect(preview.columns).toEqual(rows[0]);
    expect(preview.status).toBe('READY');
    expect(preview.rows[0]).toMatchObject({ ticker: 'TEST', side: 'BUY', quantity: '2', priceMinor: '12345', errors: [] });
  });
  it('stosuje 3,9% dla trzeciego okresu EDO0234, bez zmiany EDO0334 i TOS', () => {
    expect(bondAnnualRatesBps('EDO0234', 'EDO', 680)[2]).toBe(390);
    expect(bondAnnualRatesBps('EDO0334', 'EDO', 680)[2]).toBe(370);
    expect(bondAnnualRatesBps('TOS0427', 'TOS', 640)).toEqual([640, 640, 640]);
  });
  it('używa ceny rozliczenia w walucie konta, nie surowej ceny USD z komentarza', () => {
    expect(parseTradeFromXtbCashComment('OPEN BUY 0.5 @ 200.00', -37500n)).toEqual({ quantity: '0.5', priceMinor: 75000n });
    expect(parseTradeFromXtbCashComment('@ 200.00', -37500n)).toBeNull();
  });

  it('zachowuje ujemny znak przelewu do IKE i nie zalicza zakupów do wpłat', () => {
    expect(isExternalCashFlow({ type: 'IKE_DEPOSIT' })).toBe(true);
    expect(isExternalCashFlow({ type: 'OTHER', rawType: 'Subaccount transfer' })).toBe(true);
    expect(isExternalCashFlow({ type: 'STOCK_PURCHASE' })).toBe(false);
    const result = buildPortfolioAccountSeriesFromLedger({
      accounts: [{ id: 'a', name: 'PLN', currency: 'PLN' }],
      summaries: [], trades: [], closedInvestments: [],
      cashRows: [
        { accountId: 'a', type: 'DEPOSIT', amountMinor: 100000n, time: new Date('2026-01-01') },
        { accountId: 'a', type: 'IKE_DEPOSIT', amountMinor: -40000n, time: new Date('2026-01-02') },
        { accountId: 'a', type: 'DIVIDEND', amountMinor: 500n, time: new Date('2026-01-03') }
      ]
    });
    expect(result.monthly.find(row => row.period === '2026-01')).toMatchObject({ netDepositsMinor: '60000', accountValueMinor: '60500' });
  });
});
