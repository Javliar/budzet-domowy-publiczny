import type { BondTypeDto } from '@shared/contracts';

const KNOWN_BOND_TYPES: BondTypeDto[] = ['OTS', 'ROR', 'DOR', 'TOS', 'COI', 'EDO'];

export function defaultBondMaturityDate(type: BondTypeDto, purchaseDateIso: string): string {
  const purchase = new Date(`${purchaseDateIso}T12:00:00`);
  if (type === 'OTS') return addMonths(purchase, 3).toISOString().slice(0, 10);
  const years = type === 'EDO' ? 10 : type === 'COI' ? 4 : type === 'TOS' ? 3 : type === 'DOR' ? 2 : 1;
  return addYears(purchase, years).toISOString().slice(0, 10);
}

export function validateBpsInput(value: string, optional = false): string {
  if (optional && value.trim() === '') return '';
  if (value.includes(',') || value.includes('.')) return 'Wpisz liczbę całkowitą bez przecinka';
  if (!/^\d+$/.test(value.trim())) return 'Wpisz same cyfry';
  return '';
}

export function validateBondSeriesCode(type: BondTypeDto, seriesCode: string): string {
  const value = seriesCode.trim().toUpperCase();
  const expectedLength = type.length + 4;
  if (!value) return 'Wpisz serię';
  if (value.length !== expectedLength) return `Seria ${type} ma ${expectedLength} znaków`;
  if (!value.startsWith(type)) return `Seria musi zaczynać się od ${type}`;
  if (!new RegExp(`^${type}\\d{4}$`).test(value)) return `Format: ${type}MMRR`;
  return '';
}

export function hasBondMargin(type: BondTypeDto): boolean {
  return type === 'ROR' || type === 'DOR' || type === 'COI' || type === 'EDO';
}

export function knownBondRatePreset(seriesCode: string): { type: BondTypeDto; firstPeriodRateBps: number; marginBps: number } | null {
  const normalized = seriesCode.trim().toUpperCase();
  if (normalized === 'EDO0633') return { type: 'EDO', firstPeriodRateBps: 725, marginBps: 125 };
  if (normalized === 'EDO0234' || normalized === 'EDO0334') return { type: 'EDO', firstPeriodRateBps: 680, marginBps: 150 };
  if (normalized === 'TOS0427' || normalized === 'TOS0527') return { type: 'TOS', firstPeriodRateBps: 640, marginBps: 0 };
  const match = normalized.match(/^([A-Z]{3})(\d{4})$/);
  const type = match?.[1] as BondTypeDto | undefined;
  if (type && KNOWN_BOND_TYPES.includes(type)) {
    if (type === 'TOS') return { type, firstPeriodRateBps: 640, marginBps: 0 };
    if (type === 'EDO') return { type, firstPeriodRateBps: 680, marginBps: 150 };
    if (type === 'COI') return { type, firstPeriodRateBps: 650, marginBps: 125 };
  }
  return null;
}

function addMonths(date: Date, months: number): Date {
  const out = new Date(date);
  out.setDate(1);
  out.setMonth(out.getMonth() + months);
  out.setDate(Math.min(date.getDate(), new Date(out.getFullYear(), out.getMonth() + 1, 0).getDate()));
  return out;
}

function addYears(date: Date, years: number): Date {
  const out = new Date(date);
  out.setFullYear(out.getFullYear() + years);
  return out;
}
