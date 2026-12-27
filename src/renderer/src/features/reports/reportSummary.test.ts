import { describe, expect, it } from 'vitest';
import { absMinorString, compareLatestActiveMonth, filterMonthlyRowsByPeriod, summarizeLatestMonth } from './reportSummary';

describe('compareLatestActiveMonth', () => {
  const month = (m: string, income: string, expense: string, cashflow: string) => ({ month: m, incomeMinor: income, expenseMinor: expense, cashflowMinor: cashflow });

  it('porównuje ostatni miesiąc z ruchem z poprzednim', () => {
    const result = compareLatestActiveMonth([month('2026-01', '100000', '-50000', '50000'), month('2026-02', '200000', '-100000', '100000'), month('2026-03', '0', '0', '0')]);
    expect(result).toEqual({ incomeDeltaPct: 100, expenseDeltaPct: 100, savingsRateDeltaPct: 0 });
  });

  it('bez poprzedniego miesiąca zwraca null w zmianach, bez danych — null', () => {
    expect(compareLatestActiveMonth([month('2026-01', '100', '-50', '50')])).toEqual({ incomeDeltaPct: null, expenseDeltaPct: null, savingsRateDeltaPct: null });
    expect(compareLatestActiveMonth([])).toBeNull();
  });
});

const rows = [
  { month: '2025-12', incomeMinor: '100000', expenseMinor: '-80000', cashflowMinor: '20000' },
  { month: '2026-01', incomeMinor: '200000', expenseMinor: '-150000', cashflowMinor: '50000' },
  { month: '2026-02', incomeMinor: '0', expenseMinor: '-1000', cashflowMinor: '-1000' }
];

describe('reportSummary', () => {
  it('absMinorString zwraca wartość bezwzględną', () => {
    expect(absMinorString('-150')).toBe('150');
    expect(absMinorString(undefined)).toBe('0');
  });

  it('filtruje miesiące po roku i miesiącu', () => {
    expect(filterMonthlyRowsByPeriod(rows, 2026, 'ALL').map((r) => r.month)).toEqual(['2026-01', '2026-02']);
    expect(filterMonthlyRowsByPeriod(rows, 'ALL', 12).map((r) => r.month)).toEqual(['2025-12']);
    expect(filterMonthlyRowsByPeriod(rows, 'ALL', 'ALL')).toHaveLength(3);
  });

  it('kafle liczy z ostatniego miesiąca', () => {
    expect(summarizeLatestMonth(rows.slice(0, 2))).toMatchObject({ incomeMinor: '200000', expenseMinor: '150000', savingsMinor: '50000', savingsRatePct: 25 });
  });

  it('bez przychodów stopa oszczędności wynosi 0, a pusty zakres daje zera', () => {
    expect(summarizeLatestMonth(rows).savingsRatePct).toBe(0);
    expect(summarizeLatestMonth([])).toEqual({ currentMonth: null, incomeMinor: '0', expenseMinor: '0', savingsMinor: '0', savingsRatePct: 0 });
  });
});
