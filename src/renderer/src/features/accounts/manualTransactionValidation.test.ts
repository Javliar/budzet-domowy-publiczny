import { describe, expect, it } from 'vitest';
import { manualTransactionErrors } from './manualTransactionValidation';

const ok = { date: '2026-03-15', title: 'Sklep demo', operationType: 'Płatność kartą', amount: '12,50', type: 'EXPENSE', categoryId: 'cat-demo', currency: 'PLN' };

describe('manualTransactionErrors', () => {
  it('poprawny formularz nie ma błędów', () => expect(manualTransactionErrors(ok)).toEqual({}));
  it('pusty formularz zgłasza wszystkie wymagane pola', () => {
    const e = manualTransactionErrors({ date: '', title: ' ', operationType: '', amount: '', type: '', categoryId: '', currency: 'PLN' });
    expect(Object.keys(e).sort()).toEqual(['amount', 'categoryId', 'date', 'operationType', 'title', 'type']);
  });
  it('kwota: zła, zerowa i z jednostką', () => {
    expect(manualTransactionErrors({ ...ok, amount: '12,5,0' }).amount).toMatch(/Nieprawidłowa/);
    expect(manualTransactionErrors({ ...ok, amount: '0,00' }).amount).toMatch(/zerowa/);
    expect(manualTransactionErrors({ ...ok, amount: '-0' }).amount).toMatch(/zerowa/);
    expect(manualTransactionErrors({ ...ok, amount: '1 234,56 zł' })).toEqual({});
    expect(manualTransactionErrors({ ...ok, amount: '0,01' })).toEqual({});
    expect(manualTransactionErrors({ ...ok, amount: '1.500' }).amount).toMatch(/Nieprawidłowa/);
    expect(manualTransactionErrors({ ...ok, amount: '12,505' }).amount).toMatch(/Nieprawidłowa/);
  });
});
