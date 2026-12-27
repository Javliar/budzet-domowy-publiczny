import { describe, expect, it } from 'vitest';
import { annualDefaults } from '@shared/taxPlanning';
import { calculateHouseholdPIT, calculateIndividualPIT, childRelief, scaleTaxMinor } from './pitEngine';
const p = { id: 'a', name: 'Osoba', birthDate: '1980-01-01', taxResidence: 'PL' };
const setting = { ...annualDefaults('a', 2026), incomeComplete: true, scopeConfirmed: true, jointConditionsConfirmed: true };
const row = (revenue: string, patch = {}) => ({ id: 'income', personId: 'a', sourceType: 'EMPLOYMENT', receivedOn: '2026-01-01', revenueMinor: revenue, costsMinor: '0', socialMinor: '0', advancesMinor: '0', evidence: 'DOCUMENT', ...patch });
describe('PIT 2026 — reguły i granice', () => {
  it('liczy wspólny PIT wyłącznie wskazanej pary, bez trzeciej osoby i dziecka', () => {
    const household = { marriageDate: '2026-04-25', communityFrom: '2026-04-25', communityTo: null, jointMode: 'COUPLE' as const, jointPersonIds: ['a', 'b'] };
    const pair = [p, { ...p, id: 'b' }];
    const settings = [setting, { ...setting, personId: 'b', noIncome: true }, { ...setting, personId: 'c', noIncome: true }];
    const base = calculateHouseholdPIT({ year: 2026, people: pair, incomes: [row('20000000')], household, settings });
    const family = calculateHouseholdPIT({ year: 2026, people: [...pair, { ...p, id: 'c' }, { ...p, id: 'd', role: 'CHILD', birthDate: '2020-01-01' }], incomes: [row('20000000')], household, settings });
    expect(family.people).toHaveLength(3);
    expect(family.excludedDependents.map(p => p.id)).toEqual(['d']);
    expect(family.joint.taxMinor).toBe(base.joint.taxMinor);
    expect(family.joint.benefitMinor).toBe(base.joint.benefitMinor);
    expect(family.joint.personIds).toEqual(['a', 'b']);
  });
  it('nie wymaga małżeństwa do indywidualnego PIT i blokuje dziecko w parze', () => {
    const data = { year: 2026, people: [p, { ...p, id: 'd', role: 'CHILD' }], incomes: [row('20000000')], settings: [setting] };
    const r = calculateHouseholdPIT({ ...data, household: { marriageDate: null, communityFrom: null, communityTo: null, jointMode: 'INDIVIDUAL' } });
    expect(r.people[0]!.taxMinor).toBe('3640000'); expect(r.joint.requested).toBe(false); expect(r.joint.taxMinor).toBeNull();
    const invalid = calculateHouseholdPIT({ ...data, household: { marriageDate: '2020-01-01', communityFrom: '2020-01-01', communityTo: null, jointMode: 'COUPLE', jointPersonIds: ['a', 'd'] } });
    expect(invalid.joint.taxMinor).toBeNull();
  });
  it.each([['0', '0'], ['3000000', '0'], ['12000000', '1080000'], ['12000100', '1080032'], ['20000000', '3640000']])('skala: %s gr -> %s gr', (base, tax) => { expect(String(scaleTaxMinor(BigInt(base)))).toBe(tax); });
  it('zaokrągla podstawę do pełnych złotych na granicy 50 gr', () => {
    expect(scaleTaxMinor(12000049n)).toBe(1080000n);
    expect(scaleTaxMinor(12000050n)).toBe(1080032n);
  });
  it('nie oblicza podatku przy brakach albo nieobsługiwanym roku', () => {
    expect(calculateIndividualPIT(p, [], undefined, 2026).taxMinor).toBeNull();
    expect(calculateIndividualPIT(p, [row('10000000')], setting, 2028).taxMinor).toBeNull();
    expect(calculateIndividualPIT({ ...p, taxResidence: 'OTHER' }, [row('10000000')], setting, 2026).taxMinor).toBeNull();
  });
  it('zerowy dochód wymaga jawnego potwierdzenia', () => {
    expect(calculateIndividualPIT(p, [], setting, 2026).taxMinor).toBeNull();
    expect(calculateIndividualPIT(p, [], { ...setting, noIncome: true }, 2026).taxMinor).toBe('0');
    expect(calculateIndividualPIT(p, [row('100')], { ...setting, noIncome: true }, 2026).taxMinor).toBeNull();
  });
  it('ulga dla młodych obejmuje dzień urodzin, nie następny dzień', () => {
    const result = calculateIndividualPIT({ ...p, birthDate: '2000-06-15' }, [row('100000', { id: 'a', receivedOn: '2026-06-15' }), row('100000', { id: 'b', receivedOn: '2026-06-16' })], { ...setting, eligibleCostsMinor: '0', deductibleSocialMinor: '0' }, 2026);
    expect(result.exemptionMinor).toBe('100000'); expect(result.lines.map(l => l.youthExemptMinor)).toEqual(['100000', '0']);
  });
  it('limit zwolnienia jest wspólny dla wypłat, a nie odnawiany per wpis', () => {
    const result = calculateIndividualPIT({ ...p, birthDate: '2002-01-01' }, [row('8000000', { id: 'a' }), row('1000000', { id: 'b' })], { ...setting, eligibleCostsMinor: '0', deductibleSocialMinor: '0' }, 2026);
    expect(result.exemptionMinor).toBe('8552800'); expect(result.lines[1]!.youthExemptMinor).toBe('552800');
  });
  it('nie odlicza składek od w całości zwolnionych przychodów', () => {
    const r = calculateIndividualPIT({ ...p, birthDate: '2002-01-01' }, [row('1000000', { costsMinor: '25000', socialMinor: '137100' })], setting, 2026);
    expect(r.socialMinor).toBe('0'); expect(r.costsMinor).toBe('0'); expect(r.taxMinor).toBe('0');
  });
  it('częściowe zwolnienie: koszty i składki części zwolnionej wyłączone proporcjonalnie, automatycznie', () => {
    // 90 000 zł przychodu, limit 85 528 zł → opodatkowane 4 472 zł (4,969%); składki 12 339 zł → odliczamy ok. 613 zł
    const r = calculateIndividualPIT({ ...p, birthDate: '2002-01-01' }, [row('9000000', { costsMinor: '300000', socialMinor: '1233900' })], setting, 2026);
    expect(r.taxMinor).not.toBeNull();
    expect(r.exemptionMinor).toBe('8552800');
    expect(r.socialMinor).toBe(String(1233900n * 447200n / 9000000n));
    expect(r.costsMinor).toBe(String(300000n * 447200n / 9000000n));
    expect(r.warnings.join(' ')).toContain('proporcjonalnie');
  });
  it('netto: brutto − składki − zdrowotna (9%) − podatek', () => {
    const r = calculateIndividualPIT(p, [row('12000000', { costsMinor: '300000', socialMinor: '1645200', advancesMinor: '846000' })], setting, 2026);
    const health = ((12000000n - 1645200n) * 900n + 5000n) / 10000n;
    expect(r.healthEstimateMinor).toBe(String(health));
    expect(r.netMinor).toBe(String(12000000n - 1645200n - health - BigInt(r.taxMinor!)));
  });
  it('nie stosuje ulgi do niezakwalifikowanych zleceń ani innych źródeł', () => {
    expect(calculateIndividualPIT(p, [row('1000000', { sourceType: 'MANDATE' })], setting, 2026).taxMinor).toBeNull();
    expect(calculateIndividualPIT(p, [row('1000000', { sourceType: 'OTHER' })], setting, 2026).taxMinor).toBeNull();
  });
  it('IKZE ogranicza do limitu, wymaga dokumentacji i obniża dochód, nie podatek wprost', () => {
    const r = calculateIndividualPIT(p, [row('20000000')], { ...setting, ikzeMinor: '2000000', ikzeConfirmed: true }, 2026);
    expect(r.ikzeDeductionMinor).toBe('1130400'); expect(r.taxMinor).toBe('3278300'); expect(r.ikzeBenefitMinor).toBe('361700');
    expect(calculateIndividualPIT(p, [row('20000000')], { ...setting, ikzeMinor: '10000' }, 2026).taxMinor).toBeNull();
  });
  it('oblicza wspólny PIT w roku ślubu, po potwierdzeniu warunków', () => {
    const people = [p, { ...p, id: 'b', name: 'Druga osoba' }];
    const r = calculateHouseholdPIT({ year: 2026, people, incomes: [row('20000000')], household: { marriageDate: '2026-04-25', communityFrom: '2026-04-25', communityTo: null }, settings: [setting, { ...setting, personId: 'b', noIncome: true }] });
    expect(r.individualTotalMinor).toBe('3640000'); expect(r.joint.taxMinor).toBe('1680000'); expect(r.joint.benefitMinor).toBe('1960000');
  });
  it('koniec wspólności przed końcem roku i brak potwierdzeń blokują wspólny PIT', () => {
    const r = calculateHouseholdPIT({ year: 2026, people: [p, { ...p, id: 'b' }], incomes: [], household: { marriageDate: '2026-04-25', communityFrom: '2026-04-25', communityTo: '2026-12-30' }, settings: [{ ...setting, noIncome: true }, { ...setting, personId: 'b', noIncome: true }] });
    expect(r.joint.taxMinor).toBeNull();
  });
  it('nie przedstawia prognoz jako ostatecznej kwoty podatku', () => {
    const r = calculateIndividualPIT(p, [row('5000000', { evidence: 'ESTIMATE' })], setting, 2026);
    expect(r.status).toBe('ESTIMATE'); expect(r.warnings.length).toBeGreaterThan(0);
  });
  it('strata z jednego źródła nie pomniejsza dochodu innego źródła', () => {
    const r = calculateIndividualPIT(p, [row('100000', { id: 'a', costsMinor: '500000' }), row('10000000', { id: 'b', sourceType: 'MANDATE', costsMinor: '0' })], { ...setting, qualifiedMandateConfirmed: true }, 2026);
    expect(r.baseMinor).toBe('10000000'); expect(r.costsMinor).toBe('100000'); expect(r.warnings.join(' ')).toContain('straty');
  });
  it('duży dochód nie pomija po cichu dodatkowego obciążenia solidarnościowego', () => {
    const r = calculateIndividualPIT(p, [row('100000100')], setting, 2026); expect(r.taxMinor).toBeNull(); expect(r.errors.join(' ')).toContain('solidarnościowej');
  });
});

