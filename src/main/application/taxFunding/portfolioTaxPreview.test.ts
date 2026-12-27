import { describe, expect, it } from 'vitest';
import { displayTaxQuantity, simulateTaxSales, type TaxSaleOption } from './portfolioTaxPreview';
const option: TaxSaleOption = { id: 'a:i', label: 'Akcja', quantityUnits: '1000000000', valueMinor: '200000', reason: null, lots: [{ quantity: '400000000', cost: '40000' }, { quantity: '600000000', cost: '90000' }] };
const selection = (quantity = '5', feesMinor = '1000') => [{ id: option.id, quantity, feesMinor }];
describe('Symulacja sprzedaży w panelu PIT-38', () => {
  it('liczy część sprzedaży FIFO, nie średnią cenę ani wpłaty', () => {
    const r = simulateTaxSales([option], selection(), '100000', '0', '19000');
    expect(r.rows[0]).toMatchObject({ revenueMinor: '100000', costMinor: '56000', gainMinor: '44000' });
    expect(r.taxAfterMinor).toBe('27400'); expect(r.taxChangeMinor).toBe('8400');
  });
  it('strata obniża podatek, ale nie tworzy ujemnego zobowiązania', () => {
    const r = simulateTaxSales([{ ...option, valueMinor: '10000' }], selection('10', '0'), '100000', '0', '19000');
    expect(r.taxAfterMinor).toBe('0'); expect(r.taxChangeMinor).toBe('-19000');
  });
  it('po zysku stosuje także niewykorzystaną dotąd część żądanego odliczenia', () => {
    expect(simulateTaxSales([option], selection(), '100000', '120000', '0').taxAfterMinor).toBe('4600');
  });
  it('blokuje niepełny PIT, brak ceny, zbyt dużą ilość i powtórzoną pozycję', () => {
    expect(() => simulateTaxSales([option], selection(), '0', '0', null)).toThrow('ewidencję');
    expect(() => simulateTaxSales([{ ...option, valueMinor: null }], selection(), '0', '0', '0')).toThrow('wyceny');
    for (const q of ['0', '11', '-1', 'NaN']) expect(() => simulateTaxSales([option], selection(q), '0', '0', '0')).toThrow();
    expect(() => simulateTaxSales([option], [...selection(), ...selection()], '0', '0', '0')).toThrow('raz');
  });
  it('blokuje brak partii oraz błędną lub nadmierną prowizję', () => {
    expect(() => simulateTaxSales([{ ...option, lots: [] }], selection(), '0', '0', '0')).toThrow('partii');
    for (const fee of ['-1', 'NaN', '200001']) expect(() => simulateTaxSales([option], selection('10', fee), '0', '0', '0')).toThrow();
  });
  it('zachowuje ułamkowe ilości bez zaokrąglania do pełnych akcji', () => {
    expect(displayTaxQuantity('100000001')).toBe('1.00000001');
    expect(displayTaxQuantity('1000000000')).toBe('10');
    const r = simulateTaxSales([option], selection('0.5', '0'), '0', '0', '0');
    expect(r.rows[0]!.revenueMinor).toBe('10000'); expect(r.rows[0]!.costMinor).toBe('5000');
  });
  it('nie modyfikuje partii i zaznacza przekroczenie progu daniny', () => {
    const before = JSON.stringify(option);
    expect(simulateTaxSales([option], selection(), '100000001', '0', '19000000').solidarityReview).toBe(true);
    expect(JSON.stringify(option)).toBe(before);
  });
});
