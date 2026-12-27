import { describe, expect, it } from 'vitest';
import { decisionEffects, documentsChecklist, pit37Result, pit38Total, yearBalance, advisorHints } from './advisorModel';

const report = (joint: boolean) => ({
  people: [{ personId: 'a', name: 'Anna', taxMinor: '654300', refundMinor: '192400', advancesMinor: '846700', errors: [] }, { personId: 'p', name: 'Piotr', taxMinor: '0', refundMinor: '0', advancesMinor: '0', errors: [] }],
  joint: { requested: joint, personIds: ['a', 'p'], taxMinor: '294200', refundMinor: '552500', benefitMinor: '360100', errors: [] }
});

describe('wynik roku', () => {
  it('PIT-37 wspólnie, gdy para tak się rozlicza; inaczej suma osobno', () => {
    expect(pit37Result(report(true))).toMatchObject({ mode: 'JOINT', refundMinor: 552500n, separateMinor: 192400n });
    expect(pit37Result(report(false))).toMatchObject({ mode: 'INDIVIDUAL', refundMinor: 192400n });
  });
  it('PIT-38: brak wyliczenia tylko gdy osoba ma zwykły rachunek', () => {
    expect(pit38Total([{ pit38: { totalMinor: '95600', blockers: [] }, rows: [{ treatment: 'STANDARD' }] }, { pit38: { totalMinor: null, blockers: [] }, rows: [] }]).totalMinor).toBe(95600n);
    expect(pit38Total([{ pit38: { totalMinor: null, blockers: [{}] }, rows: [{ treatment: 'STANDARD' }] }]).totalMinor).toBeNull();
    expect(yearBalance(552500n, 95600n)).toBe(456900n);
  });
  it('dokumenty: PIT-11 per płatnik, PIT-8C, IKZE, ulgi', () => {
    const docs = documentsChecklist({ incomes: [{ personId: 'a', note: 'Prognoza z pensji: Firma ABC', evidence: 'ESTIMATE', sourceType: 'EMPLOYMENT' }, { personId: 'p', note: 'PIT-11: Studio X', evidence: 'DOCUMENT', sourceType: 'MANDATE' }], people: [{ id: 'a', name: 'Anna' }, { id: 'p', name: 'Piotr' }], settings: [{ personId: 'a', ikzeMinor: '500000', internetMinor: '76000' }], hasStandardAccounts: { a: true }, childrenCount: 1 });
    expect(docs.map((d) => d.label)).toEqual(['PIT-11 — Anna, Firma ABC (zastąpi prognozę)', 'PIT-11 — Piotr, Studio X', 'PIT-8C od brokera — Anna', 'Zaświadczenie o wpłatach na IKZE — Anna', 'Faktury za internet i potwierdzenia darowizn — Anna', 'Dane dzieci do ulgi (PESEL, okres opieki) — do PIT/O']);
  });
});

describe('decyzje co jeśli', () => {
  const base = { joint: true, baseMinor: 9378800n, pairBaseMinor: 9378800n, age: 35, refundMinor: 552500n, pit38Minor: 95600n, realizedGainMinor: 620000n, deductionMinor: 180000n, saleTaxMinor: 83600n, ikzeTopUpMinor: 0n, ikzeOutMinor: 0n, ike: [], sales: [], harvestLossMinor: 0n, harvestValueMinor: 0n };
  it('dopłata do IKZE obniża PIT-37 o 12% (wspólnie, pierwszy próg)', () => {
    const r = decisionEffects({ ...base, ikzeTopUpMinor: 630400n });
    expect(Math.abs(Number(r.d37) + 75648)).toBeLessThanOrEqual(200); // 12% × 6 304 zł, zaokrąglenia do złotych
    expect(r.after.refund).toBeGreaterThan(r.before.refund);
  });
  it('sprzedaż ze stratą obniża PIT-38 o 19% straty', () => {
    expect(decisionEffects({ ...base, harvestLossMinor: 240000n, harvestValueMinor: 760000n }).d38).toBe(-45600n);
  });
  it('częściowa sprzedaż: podatek od proporcjonalnej części zysku', () => {
    const r = decisionEffects({ ...base, sales: [{ valueMinor: 6240000n, unrealizedMinor: 1430000n, amountMinor: 3120000n }] });
    expect(Math.abs(Number(r.d38) - 135850)).toBeLessThanOrEqual(100); // 19% × 7 150 zł, zaokrąglenia do złotych
  });
  it('wypłata części IKE: podatek pobiera instytucja, PIT-37 bez zmian', () => {
    const r = decisionEffects({ ...base, ike: [{ valueMinor: 4800000n, contributionsMinor: 4000000n, amountMinor: 1000000n }] });
    expect(r.d37).toBe(0n); expect(r.inst).toBeGreaterThan(0n);
  });
});

