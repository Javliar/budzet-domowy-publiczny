import { describe, expect, it } from 'vitest';
import { xtbTime } from '@domowy-portfel/core/src/xtbReport';
import { assignXtbCommissions, calculatePositionSnapshotFromXtbClosedLots, inferInstrumentType } from './FinanceService';

const t = (iso: string) => new Date(iso);

describe('import XTB — prowizje, czasy i typy', () => {
  it('zlecenie w dwóch częściach: każda część dostaje jedną prowizję, nie sumę obu', () => {
    const trades = [{ ticker: 'AAPL.US', time: t('2026-03-10T10:00:01Z'), externalId: 'a' }, { ticker: 'AAPL.US', time: t('2026-03-10T10:00:01Z'), externalId: 'b' }];
    const commissions = [{ ticker: 'AAPL.US', time: t('2026-03-10T10:00:01Z'), amountMinor: 500n }, { ticker: 'AAPL.US', time: t('2026-03-10T10:00:01Z'), amountMinor: 300n }];
    const result = assignXtbCommissions(trades, commissions);
    expect(result.get('a')).toBe(500n);
    expect(result.get('b')).toBe(300n);
  });

  it('prowizja innego tickera albo spoza minuty nie trafia do transakcji', () => {
    const trades = [{ ticker: 'AAPL.US', time: t('2026-03-10T10:00:00Z'), externalId: 'a' }];
    const result = assignXtbCommissions(trades, [{ ticker: 'MSFT.US', time: t('2026-03-10T10:00:00Z'), amountMinor: 100n }, { ticker: 'AAPL.US', time: t('2026-03-10T10:02:00Z'), amountMinor: 200n }]);
    expect(result.get('a')).toBeUndefined();
  });

  it('czas z raportu XTB to UTC, niezależnie od strefy komputera', () => {
    expect(xtbTime('2026-12-04 09:00:07')).toBe('2026-12-04T09:00:07.000Z');
    expect(new Date(xtbTime('2026-12-31 23:30:00')).toLocaleDateString('sv-SE', { timeZone: 'Europe/Warsaw' })).toBe('2027-01-01');
  });

  it('kryptowaluta tylko dla samego symbolu BTC/ETH', () => {
    expect(inferInstrumentType('BTC')).toBe('CRYPTO');
    expect(inferInstrumentType('ETHUSD')).toBe('CRYPTO');
    expect(inferInstrumentType('METH.US')).toBe('STOCK');
    expect(inferInstrumentType('BTCS.US')).toBe('STOCK');
  });
});

describe('zrealizowany zysk pozycji z raportem zamkniętych pozycji', () => {
  it('sprzedaż spoza raportu dodaje tylko swój wynik do P/L z XTB', () => {
    const trade = (side: string, quantity: string, priceMinor: bigint, day: number) => ({ side, quantity, priceMinor, commissionMinor: 0n, taxMinor: 0n, executedAt: t(`2026-01-0${day}T12:00:00Z`) });
    // Kupno 10 po 100 zł, sprzedaż 4 po 150 zł (w raporcie XTB, P/L 190 zł po kosztach brokera), sprzedaż 2 po 200 zł (poza raportem).
    const trades = [trade('BUY', '10', 10_000n, 1), trade('SELL', '4', 15_000n, 2), trade('SELL', '2', 20_000n, 3)];
    const closed = [{ volume: '4', purchaseValueMinor: 40_000n, saleValueMinor: 60_000n, profitLossMinor: 19_000n, closeTime: t('2026-01-02T12:00:00Z') }];
    const s = calculatePositionSnapshotFromXtbClosedLots(trades as never, closed as never);
    // 190 zł z XTB + (2 × 200 zł − 2 × 100 zł) = 390 zł. Wcześniej wynik XTB był zastępowany wynikiem ze średniej ceny (400 zł).
    expect(s.quantityScaled).toBe(4_000_000n);
    expect(s.realizedPnlMinor).toBe(39_000n);
  });
});
