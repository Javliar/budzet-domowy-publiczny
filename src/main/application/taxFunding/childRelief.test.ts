import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { annualDefaults } from '@shared/taxPlanning';
import { calculateHouseholdPIT, separateRefundMinor } from './pitEngine';
import { scaleIncomeDelta } from './AdvancedTaxService';
import { pitRulesWithChecksum } from './taxRules';

// Kwoty i limity: podatki.gov.pl, „Ulga na dziecko”, stan na 2026 r.
const ONE_CHILD = 111204n;
const person = (id: string) => ({ id, name: id, birthDate: '1985-01-01', taxResidence: 'PL' });
const income = (personId: string, revenue: string, year = 2026) => ({ id: `i-${personId}`, personId, taxYear: year, sourceType: 'EMPLOYMENT', receivedOn: `${year}-01-31`, revenueMinor: revenue, costsMinor: '0', socialMinor: '500000', advancesMinor: '0', evidence: 'DOCUMENT' });
const settings = (id: string, year = 2026) => ({ ...annualDefaults(id, year), incomeComplete: true, scopeConfirmed: true, jointConditionsConfirmed: true });
const separate = (marriageDate: string | null) => ({ marriageDate, communityFrom: marriageDate, communityTo: null, jointMode: 'INDIVIDUAL' as const });
const run = (a: string, b: string, household: ReturnType<typeof separate> | null, childrenCount = 1) =>
  calculateHouseholdPIT({ year: 2026, people: [person('a'), person('b')], incomes: [income('a', a), income('b', b)], household, settings: [settings('a'), settings('b')], childrenCount });

describe('limit dochodu przy jednym dziecku bez wspólnego PIT', () => {
  it('małżonkowie przez cały rok, rozliczani osobno: liczy się łączny dochód do 112 000 zł', () => {
    // Dochody po składkach: 75 000 + 35 000 = 110 000 zł. Pierwsza osoba sama przekracza 56 000 zł.
    expect(run('8000000', '4000000', separate('2015-06-01')).children).toMatchObject({ eligible: true, creditMinor: String(ONE_CHILD) });
    // 85 000 + 35 000 = 120 000 zł.
    const over = run('9000000', '4000000', separate('2015-06-01'));
    expect(over.children).toMatchObject({ eligible: false, creditMinor: '0' });
    expect(over.children.reason).toContain('112 000 zł');
    expect(over.people.every(p => p.childCreditMinor === '0')).toBe(true);
  });
  it('ślub w trakcie roku: limit 56 000 zł na osobę, ulgę dostaje tylko osoba w limicie', () => {
    const r = run('9000000', '5000000', separate('2026-04-25'));
    expect(r.children.eligible).toBe(true);
    expect(r.people.find(p => p.personId === 'a')!.childCreditMinor).toBe('0');
    expect(r.people.find(p => p.personId === 'b')!.childCreditMinor).toBe(String(ONE_CHILD));
  });
  it('bez małżeństwa i z oboma dochodami ponad limit ulgi nie ma', () => {
    const r = run('9000000', '7000000', separate(null));
    expect(r.children.eligible).toBe(false);
    expect(r.children.reason).toContain('56 000 zł');
    expect(r.children.reason).toContain('Samotny rodzic');
  });
  it('przy dwojgu dzieciach limit nie obowiązuje', () => {
    expect(run('90000000', '70000000', separate(null), 2).children).toMatchObject({ eligible: true, creditMinor: String(2n * ONE_CHILD) });
  });
});

describe('koszt dodatkowego dochodu z ulgą na dzieci', () => {
  const delta = (childrenCount: number, revenue: string, extra: string) => scaleIncomeDelta({ year: 2026, personId: 'a', extraMinor: extra, on: '2026-12-01',
    data: { people: [person('a')], household: null, incomes: [income('a', revenue)] }, pit: { people: [], settings: [settings('a')], joint: { taxMinor: null, personIds: [] }, children: { count: childrenCount } } });
  it('przekroczenie limitu przy jednym dziecku dolicza utraconą ulgę', () => {
    expect(BigInt(delta(1, '5500000', '2000000').individualMinor!) - BigInt(delta(0, '5500000', '2000000').individualMinor!)).toBe(ONE_CHILD);
  });
  it('gdy ulga zostaje w całości, koszt jest taki sam jak bez dzieci, także przy zerowym podatku', () => {
    expect(delta(2, '3500000', '2000000').individualMinor).toBe(delta(0, '3500000', '2000000').individualMinor);
  });
});

it('2027: te same roczne kwoty ulgi trafiają do wyniku PIT', () => {
  const at = (childrenCount: number) => separateRefundMinor(calculateHouseholdPIT({ year: 2027, people: [person('a')], incomes: [income('a', '20000000', 2027)], household: null, settings: [settings('a', 2027)], childrenCount }).people);
  expect([2, 3, 4].map(n => at(n) - at(0))).toEqual([222408n, 422412n, 692412n]);
});

it('zakres reguł mówi o uldze to samo co silnik, a źródła nie prowadzą do przeniesionych stron', () => {
  for (const year of [2026, 2027]) {
    const rules = pitRulesWithChecksum(year)!;
    expect(rules.scope).toContain('Ulgę na dzieci liczymy');
    expect(rules.scope).not.toContain('Bez działalności, 50% KUP, zagranicy, innych ulg');
    expect(rules.sources.some(s => /ulga-na-dzieci-pit|darowizny-pit|ulga-internetowa-pit/.test(s.url))).toBe(false);
  }
});

it('żaden ekran nie twierdzi, że ulga na dzieci nie jest liczona', () => {
  const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap(e => e.isDirectory() ? files(join(dir, e.name)) : /(?<!\.test)\.tsx?$/.test(e.name) ? [join(dir, e.name)] : []);
  const denial = /ulgi na dzieci aplikacja nie oblicza|nie oblicza ulgi na dzieci|nie naliczymy jeszcze ulgi na dzieci|ulga na dzieci( i [^.<]*)? nie (jest|są) jeszcze (liczon|obliczan)|ulg(i|ę) rodzinn/i;
  const src = join(__dirname, '../../../../src');
  expect(files(src).filter(f => !f.includes('generated') && denial.test(readFileSync(f, 'utf8')))).toEqual([]);
});