describe('sprzedaż wybranych pozycji', () => {
  it('pozycja ze stratą obniża PIT-38, z zyskiem podnosi — liczone razem', () => {
    const base = { joint: false, baseMinor: 9000000n, pairBaseMinor: null, age: 40, refundMinor: 0n, pit38Minor: 95000n, realizedGainMinor: 500000n, deductionMinor: 0n, saleTaxMinor: 95000n, ikzeTopUpMinor: 0n, ikzeOutMinor: 0n, ike: [], harvestLossMinor: 0n, harvestValueMinor: 0n };
    const loss = decisionEffects({ ...base, sales: [{ valueMinor: 760000n, unrealizedMinor: -240000n, amountMinor: 760000n }] });
    expect(loss.d38).toBe(-45600n);
    const both = decisionEffects({ ...base, sales: [{ valueMinor: 760000n, unrealizedMinor: -240000n, amountMinor: 760000n }, { valueMinor: 1000000n, unrealizedMinor: 240000n, amountMinor: 1000000n }] });
    expect(both.d38).toBe(0n);
  });
});

describe('bilans pieniędzy z decyzji', () => {
  const base = { joint: true, baseMinor: 9378800n, pairBaseMinor: 9378800n, age: 35, refundMinor: 552500n, pit38Minor: 95600n, realizedGainMinor: 620000n, deductionMinor: 180000n, saleTaxMinor: 83600n, ikzeTopUpMinor: 0n, ikzeOutMinor: 0n, ike: [], sales: [], harvestLossMinor: 0n, harvestValueMinor: 0n };
  it('na rękę = wypłata − zmiana podatków; dopłata IKZE to koszt po uldze', () => {
    const sale = decisionEffects({ ...base, sales: [{ valueMinor: 6240000n, unrealizedMinor: 1430000n, amountMinor: 3120000n }] });
    expect(sale.withdrawnMinor).toBe(3120000n);
    expect(sale.netCashMinor).toBe(sale.withdrawnMinor - sale.taxChangeMinor);
    expect(sale.taxChangeMinor).toBe(sale.before.balance - sale.after.balance);
    const top = decisionEffects({ ...base, ikzeTopUpMinor: 630400n });
    expect(top.taxChangeMinor).toBeLessThan(0n);
    expect(top.netCashMinor).toBe(-630400n - top.taxChangeMinor);
  });
});

describe('podpowiedzi doradcy w 3 kolorach', () => {
  const base = { householdTaxMinor: 0n, pit38Minor: null, today: '2026-12-12', paymentDeadline: '2027-04-30', mode: 'INDIVIDUAL' as const, separateMinor: null, jointMinor: null, refundMinor: 50_000n, forecasts: 0, investors: 0, lossDeductionMinor: 0n, ikzeDeductionMinor: 0n, year: 2026, thresholdMinor: 12_000_000n, freeAmountMinor: 3_000_000n, formatZl: (m: bigint) => `${m / 100n} zł` };
  it('drugi próg: uwaga i oszczędność z IKZE; kwota wolna: informacja', () => {
    const people = [{ id: 'a', name: 'Anna', baseMinor: 13_000_000n, taxMinor: 2_000_000n }, { id: 'j', name: 'Jan', baseMinor: 2_000_000n, taxMinor: 0n }, { id: 'z', name: 'Zero', baseMinor: 0n, taxMinor: 0n }];
    const h = advisorHints({ ...base, householdTaxMinor: 2_000_000n, pit38Minor: 1_000_000n, people });
    expect(h.map((x) => [x.id, x.kind])).toEqual([['threshold:a', 'WARN'], ['ikze32:a', 'SAVING'], ['free:j', 'INFO'], ['opp', 'INFO']]);
    expect(h[0]!.text).toContain('10000 zł dochodu ponad 120000 zł');
    expect(h.find((x) => x.id === 'opp')!.text).toContain('450 zł'); // 1,5% z 20 000 + 10 000 zł
    // Za miniony rok nie podpowiadamy wpłaty na IKZE.
    expect(advisorHints({ ...base, today: '2027-03-10', householdTaxMinor: 2_000_000n, people }).some((x) => x.id === 'ikze32:a')).toBe(false);
  });
  it('wspólne rozliczenie: oszczędność, gdy jest korzystniejsze, i dopłata jako uwaga', () => {
    const pair = [{ id: 'a', name: 'A', baseMinor: 5_000_000n, taxMinor: null }, { id: 'b', name: 'B', baseMinor: 5_000_000n, taxMinor: null }];
    const h = advisorHints({ ...base, mode: 'JOINT', refundMinor: -10_000n, separateMinor: -10_000n, jointMinor: 40_000n, people: pair });
    expect(h.find((x) => x.id === 'joint')).toMatchObject({ kind: 'SAVING' });
    expect(h.find((x) => x.id === 'joint')!.text).toContain('500 zł więcej');
    expect(h.find((x) => x.id === 'payment')!.text).toContain('30.04.2027');
    expect(h.some((x) => x.id.startsWith('threshold') || x.id.startsWith('free'))).toBe(false); // przy wspólnym — bez progów osób
    const worse = advisorHints({ ...base, mode: 'JOINT', separateMinor: 40_000n, jointMinor: 10_000n, people: pair });
    expect(worse.find((x) => x.id === 'joint')).toMatchObject({ kind: 'WARN' });
    expect(worse.find((x) => x.id === 'joint')!.text).toContain('osobno dałoby 300 zł');
  });
});