describe('odliczenia od dochodu', () => {
  const p0 = { id: '11111111-1111-4111-8111-111111111111', name: 'A', birthDate: '1985-01-01', taxResidence: 'PL' };
  const base = { ...annualDefaults(p0.id, 2026), incomeComplete: true, scopeConfirmed: true };
  const income = [{ id: 'x', personId: p0.id, sourceType: 'EMPLOYMENT', receivedOn: '2026-11-01', revenueMinor: '10000000', costsMinor: '300000', socialMinor: '1371000', advancesMinor: '0', evidence: 'DOCUMENT' }];
  it('internet do 760 zł, darowizny do 6% dochodu, wymagają potwierdzenia', () => {
    const blocked = calculateIndividualPIT(p0, income, { ...base, internetMinor: '50000' }, 2026);
    expect(blocked.taxMinor).toBeNull();
    const plain = calculateIndividualPIT(p0, income, base, 2026);
    const r = calculateIndividualPIT(p0, income, { ...base, internetMinor: '100000', donationsMinor: '99999999', otherDeductionsMinor: '20000', deductionsConfirmed: true }, 2026);
    const dochod = 10000000n - 300000n - 1371000n;
    expect(r.internetDeductionMinor).toBe('76000');
    expect(r.donationsDeductionMinor).toBe(String(dochod * 600n / 10000n));
    expect(r.otherDeductionsMinor).toBe(String(76000n + dochod * 600n / 10000n + 20000n));
    expect(BigInt(r.unroundedBaseMinor)).toBe(dochod - BigInt(r.otherDeductionsMinor));
    expect(BigInt(r.taxMinor!)).toBeLessThan(BigInt(plain.taxMinor!));
  });
});

