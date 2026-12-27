import { describe, expect, it } from 'vitest';
import { advisorStepFor, defaultTaxYear, isSettlementSeason, taxYearTimeline } from './yearOverviewModel';
import { isYearClosed } from '@shared/taxDeadlines';

describe('przegląd roku podatkowego', () => {
  it('oś terminów za 2026 z przesunięciem na dzień roboczy', () => {
    const points = taxYearTimeline(2026, '2026-12-17');
    expect(points.map((p) => p.date)).toEqual(['2026-12-31', '2027-02-15', '2027-03-01', '2027-04-30']);
    expect(points.every((p) => !p.past)).toBe(true);
    expect(taxYearTimeline(2026, '2027-03-02').map((p) => p.past)).toEqual([true, true, true, false]);
  });
  it('sezon rozliczenia: od stycznia do terminu zeznania', () => {
    expect(isSettlementSeason(2026, '2026-12-31')).toBe(false);
    expect(isSettlementSeason(2026, '2027-01-01')).toBe(true);
    expect(isSettlementSeason(2026, '2027-04-30')).toBe(true);
    expect(isSettlementSeason(2026, '2027-05-04')).toBe(false);
    // 30.04.2028 to niedziela, 1 maja święto — termin przesuwa się na 2 maja.
    expect(isSettlementSeason(2027, '2028-05-02')).toBe(true);
    expect(isSettlementSeason(2027, '2028-05-03')).toBe(false);
  });
  it('koniec lutego w weekend przesuwa się na marzec (2031: 28.02 to piątek, 2032: 29.02 to niedziela)', () => {
    expect(taxYearTimeline(2030, '2030-06-01')[2]!.date).toBe('2031-02-28');
    expect(taxYearTimeline(2031, '2031-06-01')[2]!.date).toBe('2032-03-01');
  });
  it('rok domyślny: do terminu zeznania rok poprzedni, potem bieżący', () => {
    expect(defaultTaxYear('2026-12-17')).toBe(2026);
    expect(defaultTaxYear('2027-01-02')).toBe(2026);
    expect(defaultTaxYear('2027-04-30')).toBe(2026);
    expect(defaultTaxYear('2027-05-01')).toBe(2027);
    expect(defaultTaxYear('2028-05-02')).toBe(2027);
  });
  it('rok zamknięty po 31 grudnia', () => {
    expect(isYearClosed(2026, '2026-12-31')).toBe(false);
    expect(isYearClosed(2026, '2027-01-01')).toBe(true);
  });
  it('brak z listy prowadzi do właściwego kroku doradcy', () => {
    expect(advisorStepFor({ area: 'PIT', step: 1 })).toBe(1);
    expect(advisorStepFor({ area: 'PIT', step: 2 })).toBe(2);
    expect(advisorStepFor({ area: 'PIT', step: 4 })).toBe(3);
    expect(advisorStepFor({ area: 'INVEST', step: null })).toBe(5);
    expect(advisorStepFor({ area: 'FUNDING', step: null })).toBe(6);
  });
});
