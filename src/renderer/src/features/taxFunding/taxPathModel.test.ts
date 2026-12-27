import { describe, expect, it } from 'vitest';
import { calculateIndividualPIT } from '@main/application/taxFunding/pitEngine';
import { annualDefaults } from '@shared/taxPlanning';
import { birthday26, buildTodo, pit11Entries, salaryForecastEmployer, isPit11Entry, pit11Payer, pit11Plan, pitStepStatus, stepForMessage } from './taxPathModel';

const id = '11111111-1111-4111-8111-111111111111';

describe('PIT-11 a ulga dla młodych', () => {
  it('26. urodziny liczone jak w kalkulatorze (29 lutego → 28 lutego)', () => {
    expect(birthday26('2000-02-29')).toBe('2026-02-28');
    expect(birthday26('2000-07-15')).toBe('2026-07-15');
    expect(birthday26(null)).toBeNull();
  });
  it('dzieli PIT-11 tylko, gdy 26. urodziny wypadają w trakcie roku i ulga jest włączona', () => {
    expect(pit11Plan('2000-07-15', 2026)).toEqual({ split: true, beforeDate: '2026-07-15', afterDate: '2026-12-31' });
    expect(pit11Plan('2000-07-15', 2026, 'DISABLED')).toEqual({ split: false, date: '2026-12-31' });
    expect(pit11Plan('1990-07-15', 2026)).toEqual({ split: false, date: '2026-12-31' });
    expect(pit11Plan('2003-07-15', 2026)).toEqual({ split: false, date: '2026-12-31' });
    expect(pit11Plan('2000-12-31', 2026)).toEqual({ split: false, date: '2026-12-31' });
  });
  it('kalkulator zwalnia tylko część „do dnia urodzin” zapisaną z podziału', () => {
    const plan = pit11Plan('2000-07-15', 2026);
    if (!plan.split) throw Error('oczekiwano podziału');
    const person = { id, name: 'Test', birthDate: '2000-07-15', taxResidence: 'PL', role: 'ADULT' };
    const row = (rid: string, date: string, revenue: string) => ({ id: rid, personId: id, sourceType: 'EMPLOYMENT', receivedOn: date, revenueMinor: revenue, costsMinor: '0', socialMinor: '0', advancesMinor: '0', evidence: 'DOCUMENT' });
    const settings = { ...annualDefaults(id, 2026), incomeComplete: true, scopeConfirmed: true, eligibleCostsMinor: '0', deductibleSocialMinor: '0' };
    const result = calculateIndividualPIT(person, [row('a', plan.beforeDate, '3000000'), row('b', plan.afterDate, '2000000')], settings, 2026);
    expect(result.exemptionMinor).toBe('3000000');
    expect(result.lines.map((l) => l.youthExemptMinor)).toEqual(['3000000', '0']);
  });
  it('w trwającym roku wpis z dokumentu dostaje dzisiejszą datę, a część przyszła jest prognozą', () => {
    expect(pit11Entries('1985-01-01', 2026, 'AUTO', '2026-11-20')).toEqual([{ part: 'ALL', date: '2026-11-20', future: false }]);
    expect(pit11Entries('1985-01-01', 2025, 'AUTO', '2026-11-20')).toEqual([{ part: 'ALL', date: '2025-12-31', future: false }]);
    expect(pit11Entries('2000-07-15', 2026, 'AUTO', '2026-11-20')).toEqual([{ part: 'BEFORE_26', date: '2026-07-15', future: false }, { part: 'AFTER_26', date: '2026-11-20', future: false }]);
    expect(pit11Entries('2000-12-01', 2026, 'AUTO', '2026-11-20')).toEqual([{ part: 'BEFORE_26', date: '2026-11-20', future: false }, { part: 'AFTER_26', date: '2026-12-31', future: true }]);
  });
  it('rozpoznaje wpisy PIT-11 i płatnika', () => {
    expect(isPit11Entry({ note: 'PIT-11: Firma SA · do dnia 26. urodzin' })).toBe(true);
    expect(pit11Payer({ note: 'PIT-11: Firma SA · do dnia 26. urodzin' })).toBe('Firma SA');
    expect(isPit11Entry({ note: 'Pasek wypłaty' })).toBe(false);
    expect(salaryForecastEmployer('Prognoza z pensji: Firma SA · po 26. urodzinach')).toBe('Firma SA');
  });
});

describe('stan ścieżki i lista zadań', () => {
  const people = [{ id, name: 'Anna', birthDate: '1985-01-01', taxResidence: 'PL', role: 'ADULT' }];
  const settings = [{ ...annualDefaults(id, 2026) }];
  it('kroki: osoby → zarobki → ulgi → wynik', () => {
    const empty = pitStepStatus({ people, incomes: [], settings, report: [{ personId: id, name: 'Anna', errors: ['Potwierdź kompletność rocznych danych i obsługiwany zakres opodatkowania.', 'Brak wpisów nie oznacza zerowego dochodu. Potwierdź brak przychodów.'], taxMinor: null, refundMinor: null, form: 'PIT-37' }] });
    expect(empty).toEqual({ 1: true, 2: false, 3: false, 4: false, 5: false });
    const done = pitStepStatus({ people, incomes: [{ id: 'x', personId: id, sourceType: 'EMPLOYMENT', receivedOn: '2026-12-31', evidence: 'DOCUMENT', note: 'PIT-11: Firma' }], settings, report: [{ personId: id, name: 'Anna', errors: [], taxMinor: '100', refundMinor: '50', form: 'PIT-37' }] });
    expect(done).toEqual({ 1: true, 2: true, 3: true, 4: true, 5: true });
  });
  it('komunikaty kalkulatora prowadzą do właściwego kroku', () => {
    expect(stepForMessage('Uzupełnij datę urodzenia.')).toBe(1);
    expect(stepForMessage('Brak wpisów nie oznacza zerowego dochodu. Potwierdź brak przychodów.')).toBe(2);
    expect(stepForMessage('Potwierdź własne wpłaty na IKZE i dokumentację.')).toBe(3);
    expect(stepForMessage('Potwierdź kompletność rocznych danych i obsługiwany zakres opodatkowania.')).toBe(4);
  });
  it('lista zadań: bez duplikatów, najpierw wcześniejsze kroki, prognozy jako zadanie', () => {
    const todo = buildTodo({ report: [{ personId: id, name: 'Anna', errors: ['Potwierdź kompletność rocznych danych i obsługiwany zakres opodatkowania.', 'Uzupełnij datę urodzenia.'], taxMinor: null, refundMinor: null, form: 'PIT-37' }], issues: [{ code: 'A', section: 'ACCOUNTS', message: 'Rachunek bez właściciela' }, { code: 'A', section: 'ACCOUNTS', message: 'Rachunek bez właściciela' }], forecastCount: 2 });
    expect(todo.map((t) => t.step)).toEqual([1, 2, 4, null]);
    expect(todo.filter((t) => t.area === 'INVEST')).toHaveLength(1);
  });
});
