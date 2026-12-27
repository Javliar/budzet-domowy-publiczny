import { describe, expect, it } from 'vitest';
import { previousQuoteDate } from './FinanceService';

// Audyt U-16: poprzednie zamknięcie nie może trafić pod datę weekendu.
describe('previousQuoteDate', () => {
  it('poniedziałek → piątek', () => {
    expect(previousQuoteDate(new Date('2026-12-14T00:00:00Z')).toISOString().slice(0, 10)).toBe('2026-12-11');
  });
  it('środa → wtorek', () => {
    expect(previousQuoteDate(new Date('2026-12-16T00:00:00Z')).toISOString().slice(0, 10)).toBe('2026-12-15');
  });
  const d = (iso: string, market?: string) => previousQuoteDate(new Date(`${iso}T00:00:00Z`), market).toISOString().slice(0, 10);
  it('GPW: wtorek po Poniedziałku Wielkanocnym → Czwartek przed Wielkim Piątkiem', () => {
    // Wielkanoc 2027: 28.03 → Wielki Piątek 26.03, Poniedziałek Wielkanocny 29.03
    expect(d('2027-03-30', 'GPW')).toBe('2027-03-25');
  });
  it('GPW: 2.01 po Nowym Roku i Sylwestrze → 30.12', () => {
    expect(d('2026-01-02', 'GPW')).toBe('2025-12-30');
  });
  it('GPW: piątek po Bożym Ciele → środa', () => {
    // Boże Ciało 2027: 27.05
    expect(d('2027-05-28', 'GPW')).toBe('2027-05-26');
  });
  it('GPW: 27.12 po Wigilii i świętach → 23.12', () => {
    expect(d('2027-12-27', 'GPW')).toBe('2027-12-23');
  });
  it('inny rynek: tylko weekend (polskie święta nie zamykają NYSE)', () => {
    expect(d('2027-03-30', 'USA')).toBe('2027-03-29');
    expect(d('2027-03-30')).toBe('2027-03-29');
  });
});
