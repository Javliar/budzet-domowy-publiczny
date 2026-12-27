import { describe, expect, it } from 'vitest';
import { projectLiquidity } from './liquidityEngine';
import type { FundingPlanInput, FundingSource } from '@shared/taxPlanning';
const id = 'cb2e348c-a806-4182-845d-28389f8e2629';
const sources: FundingSource[] = [{ id: 'cash:a', accountId: 'a', label: 'Gotówka', kind: 'CASH', valueMinor: '100000', priceDate: null, source: 'Test', warnings: [] }, { id: 'position:p', accountId: 'a', label: 'Akcje', kind: 'POSITION', valueMinor: '1000000', priceDate: null, source: 'Test', warnings: [] }];
const plan: FundingPlanInput = { name: 'Plan', taxYear: 2026, from: '2027-01-01', to: '2027-12-31', initialCashSourceIds: ['cash:a'], reserveMinor: '50000', monthlySurplusMinor: '0', surplusDay: 1, events: [] };
const sale = { id, label: 'Sprzedaż', kind: 'SOURCE' as const, sourceId: 'position:p', date: '2027-02-01', amountMinor: '500000', feesMinor: '1000', withheldTaxMinor: '0', taxLaterMinor: '50000', taxDueOn: '2028-04-30', assumptionsConfirmed: true };
describe('ręczny plan — brak podwójnego liczenia i pułapek płynności', () => {
  it('nie dodaje wyniku podatkowego ani wartości portfela do wolnej gotówki', () => {
    const r = projectLiquidity(plan, sources); expect(r.initialCashMinor).toBe('100000'); expect(r.endingAvailableMinor).toBe('50000');
  });
  it('rezerwuje podatek płatny po końcu planu, choć pieniądze są jeszcze na koncie', () => {
    const r = projectLiquidity({ ...plan, events: [sale] }, sources);
    expect(r.endingCashMinor).toBe('599000'); expect(r.taxOutstandingMinor).toBe('50000'); expect(r.endingAvailableMinor).toBe('499000');
  });
  it('zapłata zarezerwowanego podatku nie odejmuje go drugi raz od dostępnej kwoty', () => {
    const r = projectLiquidity({ ...plan, to: '2028-12-31', events: [sale] }, sources);
    expect(r.endingCashMinor).toBe('549000'); expect(r.taxOutstandingMinor).toBe('0'); expect(r.endingAvailableMinor).toBe('499000');
  });
  it('wykrywa przejściowy deficyt mimo dodatniego salda końcowego', () => {
    const expense = { ...sale, id: 'a21aa51e-39ed-4732-b2dc-37f5f5c18c98', label: 'Budowa', kind: 'EXPENSE' as const, sourceId: null, date: '2027-01-10', amountMinor: '150000', feesMinor: '0', taxLaterMinor: '0', taxDueOn: null };
    const r = projectLiquidity({ ...plan, events: [expense, sale] }, sources);
    expect(BigInt(r.endingCashMinor) > 0n).toBe(true); expect(BigInt(r.minAvailableMinor) < 0n).toBe(true); expect(r.deficitDays).toBeGreaterThan(0);
  });
  it('nie pozwala wykorzystać źródła ponad jego wartość w kilku operacjach', () => {
    expect(() => projectLiquidity({ ...plan, events: [{ ...sale, amountMinor: '600000' }, { ...sale, id: 'a21aa51e-39ed-4732-b2dc-37f5f5c18c98', amountMinor: '600000' }] }, sources)).toThrow('przekraczają');
  });
  it('odrzuca podwójny wybór gotówki, niepełne wyceny i brak potwierdzenia założeń', () => {
    expect(() => projectLiquidity({ ...plan, initialCashSourceIds: ['cash:a', 'cash:a'] }, sources)).toThrow();
    expect(() => projectLiquidity(plan, sources.map(s => ({ ...s, valueMinor: null })))).toThrow();
    expect(() => projectLiquidity({ ...plan, events: [{ ...sale, assumptionsConfirmed: false }] }, sources)).toThrow('Potwierdź');
  });
  it('nie tworzy gotówki z miesięcy przed rozpoczęciem planu', () => {
    const r = projectLiquidity({ ...plan, from: '2027-11-15', monthlySurplusMinor: '10000', surplusDay: 1 }, sources);
    expect(r.endingCashMinor).toBe('110000');
  });
  it('nie mutuje danych rzeczywistych źródeł ani wejścia', () => {
    const before = JSON.stringify({ plan, sources }); projectLiquidity(plan, sources); expect(JSON.stringify({ plan, sources })).toBe(before);
  });
  it('odrzuca daty spoza obsługiwanego zakresu przed iterowaniem po miesiącach', () => {
    expect(() => projectLiquidity({ ...plan, from: '9999-01-01', to: '9999-12-31' }, sources)).toThrow();
    expect(() => projectLiquidity({ ...plan, from: '2027-01-01', to: '2050-01-01' }, sources)).toThrow();
  });
});
