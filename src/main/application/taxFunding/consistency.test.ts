// Test spójności: niezmienniki silnika PIT, które muszą zachodzić dla każdej kombinacji danych
// (osobno / wspólnie, dzieci, ulga dla młodych, odliczenia, zlecenie). Liczby pokazywane w doradcy wynikają z tych pól.
import { describe, expect, it } from 'vitest';
import { annualDefaults } from '@shared/taxPlanning';
import { forecastFromSalary } from '@shared/salaryForecast';
import { jointScaleTax, scaleTax } from '@shared/pitScale';
import { calculateHouseholdPIT, scaleTaxMinor } from './pitEngine';

const A = '11111111-1111-4111-8111-111111111111', B = '22222222-2222-4222-8222-222222222222';
const person = (id: string, birthDate: string) => ({ id, name: id === A ? 'A' : 'B', birthDate, taxResidence: 'PL' });
const income = (personId: string, revenue: number, opts: Partial<{ sourceType: string; costs: number; social: number; advances: number; on: string }> = {}) => ({ id: `${personId}-${revenue}-${opts.on ?? ''}`, personId, sourceType: opts.sourceType ?? 'EMPLOYMENT', receivedOn: opts.on ?? '2026-10-31', revenueMinor: String(revenue * 100), costsMinor: String((opts.costs ?? 3000) * 100), socialMinor: String((opts.social ?? Math.round(revenue * 0.1371)) * 100), advancesMinor: String((opts.advances ?? Math.round(revenue * 0.07)) * 100), evidence: 'DOCUMENT' });
const settings = (id: string, extra: Record<string, unknown> = {}) => ({ ...annualDefaults(id, 2026), incomeComplete: true, scopeConfirmed: true, jointConditionsConfirmed: true, qualifiedMandateConfirmed: true, ...extra });
const household = { marriageDate: '2015-01-01', communityFrom: '2015-01-01', communityTo: null, jointMode: 'COUPLE' as const, jointPersonIds: [A, B] };

const scenarios = [
  { name: 'osoba, bez dzieci', people: [person(A, '1985-01-01')], incomes: [income(A, 120000)], household: null, children: 0, settings: [settings(A)] },
  { name: 'osoba, 3 dzieci, niski dochód (zwrot niewykorzystanej ulgi)', people: [person(A, '1985-01-01')], incomes: [income(A, 30000)], household: null, children: 3, settings: [settings(A)] },
  { name: 'para wspólnie, jedno dziecko, ulga dla młodych u B', people: [person(A, '1985-01-01'), person(B, '2002-03-01')], incomes: [income(A, 150000), income(B, 40000, { sourceType: 'MANDATE', advances: 0 })], household, children: 1, settings: [settings(A, { internetMinor: '76000', donationsMinor: '100000', deductionsConfirmed: true, ikzeMinor: '500000', ikzeConfirmed: true }), settings(B)] },
  { name: 'para wspólnie, oboje powyżej progu', people: [person(A, '1980-01-01'), person(B, '1981-01-01')], incomes: [income(A, 260000), income(B, 200000)], household, children: 2, settings: [settings(A), settings(B)] }
];

