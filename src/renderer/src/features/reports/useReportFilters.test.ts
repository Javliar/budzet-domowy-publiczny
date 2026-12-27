import { describe, expect, it } from 'vitest';
import { budgetReportQueryInput, reportQueryInput, type ReportFilterValues } from './useReportFilters';

const all: ReportFilterValues = { accountId: '', year: 'ALL', month: 'ALL', dateFrom: '', dateTo: '' };

describe('parametry zapytań raportów', () => {
  it('„wszystko” w report pomija rok i miesiąc, a puste pola zamienia na null', () => {
    expect(reportQueryInput(all)).toEqual({ accountId: null, ownerId: null, year: undefined, month: undefined, dateFrom: null, dateTo: null });
  });

  it('„wszystko” w budgetReport przekazuje null', () => {
    expect(budgetReportQueryInput(all)).toEqual({ accountId: null, ownerId: null, year: null, month: null, dateFrom: null, dateTo: null });
  });

  it('przekazuje wybrane wartości bez zmian', () => {
    const picked: ReportFilterValues = { accountId: 'acc-1', ownerId: 'osoba-demo-1', year: 2026, month: 11, dateFrom: '2026-11-01', dateTo: '2026-11-16' };
    const expected = { accountId: 'acc-1', ownerId: 'osoba-demo-1', year: 2026, month: 11, dateFrom: '2026-11-01', dateTo: '2026-11-16' };
    expect(reportQueryInput(picked)).toEqual(expected);
    expect(budgetReportQueryInput(picked)).toEqual(expected);
  });
});
