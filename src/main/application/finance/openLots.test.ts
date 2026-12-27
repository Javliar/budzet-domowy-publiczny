import { describe, expect, it } from 'vitest';
import { calculateRemainingOpenLots } from './FinanceService';

const buy = (id: string, quantity: string, day: number, priceMinor = 100n) => ({ id, side: 'BUY', quantity, executedAt: new Date(`2026-01-${String(day).padStart(2, '0')}T12:00:00Z`), priceMinor, commissionMinor: 10n, taxMinor: 0n });
describe('tylko otwarte partie zakupowe', () => {
  it('usuwa sprzedane partie i zmniejsza ilość częściowo sprzedanej partii', () => {
    const trades = [buy('a', '10', 1), buy('b', '10', 2), { ...buy('sale', '15', 3), side: 'SELL' }];
    const result = calculateRemainingOpenLots(trades, []);
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({ id: 'b', quantity: '5', commissionMinor: 5n });
  });
  it('korzysta z konkretnej daty otwarcia z raportu XTB zamiast usuwać inny zakup', () => {
    const a = buy('a', '10', 1);
    const b = buy('b', '10', 2, 200n);
    const result = calculateRemainingOpenLots([a, b], [{ volume: '10', openTime: b.executedAt, closeTime: buy('c', '1', 3).executedAt, openPriceMinor: 200n }]);
    expect(result.map(row => row.id)).toEqual(['a']);
  });
  it('nie odejmuje tej samej sprzedaży drugi raz, jeśli jest w obu częściach importu XTB', () => {
    const a = buy('a', '10', 1);
    const sell = { ...buy('sell', '4', 2), side: 'SELL' };
    const result = calculateRemainingOpenLots([a, sell], [{ volume: '4', openTime: a.executedAt, closeTime: sell.executedAt, openPriceMinor: 100n }]);
    expect(result[0]?.quantity).toBe('6');
  });
  it('uwzględnia sprzedaż poza raportem zamkniętych pozycji i ułamkowe akcje', () => {
    const a = buy('a', '2.5', 1);
    const sell = { ...buy('sell', '1.5', 2), side: 'SELL' };
    const result = calculateRemainingOpenLots([a, sell], [{ volume: '1', openTime: a.executedAt, closeTime: sell.executedAt, openPriceMinor: 100n }]);
    expect(result[0]?.quantity).toBe('1');
  });
  it('nie pokazuje zakupów, których ilość została w całości zamknięta', () => {
    const a = buy('a', '10', 1);
    expect(calculateRemainingOpenLots([a], [{ volume: '10', openTime: a.executedAt, closeTime: buy('sell', '10', 2).executedAt }])).toEqual([]);
  });
});