describe('spójność silnika PIT (niezmienniki)', () => {
  for (const s of scenarios) it(s.name, () => {
    const r = calculateHouseholdPIT({ year: 2026, people: s.people, incomes: s.incomes, household: s.household, settings: s.settings as any, childrenCount: s.children });
    for (const p of r.people) {
      expect(p.errors, `${p.name}: ${p.errors.join('; ')}`).toEqual([]);
      const tax = BigInt(p.taxMinor!), before = BigInt(p.taxBeforeChildMinor!), credit = BigInt(p.childCreditMinor), extra = BigInt(p.childRefundMinor);
      // Podatek przed ulgą na dzieci = skala od podstawy (zaokrąglony do złotych).
      expect(before).toBe((scaleTaxMinor(BigInt(p.unroundedBaseMinor)) + 50n) / 100n * 100n);
      // Ulga zużyta z podatku + zwrot nadwyżki = kwota pokazana jako ulga osoby.
      expect(before - tax + extra).toBe(credit);
      // Zwrot = zaliczki − podatek + zwrot niewykorzystanej ulgi.
      expect(BigInt(p.refundMinor!)).toBe(BigInt(p.advancesMinor) - tax + extra);
      // Netto = przychód − składki ZUS − zdrowotna − podatek (przed zwrotem ulgi).
      expect(BigInt(p.netMinor!)).toBe(BigInt(p.revenueMinor) - BigInt(p.paidSocialMinor) - BigInt(p.healthEstimateMinor) - before);
      // Podstawa = dochód − IKZE − pozostałe odliczenia, nie mniej niż 0.
      const base = BigInt(p.incomeMinor) - BigInt(p.ikzeDeductionMinor) - BigInt(p.otherDeductionsMinor);
      expect(BigInt(p.unroundedBaseMinor)).toBe(base > 0n ? base : 0n);
      // Zwolnienie dla młodych nie przekracza limitu ani przychodu.
      expect(BigInt(p.exemptionMinor)).toBeLessThanOrEqual(8552800n);
      expect(BigInt(p.exemptionMinor)).toBeLessThanOrEqual(BigInt(p.revenueMinor));
    }
    // Ulga na dzieci rozdzielona w wariancie osobnym nie przekracza przysługującej.
    expect(r.people.reduce((n, p) => n + BigInt(p.childCreditMinor), 0n)).toBeLessThanOrEqual(BigInt(r.children.creditMinor));
    if (r.joint.taxMinor !== null) {
      const pair = r.people.filter((p) => r.joint.personIds.includes(p.personId));
      const half = pair.reduce((n, p) => n + BigInt(p.unroundedBaseMinor), 0n);
      // Podatek wspólny = 2 × podatek od połowy łącznej podstawy (to samo co skala z podwojonymi progami).
      expect(BigInt(r.joint.taxBeforeChildMinor!)).toBe((scaleTaxMinor((half + 100n) / 200n * 100n) * 2n + 50n) / 100n * 100n);
      expect(Math.abs(Number(jointScaleTax(half) - BigInt(r.joint.taxBeforeChildMinor!)))).toBeLessThanOrEqual(100);
      // Korzyść ze wspólnego = zwrot wspólny − suma zwrotów osobno.
      expect(BigInt(r.joint.benefitMinor!)).toBe(BigInt(r.joint.refundMinor!) - pair.reduce((n, p) => n + BigInt(p.refundMinor!), 0n));
      // Wspólne rozliczenie nigdy nie jest droższe przed ulgą na dzieci.
      expect(BigInt(r.joint.taxBeforeChildMinor!)).toBeLessThanOrEqual(pair.reduce((n, p) => n + BigInt(p.taxBeforeChildMinor!), 0n) + 100n);
    }
  });

  it('prognoza z pensji zapisana jako przychód daje ten sam podatek co skala z podstawy', () => {
    const f = forecastFromSalary({ year: 2026, monthlyGrossMinor: Array(12).fill('900000'), bonuses: [{ amountMinor: '1200000', month: 12 }], pit2: true, elevatedCosts: false, birthDate: '1985-01-01', youthMode: 'AUTO' });
    const r = calculateHouseholdPIT({ year: 2026, people: [person(A, '1985-01-01')], household: null, settings: [settings(A)] as any,
      incomes: f.parts.map((p, i) => ({ id: `f${i}`, personId: A, sourceType: 'EMPLOYMENT', receivedOn: p.date, revenueMinor: p.revenueMinor, costsMinor: p.costsMinor, socialMinor: p.socialMinor, advancesMinor: p.advancesMinor, evidence: 'ESTIMATE' })) });
    const p = r.people[0]!;
    expect(BigInt(p.revenueMinor)).toBe(BigInt(f.totals.revenueMinor));
    expect(BigInt(p.advancesMinor)).toBe(BigInt(f.totals.advancesMinor));
    expect(BigInt(p.taxMinor!)).toBe((scaleTax(BigInt(p.unroundedBaseMinor)) + 50n) / 100n * 100n);
    // Zaliczki pobrane w ciągu roku są bliskie podatkowi rocznemu (różnica to zaokrąglenia i PIT-2).
    expect(Math.abs(Number(BigInt(p.refundMinor!)))).toBeLessThan(50000);
  });
});
