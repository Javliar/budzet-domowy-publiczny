export function quoteCurrencyUnit(raw: unknown): { currency: string; divisor: number } {
  if (raw === 'GBp' || raw === 'GBX') return { currency: 'GBP', divisor: 100 };
  if (raw === 'ZAc') return { currency: 'ZAR', divisor: 100 };
  if (typeof raw !== 'string' || !/^[A-Z]{3}$/.test(raw)) throw new Error('Dostawca nie potwierdził waluty ceny. Nie zapisano notowania.');
  return { currency: raw, divisor: 1 };
}
