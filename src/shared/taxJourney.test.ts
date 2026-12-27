import { describe, it, expect } from 'vitest';
import { journeySteps, checkJourney, journeyUpdate, emptyJourney, journeyState, goalsForForms, recentTaxYears } from './taxJourney';
const id = '098c8f0c-39a9-423a-926d-f7cb539be606';
const row = { id: 'a', personId: id, sourceType: 'EMPLOYMENT', receivedOn: '2026-01-15', revenueMinor: '1000025', costsMinor: '25000', socialMinor: '0', advancesMinor: '0', evidence: 'DOCUMENT', note: 'Zestawienie' };
const control = { personId: id, sourceType: 'EMPLOYMENT' as const, document: 'PIT-11 — suma pracodawców', revenueMinor: '1000025', costsMinor: '25000', socialMinor: '0', advancesMinor: '0', expectedMonths: [] };
describe('Wywiad i kontrola przygotowania podatków', () => {
  it('ogranicza listę lat do sześciu ostatnich, bez przyszłości', () => { expect(recentTaxYears(2026)).toEqual([2026, 2025, 2024, 2023, 2022, 2021]); });
  it('PIT-38 nie wymaga wpisywania wynagrodzeń ani skali', () => { expect(journeySteps(goalsForForms(['PIT38']))).toEqual(['HOUSEHOLD', 'ACCOUNTS', 'ADVANCED']); });
  it('PIT-36 i PIT-37 prowadzą do skali, a PIT-38 dodaje osobną część inwestycji', () => { expect(journeySteps(goalsForForms(['PIT36', 'PIT37', 'PIT38']))).toEqual(['HOUSEHOLD', 'ACCOUNTS', 'INCOMES', 'TAX', 'ADVANCED']); });
  it('wybór formularzy nie gubi dodatkowego planu finansowania, ale bez skali wyłącza wspólny PIT', () => { expect(goalsForForms(['PIT38'], ['JOINT', 'FUNDING'])).toEqual(['INVEST', 'FUNDING']); });
  it('starszy zapis postępu dostaje pusty wybór formularzy bez kasowania dokumentów', () => { const { forms, ...legacy } = emptyJourney(); expect(journeyState.parse(legacy).forms).toEqual([]); });
  it('nie przyjmuje duplikatów ani pustego wyboru formularzy', () => { expect(journeyUpdate.safeParse({ year: 2026, forms: ['PIT38', 'PIT38'] }).success).toBe(false); expect(journeyUpdate.safeParse({ year: 2026, forms: [] }).success).toBe(false); });
  it('dopasowuje kroki do celu bez utraty narzędzi', () => {
    expect(journeySteps(['PIT'])).toEqual(['HOUSEHOLD', 'INCOMES', 'TAX']);
    expect(journeySteps(['INVEST'])).toEqual(['HOUSEHOLD', 'ACCOUNTS', 'ADVANCED']);
    expect(journeySteps(['FUNDING'])).toHaveLength(6);
    expect(journeySteps(['PIT', 'JOINT'])).toEqual(journeySteps(['PIT']));
  });
  it('nie pozwala zapisać pustych albo powtórzonych celów', () => {
    expect(journeyUpdate.safeParse({ year: 2026, goals: [] }).success).toBe(false);
    expect(journeyUpdate.safeParse({ year: 2026, goals: ['PIT', 'PIT'] }).success).toBe(false);
    expect(journeyState.parse(emptyJourney()).visited).toEqual([]);
  });
  it('wykrywa możliwe duplikaty bez ich usuwania', () => {
    expect(checkJourney([row, { ...row, id: 'b' }], [], [], 2026).filter(c => c.code === 'POSSIBLE_DUPLICATE')).toHaveLength(1);
    expect(checkJourney([row, { ...row, id: 'b', personId: 'other' }], [], [], 2026)).toHaveLength(0);
  });
  it('nie liczy dokumentu kontrolnego jako kolejnej wypłaty', () => {
    expect(checkJourney([row], [control], [], 2026)).toHaveLength(0);
    expect(row.revenueMinor).toBe('1000025');
  });
  it('porównuje wszystkie cztery kwoty dokładnie, także ponad zakresem bezpiecznego number', () => {
    const checks = checkJourney([{ ...row, revenueMinor: '9007199254740993' }], [{ ...control, revenueMinor: '9007199254740992', costsMinor: '0', socialMinor: '1', advancesMinor: '2' }], [], 2026);
    expect(checks.filter(c => c.code === 'ANNUAL_MISMATCH')).toHaveLength(4);
    expect(checks[0]!.message).toContain('90071992547409,93 zł');
  });
  it('sprawdza tylko zadeklarowane okresy i źródła', () => {
    expect(checkJourney([row], [{ ...control, expectedMonths: [1, 2] }], [], 2026).some(c => c.code === 'MISSING_PERIOD')).toBe(true);
    expect(checkJourney([row], [{ ...control, expectedMonths: [1] }], [], 2026)).toHaveLength(0);
  });
  it('wskazuje sprzeczność braku dochodu i oznacza prognozę oddzielnie', () => {
    const checks = checkJourney([{ ...row, evidence: 'ESTIMATE' }], [], [{ personId: id, incomeComplete: true, noIncome: true }], 2026);
    expect(checks.map(c => c.code)).toEqual(expect.arrayContaining(['FORECAST', 'NO_INCOME_CONFLICT']));
  });
  it('nie przyjmuje powtórzonych miesięcy ani ujemnych sum kontrolnych', () => {
    expect(journeyUpdate.safeParse({ year: 2026, reconciliation: { ...control, expectedMonths: [1, 1] } }).success).toBe(false);
    expect(journeyUpdate.safeParse({ year: 2026, reconciliation: { ...control, revenueMinor: '-1' } }).success).toBe(false);
  });
});
