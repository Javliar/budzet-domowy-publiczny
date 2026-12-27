import { describe, it, expect } from 'vitest';
import { Money } from './Money';

describe('Money', () => {
  it('tworzy kwote z jednostek minor i major', () => {
    expect(Money.ofMinor(12345n, 'PLN').amountMinor).toBe(12345n);
    expect(Money.ofMajor('123.45', 'PLN').amountMinor).toBe(12345n);
    expect(Money.ofMajor('123,45', 'PLN').amountMinor).toBe(12345n); // przecinek
    expect(Money.ofMajor(100, 'PLN').amountMinor).toBe(10000n);
  });

  it('obsluguje waluty bez czesci ulamkowej (JPY)', () => {
    expect(Money.ofMajor('1000', 'JPY').amountMinor).toBe(1000n);
    expect(Money.ofMajor('1000', 'JPY').toMajorString()).toBe('1000');
  });

  it('dodaje i odejmuje w tej samej walucie', () => {
    const a = Money.ofMajor('10.00', 'PLN');
    const b = Money.ofMajor('2.50', 'PLN');
    expect(a.add(b).toMajorString()).toBe('12.50');
    expect(a.subtract(b).toMajorString()).toBe('7.50');
  });

  it('rzuca przy niezgodnych walutach', () => {
    expect(() => Money.ofMinor(1n, 'PLN').add(Money.ofMinor(1n, 'EUR'))).toThrow();
  });

  it('mnozy przez skalar z poprawnym zaokragleniem', () => {
    // 10,00 zl * 3 = 30,00
    expect(Money.ofMajor('10.00', 'PLN').multiply(3).toMajorString()).toBe('30.00');
    // 0,10 zl * 1,005 = 0,1005 -> 0,10 (zaokraglenie)
    expect(Money.ofMinor(10n, 'PLN').multiply(1.005).amountMinor).toBe(10n);
    // wartosci ujemne
    expect(Money.ofMajor('-10.00', 'PLN').multiply(2).toMajorString()).toBe('-20.00');
  });

  it('zaokragla przy konwersji major->minor (half up)', () => {
    expect(Money.ofMajor('1.005', 'PLN').amountMinor).toBe(101n);
    expect(Money.ofMajor('1.004', 'PLN').amountMinor).toBe(100n);
  });

  it('allocate nie gubi groszy', () => {
    const total = Money.ofMinor(10n, 'PLN'); // 0,10 zl
    const parts = total.allocate([1, 1, 1]); // 3 rowne czesci z 10 groszy
    const sum = parts.reduce((acc, m) => acc.add(m), Money.zero('PLN'));
    expect(sum.amountMinor).toBe(10n);
    expect(parts.map((p) => p.amountMinor)).toEqual([4n, 3n, 3n]);
  });

  it('serializuje do JSON jako string (bezpieczne dla IPC)', () => {
    expect(Money.ofMinor(999n, 'PLN').toJSON()).toEqual({ amountMinor: '999', currency: 'PLN' });
  });

  it('formatuje lokalnie', () => {
    const formatted = Money.ofMajor('1234.56', 'PLN').format('pl-PL');
    expect(formatted).toContain('1');
    expect(formatted).toContain('234');
    expect(formatted).toContain('56');
  });

  it('porownuje kwoty', () => {
    expect(Money.ofMinor(5n, 'PLN').compareTo(Money.ofMinor(10n, 'PLN'))).toBe(-1);
    expect(Money.ofMinor(10n, 'PLN').equals(Money.ofMinor(10n, 'PLN'))).toBe(true);
  });
});
