import { describe, expect, it } from 'vitest';
import { scaleIncomeDelta } from './AdvancedTaxService';
import { scaleTaxMinor } from './pitEngine';
import { annualDefaults } from '@shared/taxPlanning';

const a = '11111111-1111-4111-8111-111111111111', b = '22222222-2222-4222-8222-222222222222';
const people = [{ id: a, name: 'A', birthDate: '1985-01-01', taxResidence: 'PL' }, { id: b, name: 'B', birthDate: '1986-01-01', taxResidence: 'PL' }];
const income = (personId: string, revenue: string) => ({ id: personId + 'i', personId, sourceType: 'EMPLOYMENT', receivedOn: '2026-10-01', revenueMinor: revenue, costsMinor: '0', socialMinor: '0', advancesMinor: '0', evidence: 'DOCUMENT' });

describe('dopłata PIT od zwrotu IKZE z danych PIT-37', () => {
  it('liczy z wpisanych zarobków, także gdy ścieżka nie jest potwierdzona', () => {
    const d = scaleIncomeDelta({ year: 2026, personId: a, extraMinor: '3000000', on: '2026-12-01', data: { people: [people[0]], household: null, incomes: [income(a, '10000000')] }, pit: { people: [{ personId: a, taxMinor: null }], settings: [annualDefaults(a, 2026)], joint: { taxMinor: null, personIds: [] } } });
    expect(d.basedOn).toBe('ENTERED');
    const expected = scaleTaxMinor(13000000n) - scaleTaxMinor(10000000n);
    expect(Math.abs(Number(d.individualMinor) - Number(expected))).toBeLessThanOrEqual(100);
    expect(d.jointMinor).toBeNull();
  });
  it('wariant wspólny osobno: niższy, gdy małżonek zarabia mniej', () => {
    const household = { marriageDate: '2015-01-01', communityFrom: '2015-01-01', communityTo: null, jointMode: 'COUPLE', jointPersonIds: [a, b] };
    const settings = [{ ...annualDefaults(a, 2026), jointConditionsConfirmed: true }, { ...annualDefaults(b, 2026), incomeComplete: true, scopeConfirmed: true, jointConditionsConfirmed: true }];
    const d = scaleIncomeDelta({ year: 2026, personId: a, extraMinor: '3000000', on: '2026-12-01', data: { people, household, incomes: [income(a, '11000000'), income(b, '2000000')] }, pit: { people: [], settings, joint: { taxMinor: null, personIds: [a, b] } } });
    expect(d.jointMinor).not.toBeNull();
    expect(BigInt(d.jointMinor!)).toBeLessThan(BigInt(d.individualMinor!));
  });
});
