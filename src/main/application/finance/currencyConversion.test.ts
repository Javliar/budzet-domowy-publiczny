import { describe, expect, it } from 'vitest';
import { convertMinorToPln } from './currencyConversion';

describe('przeliczenie walut w podsumowaniach', () => {
  it('nie potrzebuje kursu dla PLN i zerowej kwoty', () => {
    expect(convertMinorToPln(12345n, 'pln', new Map())).toBe(12345n);
    expect(convertMinorToPln(0n, 'USD', new Map())).toBe(0n);
  });
  it('nie przedstawia obcej waluty jako PLN przy braku danych', () => {
    expect(() => convertMinorToPln(10000n, 'USD', new Map())).toThrow('Brak prawidłowego kursu USD/PLN');
    for (const rate of [NaN, Infinity, -1, 0]) {
      expect(() => convertMinorToPln(100n, 'USD', new Map([['USD', rate]]))).toThrow();
    }
  });
  it('zaokrągla dodatnie i ujemne kwoty symetrycznie do grosza', () => {
    const rates = new Map([['USD', 3.5]]);
    expect(convertMinorToPln(1n, 'USD', rates)).toBe(4n);
    expect(convertMinorToPln(-1n, 'USD', rates)).toBe(-4n);
    expect(convertMinorToPln(10000n, 'USD', rates)).toBe(35000n);
  });
  it('nie traci groszy dla kwot większych niż dokładność Number', () => {
    expect(convertMinorToPln(9007199254740993n, 'USD', new Map([['USD', 4]]))).toBe(36028797018963972n);
  });
});
