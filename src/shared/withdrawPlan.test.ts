import { describe, expect, it } from 'vitest';
import { withdrawPlan, type PlanAccount } from './withdrawPlan';

const ike: PlanAccount = { accountId: 'ike', name: 'IKE', treatment: 'IKE', valueMinor: '5000000', contributionsMinor: '4000000' };
const ikze: PlanAccount = { accountId: 'ikze', name: 'IKZE', treatment: 'IKZE', valueMinor: '3000000', contributionsMinor: null };
const base = { baseMinor: 10000000n, pairBaseMinor: null, age: 40, accounts: [ike, ikze], takeMinor: {}, ikzeTopUpMinor: 0n, extraIncomeMinor: 0n };

describe('planer wypłat IKE/IKZE', () => {
  it('IKE: częściowa wypłata — 19% od proporcjonalnego zysku, bez wpływu na skalę', () => {
    const p = withdrawPlan({ ...base, takeMinor: { ike: 1000000n } });
    expect(p.ikeTax).toBe(38000n); // 10 000 × (10 000 / 50 000) × 19% = 380 zł
    expect(p.after).toBe(10000000n);
  });
  it('IKZE: kwota przesuwa podstawę; część ponad próg po 32%', () => {
    const p = withdrawPlan({ ...base, takeMinor: { ikze: 3000000n } });
    expect(p.after).toBe(13000000n);
    expect(p.roomTo32Minor).toBe(2000000n);
    expect(p.ikzeTaxIndividual).toBe(2000000n * 12n / 100n + 1000000n * 32n / 100n); // 2 400 + 3 200 zł
    expect(p.partialIkze).toBe(false);
  });
  it('IKZE częściowo przed 65 r.ż. jest oznaczone jako wariant poglądowy; kwoty ponad wartość są przycinane', () => {
    expect(withdrawPlan({ ...base, takeMinor: { ikze: 1000000n } }).partialIkze).toBe(true);
    expect(withdrawPlan({ ...base, takeMinor: { ike: 99999999n } }).totalTaken).toBe(5000000n);
  });
  it('wariant wspólny liczony osobno: próg od połowy dochodu pary', () => {
    const p = withdrawPlan({ ...base, pairBaseMinor: 13000000n, takeMinor: { ikze: 3000000n } });
    expect(p.ikzeTaxJoint).toBe(3000000n * 12n / 100n); // połowa pary 80 000 zł — całość w 12%
    expect(p.ikzeTaxIndividual).toBeGreaterThan(p.ikzeTaxJoint!);
  });
  it('po 65 r.ż. IKZE 10% ryczałtu, poza skalą', () => {
    const p = withdrawPlan({ ...base, age: 66, takeMinor: { ikze: 1000000n } });
    expect(p.ikzeTaxIndividual).toBe(100000n);
    expect(p.after).toBe(10000000n);
  });
});