describe('ulga na dzieci', () => {
  it('kwoty na kolejne dzieci i limit przy jednym dziecku', () => {
    const people = [{ incomeMinor: '10000000', taxMinor: '800000' }];
    expect(childRelief({ count: 3, year: 2026, people, pair: [] }).creditMinor).toBe(111204n * 2n + 200004n);
    expect(childRelief({ count: 1, year: 2026, people: [{ incomeMinor: '6000000', taxMinor: '0' }], pair: [] }).eligible).toBe(false);
    expect(childRelief({ count: 1, year: 2026, people, pair: [{ incomeMinor: '6000000' }, { incomeMinor: '4000000' }] }).creditMinor).toBe(111204n);
  });
  it('odliczana od podatku; niewykorzystana część wraca do wysokości składek', () => {
    const a = { id: 'a', name: 'A', birthDate: '1985-01-01', taxResidence: 'PL' };
    const s = { ...annualDefaults('a', 2026), incomeComplete: true, scopeConfirmed: true };
    const row = { id: 'r', personId: 'a', sourceType: 'EMPLOYMENT', receivedOn: '2026-11-01', revenueMinor: '4000000', costsMinor: '300000', socialMinor: '548400', advancesMinor: '100000', evidence: 'DOCUMENT' };
    const base = calculateHouseholdPIT({ year: 2026, people: [a], incomes: [row], household: null, settings: [s] });
    const r = calculateHouseholdPIT({ year: 2026, people: [a], incomes: [row], household: null, settings: [s], childrenCount: 2 });
    const before = BigInt(base.people[0]!.taxMinor!);
    expect(r.people[0]!.taxMinor).toBe('0');
    expect(BigInt(r.people[0]!.childRefundMinor)).toBe(111204n * 2n - before);
    expect(BigInt(r.people[0]!.refundMinor!)).toBe(BigInt(base.people[0]!.refundMinor!) + 111204n * 2n);
  });
});
