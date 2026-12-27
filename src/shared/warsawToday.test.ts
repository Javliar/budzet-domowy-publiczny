import { afterEach, describe, expect, it, vi } from 'vitest';
import { incomeInput, personInput } from './taxFunding';
import { warsawToday } from './warsawToday';

const PERSON = '11111111-1111-4111-8111-111111111111';
const income = (receivedOn: string, taxYear: number) => incomeInput.safeParse({
  personId: PERSON, taxYear, sourceType: 'EMPLOYMENT', receivedOn, revenueMinor: '100000', costsMinor: '0', socialMinor: '0', advancesMinor: '0', evidence: 'DOCUMENT', note: null
}).success;

afterEach(() => { vi.useRealTimers(); });

describe('dzisiejszy dzień w czasie polskim', () => {
  it.each([
    ['2026-12-31T22:59:59Z', '2026-12-31'],
    ['2026-12-31T23:00:00Z', '2027-01-01'],
    ['2027-06-30T21:59:59Z', '2027-06-30'],
    ['2027-06-30T22:00:00Z', '2027-07-01']
  ])('%s to %s', (instant, day) => { expect(warsawToday(new Date(instant))).toBe(day); });

  it('pół godziny po północy 1 stycznia przyjmuje dzisiejszą wypłatę i datę urodzenia, a jutrzejsze odrzuca', () => {
    vi.useFakeTimers({ now: new Date('2026-12-31T23:30:00Z') });
    expect(income('2027-01-01', 2027)).toBe(true);
    expect(income('2027-01-02', 2027)).toBe(false);
    const birth = (birthDate: string) => personInput.safeParse({ name: 'Osoba demo', birthDate, taxResidence: 'PL' }).success;
    expect(birth('2027-01-01')).toBe(true);
    expect(birth('2027-01-02')).toBe(false);
  });
});
