import type { MoneyDto } from '@shared/contracts';

const MINOR_EXP: Record<string, number> = {
  PLN: 2, EUR: 2, USD: 2, GBP: 2, CHF: 2, CZK: 2, HUF: 2, JPY: 0
};

function exp(currency: string): number {
  return MINOR_EXP[currency.toUpperCase()] ?? 2;
}

/** Konwersja kwoty major (np. "128,40") na string jednostek minor (np. "12840"). */
export function majorToMinor(input: string, currency: string): string {
  const e = exp(currency);
  const s = input
    .trim()
    .replace(/\s+/g, '')
    .replace(/zł$/i, '')
    .replace(/pln$/i, '')
    .replace(',', '.');
  if (!/^-?\d+(\.\d+)?$/.test(s)) throw new Error('Nieprawidłowa kwota');
  const negative = s.startsWith('-');
  const abs = negative ? s.slice(1) : s;
  const [int, fracRaw = ''] = abs.split('.');
  const frac = (fracRaw + '0'.repeat(e)).slice(0, e);
  const minor = BigInt((int || '0') + frac);
  return (negative ? -minor : minor).toString();
}

export function formatMoneyMinor(amountMinor: string, currency: string, locale = 'pl-PL'): string {
  const e = exp(currency);
  const minor = BigInt(amountMinor);
  const negative = minor < 0n;
  const digits = (negative ? -minor : minor).toString().padStart(e + 1, '0');
  const major = e === 0 ? digits : `${digits.slice(0, -e)}.${digits.slice(-e)}`;
  const value = Number(major) * (negative ? -1 : 1);
  return new Intl.NumberFormat(locale, { style: 'currency', currency, minimumFractionDigits: e }).format(value);
}

export function formatMoney(dto: MoneyDto, locale = 'pl-PL'): string {
  return formatMoneyMinor(dto.amountMinor, dto.currency, locale);
}

export function formatDateISO(iso: string, locale = 'pl-PL'): string {
  return new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(new Date(iso));
}

export function formatDateShort(iso: string, locale = 'pl-PL'): string {
  return new Intl.DateTimeFormat(locale, { day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date(iso));
}
