/**
 * Obsluga walut ISO 4217 wraz z liczba miejsc dziesietnych (minor units).
 * Domyslnie 2 miejsca; wyjatki (np. JPY) w mapie.
 */
const MINOR_UNIT_EXPONENT: Readonly<Record<string, number>> = {
  PLN: 2,
  EUR: 2,
  USD: 2,
  GBP: 2,
  CHF: 2,
  CZK: 2,
  JPY: 0,
  HUF: 2
};

const DEFAULT_EXPONENT = 2;

export type CurrencyCode = string; // ISO 4217 (3 litery)

export function minorUnitExponent(currency: CurrencyCode): number {
  return MINOR_UNIT_EXPONENT[currency.toUpperCase()] ?? DEFAULT_EXPONENT;
}

export function minorUnitFactor(currency: CurrencyCode): bigint {
  return 10n ** BigInt(minorUnitExponent(currency));
}

export function isValidCurrencyCode(code: string): boolean {
  return /^[A-Z]{3}$/.test(code);
}
