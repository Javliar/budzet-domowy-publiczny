// Krok „co jeśli” ma własny, szybki rachunek skali. Tu porównujemy go z pełnym silnikiem PIT, żeby ulga na dzieci nie rozjechała się między ekranami.
import { describe, expect, it } from 'vitest';
import { annualDefaults } from '@shared/taxPlanning';
import { calculateHouseholdPIT, separateRefundMinor } from '@main/application/taxFunding/pitEngine';
import { childReliefState, decisionEffects } from './advisorModel';

const person = (id: string) => ({ id, name: id, birthDate: '1985-01-01', taxResidence: 'PL' });
const income = (personId: string, revenue: string) => ({ id: `i-${personId}`, personId, taxYear: 2026, sourceType: 'EMPLOYMENT', receivedOn: `2026-01-31`, revenueMinor: revenue, costsMinor: '0', socialMinor: '500000', advancesMinor: '0', evidence: 'DOCUMENT' });
const settings = (id: string) => ({ ...annualDefaults(id, 2026), incomeComplete: true, scopeConfirmed: true, jointConditionsConfirmed: true, domesticScaleConfirmed: true, exclusionsConfirmed: true, ikzeConfirmed: true });
const separate = (marriageDate: string | null) => ({ marriageDate, communityFrom: marriageDate, communityTo: null, jointMode: 'INDIVIDUAL' as const });

describe('symulacja „co jeśli” liczy zwrot IKZE z ulgą na dzieci tak samo jak silnik', () => {
  const cases = [
    { name: 'jeden rodzic, w limicie i ponad limit', incomes: ['4500000'], household: null, joint: false },
    { name: 'jeden rodzic już ponad limitem', incomes: ['9000000'], household: null, joint: false },
    { name: 'dwoje bez ślubu, oboje w limicie', incomes: ['4500000', '5000000'], household: separate(null), joint: false },
    { name: 'małżonkowie osobno', incomes: ['7000000', '3500000'], household: separate('2015-06-01'), joint: false },
    { name: 'małżonkowie wspólnie', incomes: ['7000000', '3500000'], household: { ...separate('2015-06-01'), jointMode: 'COUPLE' as const, jointPersonIds: ['a', 'b'] }, joint: true },
    { name: 'niskie składki ograniczają zwrot ulgi', incomes: ['1200000'], household: null, joint: false }
  ];
  it.each(cases.flatMap(c => [1, 3].flatMap(count => ['100000', '2000000', '6000000'].map(extra => ({ ...c, count, extra })))))('$name, dzieci: $count, wypłata $extra gr', c => {
    const people = c.incomes.map((_, i) => person('ab'[i]!)), base = { year: 2026, people, household: c.household, settings: people.map(p => settings(p.id)), childrenCount: c.count };
    const incomes = c.incomes.map((revenue, i) => ({ ...income('ab'[i]!, revenue), socialMinor: String(BigInt(revenue) * 1371n / 10000n) }));
    const before = calculateHouseholdPIT({ ...base, incomes }), after = calculateHouseholdPIT({ ...base, incomes: [...incomes, { ...income('a', c.extra), id: 'ikze', sourceType: 'IKZE_RETURN', socialMinor: '0' }] });
    expect(after.people.every(p => p.refundMinor !== null)).toBe(true);
    const result = (r: typeof before) => c.joint ? BigInt(r.joint.refundMinor!) : separateRefundMinor(r.people);
    const effect = decisionEffects({ joint: c.joint, baseMinor: BigInt(before.people[0]!.unroundedBaseMinor), pairBaseMinor: c.joint ? before.people.reduce((n, p) => n + BigInt(p.unroundedBaseMinor), 0n) : null, age: 41,
      refundMinor: result(before), pit38Minor: 0n, realizedGainMinor: 0n, deductionMinor: 0n, saleTaxMinor: 0n, ikzeTopUpMinor: 0n, ikzeOutMinor: BigInt(c.extra), ike: [], sales: [], harvestLossMinor: 0n, harvestValueMinor: 0n, children: childReliefState(before, 'a', c.joint) });
    // Symulacja zaokrągla podstawę po swojemu, stąd tolerancja 2 zł.
    expect(Math.abs(Number(effect.after.refund - result(after)))).toBeLessThanOrEqual(200);
  });
});
