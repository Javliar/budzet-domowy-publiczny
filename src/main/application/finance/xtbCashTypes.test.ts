import { describe, expect, it } from 'vitest';
import { isXtbCommission, xtbCashKind, xtbInstrument } from '@domowy-portfel/core/src/xtbReport';
import { isStaleXtbProviderSymbol } from './FinanceService';

describe('typy operacji gotówkowych XTB', () => {
  it('rozpoznaje pisownię raportów XTB (EN i PL)', () => {
    expect(xtbCashKind('Stock purchase')).toBe('STOCK_PURCHASE');
    expect(xtbCashKind('Stock sale')).toBe('STOCK_SELL');
    expect(xtbCashKind('Stock sell')).toBe('STOCK_SELL');
    expect(xtbCashKind('DIVIDENT')).toBe('DIVIDEND');
    expect(xtbCashKind('Dywidenda')).toBe('DIVIDEND');
    expect(xtbCashKind('Withholding Tax')).toBe('WITHHOLDING_TAX');
    expect(xtbCashKind('Podatek u źródła')).toBe('WITHHOLDING_TAX');
    expect(xtbCashKind('Free-funds Interest')).toBe('FREE_FUNDS_INTEREST');
    expect(xtbCashKind('Free-funds Interest Tax')).toBe('FREE_FUNDS_INTEREST_TAX');
    expect(xtbCashKind('Odsetki od wolnych środków')).toBe('FREE_FUNDS_INTEREST');
    expect(xtbCashKind('Podatek od odsetek')).toBe('FREE_FUNDS_INTEREST_TAX');
    expect(xtbCashKind('Sprzedaż akcji/ETF')).toBe('STOCK_SELL');
    expect(xtbCashKind('Zakup akcji/ETF')).toBe('STOCK_PURCHASE');
    expect(xtbCashKind('Wpłata')).toBe('DEPOSIT');
    expect(xtbCashKind('IKE Deposit')).toBe('IKE_DEPOSIT');
    expect(xtbCashKind('Subaccount transfer')).toBe('OTHER');
  });
  it('prowizja nie jest kupnem ani sprzedażą i jest rozpoznawana osobno', () => {
    expect(xtbCashKind('Commission')).toBe('OTHER');
    expect(xtbCashKind('Prowizja')).toBe('OTHER');
    expect(isXtbCommission('Commission')).toBe(true);
    expect(isXtbCommission('Stock sale')).toBe(false);
  });
  it('zwrot z IKE/IKZE to wypłata, choć broker nie pisze „withdrawal”', () => {
    expect(xtbCashKind('IKE return partial')).toBe('WITHDRAWAL');
    expect(xtbCashKind('IKZE return')).toBe('WITHDRAWAL');
    expect(xtbCashKind('Zwrot IKE częściowy')).toBe('WITHDRAWAL');
    expect(xtbCashKind('Wypłata z IKZE')).toBe('WITHDRAWAL');
    expect(xtbCashKind('IKE return commission')).toBe('OTHER');
    expect(xtbCashKind('Zwrot prowizji')).toBe('OTHER');
    expect(xtbCashKind('Return')).toBe('OTHER');
  });
});

describe('końcówki giełd w tickerach XTB', () => {
  it('mapuje na symbole Yahoo', () => {
    const cases: Record<string, string> = {
      'PKN.PL': 'PKN.WA', 'AAPL.US': 'AAPL', 'SAP.DE': 'SAP.DE', 'NOVOB.DK': 'NOVOB.CO', 'NESN.CH': 'NESN.SW',
      'VOLVB.SE': 'VOLVB.ST', 'EQNR.NO': 'EQNR.OL', 'NOKIA.FI': 'NOKIA.HE', 'ABI.BE': 'ABI.BR', 'EDP.PT': 'EDP.LS',
      'OMV.AT': 'OMV.VI', 'CEZ.CZ': 'CEZ.PR'
    };
    for (const [xtb, yahoo] of Object.entries(cases)) expect(xtbInstrument(xtb).providerSymbol, xtb).toBe(yahoo);
    expect(xtbInstrument('NOVOB.DK')).toMatchObject({ ticker: 'NOVOB', exchange: 'Nasdaq Copenhagen' });
    expect(xtbInstrument('ABC.XX')).toMatchObject({ ticker: 'ABC', exchange: 'XX', providerSymbol: 'ABC.XX' });
  });

  it('naprawia tylko symbole zapisane starą mapą', () => {
    expect(isStaleXtbProviderSymbol({ providerSymbol: 'NOVOB.DK', exchange: 'DK' }, 'NOVOB.DK')).toBe(true);
    expect(isStaleXtbProviderSymbol({ providerSymbol: 'CEZ.CZ', exchange: null }, 'CEZ.CZ')).toBe(true);
    expect(isStaleXtbProviderSymbol({ providerSymbol: 'NOVO-B.CO', exchange: 'DK' }, 'NOVOB.DK')).toBe(false); // poprawka użytkownika
    expect(isStaleXtbProviderSymbol({ providerSymbol: 'NOVOB.DK', exchange: 'Kopenhaga' }, 'NOVOB.DK')).toBe(false); // giełda poprawiona ręcznie
    expect(isStaleXtbProviderSymbol({ providerSymbol: 'AAPL.US', exchange: 'USA' }, 'AAPL.US')).toBe(false); // format Stooq
    expect(isStaleXtbProviderSymbol({ providerSymbol: 'ABC.XX', exchange: 'XX' }, 'ABC.XX')).toBe(false);
  });
});
