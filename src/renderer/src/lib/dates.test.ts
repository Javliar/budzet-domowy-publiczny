import { afterEach, describe, expect, it, vi } from 'vitest';
import { pit11Entries } from '../features/taxFunding/taxPathModel';
import { todayDateFromIso, todayDateInput } from './dates';

afterEach(() => { vi.useRealTimers(); });

describe('daty w formularzach po północy', () => {
  it('1 stycznia o 00:30 podpowiada nowy rok, a dzień z bazy zostaje bez zmian', () => {
    vi.useFakeTimers({ now: new Date('2026-12-31T23:30:00Z') });
    expect(todayDateInput()).toBe('2027-01-01');
    expect(todayDateFromIso('2026-12-31T00:00:00.000Z')).toBe('2026-12-31');
  });

  it('PIT-11 za zakończony rok dostaje datę 31 grudnia, a za nowy dzisiejszą', () => {
    vi.useFakeTimers({ now: new Date('2026-12-31T23:30:00Z') });
    expect(pit11Entries('1985-01-01', 2026)).toEqual([{ part: 'ALL', date: '2026-12-31', future: false }]);
    expect(pit11Entries('1985-01-01', 2027)).toEqual([{ part: 'ALL', date: '2027-01-01', future: false }]);
  });
});
