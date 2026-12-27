import { describe, expect, it } from 'vitest';
import { forecastFromSalary, salarySchedule, SALARY_FORECAST_RULES_2026 as R } from './salaryForecast';
import { PIT_2026 } from '../main/application/taxFunding/taxRules';
import { calculateIndividualPIT } from '../main/application/taxFunding/pitEngine';
import { annualDefaults } from './taxPlanning';

const id = '22222222-2222-4222-8222-222222222222';
const base = { year: 2026, bonuses: [], pit2: true, elevatedCosts: false, birthDate: '1985-05-10', youthMode: 'AUTO' as const };
const twelve = (gross: string) => salarySchedule({ startMonth: 1, endMonth: 12, grossMinor: gross });

function engine(result: ReturnType<typeof forecastFromSalary>, birthDate: string) {
  const rows = result.parts.map((p, i) => ({ id: `r${i}`, personId: id, sourceType: 'EMPLOYMENT', receivedOn: p.date, revenueMinor: p.revenueMinor, costsMinor: p.costsMinor, socialMinor: p.socialMinor, advancesMinor: p.advancesMinor, evidence: 'ESTIMATE' }));
  const settings = { ...annualDefaults(id, 2026), incomeComplete: true, scopeConfirmed: true, ...(result.annualOverride ?? {}) };
  return calculateIndividualPIT({ id, name: 'T', birthDate, taxResidence: 'PL', role: 'ADULT' }, rows, settings, 2026);
}

describe('prognoza PIT z pensji', () => {
  it('stałe zgodne z pakietem reguł kalkulatora 2026', () => {
    expect(String(R.thresholdMinor)).toBe(PIT_2026.thresholdMinor);
    expect(String(R.youthLimitMinor)).toBe(PIT_2026.youthLimitMinor);
    expect(Number(R.lowerRateBps)).toBe(PIT_2026.lowerRateBps);
    expect(Number(R.upperRateBps)).toBe(PIT_2026.upperRateBps);
    expect(String(R.monthlyReductionMinor * 12n)).toBe(PIT_2026.reductionMinor);
  });

  it('10 000 zł brutto × 12 z PIT-2: ręcznie przeliczony przykład', () => {
    // składki 1 371 zł, KUP 250 zł, podstawa 8 379 zł, zaliczka 12% − 300 = 705,48 → 705 zł miesięcznie
    const r = forecastFromSalary({ ...base, monthlyGrossMinor: twelve('1000000') });
    expect(r.parts).toHaveLength(1);
    expect(r.totals).toEqual({ revenueMinor: '12000000', costsMinor: '300000', socialMinor: '1645200', advancesMinor: '846000', exemptMinor: '0' });
    expect(r.monthly[0]).toMatchObject({ socialMinor: '137100', baseMinor: '837900', advanceMinor: '70500' });
    const pit = engine(r, base.birthDate);
    expect(pit.taxMinor).toBe('846600'); // 12% × 100 548 − 3 600 = 8 465,76 → 8 466 zł
    expect(pit.refundMinor).toBe('-600'); // dopłata 6 zł — typowa różnica zaokrągleń miesięcznych
  });

  it('premia to zwykły przychód w miesiącu wypłaty, bez dodatkowych kosztów; po progu 32%', () => {
    const r = forecastFromSalary({ ...base, monthlyGrossMinor: twelve('1000000'), bonuses: [{ amountMinor: '3000000', month: 12 }] });
    expect(r.totals.revenueMinor).toBe('15000000');
    expect(r.totals.costsMinor).toBe('300000');
    const dec = r.monthly[11]!;
    // grudzień: brutto 40 000, składki 5 484, KUP 250 → podstawa 34 266; narastająco ponad 120 000 część po 32%
    expect(dec.baseMinor).toBe('3426600');
    expect(r.warnings.some((w) => w.includes('32%'))).toBe(true);
    const pit = engine(r, base.birthDate);
    expect(pit.taxMinor).not.toBeNull();
    expect(Math.abs(Number(pit.refundMinor))).toBeLessThan(2000); // różnica tylko z zaokrągleń
  });

  it('bez PIT-2 zaliczki są wyższe o 300 zł miesięcznie i pojawia się wyjaśnienie zwrotu', () => {
    const r = forecastFromSalary({ ...base, pit2: false, monthlyGrossMinor: twelve('1000000') });
    expect(r.totals.advancesMinor).toBe(String(846000n + 12n * 30000n));
    expect(r.warnings.some((w) => w.includes('PIT-2'))).toBe(true);
    expect(Number(engine(r, base.birthDate).refundMinor)).toBeGreaterThan(0);
  });

  it('ulga dla młodych: miesiące przed 26. urodzinami zwolnione, zgodnie z kalkulatorem', () => {
    const r = forecastFromSalary({ ...base, birthDate: '2000-07-15', monthlyGrossMinor: twelve('600000') });
    expect(r.parts.map((p) => [p.part, p.date])).toEqual([['BEFORE_26', '2026-06-30'], ['AFTER_26', '2026-12-31']]);
    expect(r.totals.exemptMinor).toBe('3600000'); // styczeń–czerwiec
    expect(r.monthly.slice(0, 6).every((m) => m.advanceMinor === '0')).toBe(true);
    expect(r.annualOverride).not.toBeNull();
    const pit = engine(r, '2000-07-15');
    expect(pit.exemptionMinor).toBe(r.totals.exemptMinor);
    // Pracodawca od lipca odejmuje 300 zł/mies., ale roczna kwota zmniejszająca (3 600 zł) pokrywa cały podatek
    // od drugiego półrocza: podatek 0 zł, więc pobrane zaliczki (6 × 291 zł) wracają jako zwrot.
    expect(pit.taxMinor).toBe('0');
    expect(r.totals.advancesMinor).toBe('174600');
    expect(pit.refundMinor).toBe('174600');
  });

  it('cały rok przed 26. urodzinami i limit zwolnienia przekroczony w trakcie roku', () => {
    const r = forecastFromSalary({ ...base, birthDate: '2003-03-01', monthlyGrossMinor: twelve('1000000') });
    expect(r.parts).toHaveLength(1);
    expect(r.totals.exemptMinor).toBe(String(R.youthLimitMinor));
    expect(r.annualOverride).not.toBeNull();
    const pit = engine(r, '2003-03-01');
    expect(pit.exemptionMinor).toBe(String(R.youthLimitMinor));
    expect(pit.taxMinor).not.toBeNull();
  });

  it('urodziny 31 grudnia i praca zakończona przed urodzinami — daty zgodne z kalkulatorem', () => {
    const dec31 = forecastFromSalary({ ...base, birthDate: '2000-12-31', monthlyGrossMinor: twelve('500000') });
    expect(dec31.totals.exemptMinor).toBe('6000000');
    expect(engine(dec31, '2000-12-31').exemptionMinor).toBe('6000000');
    const left = forecastFromSalary({ ...base, birthDate: '2000-09-20', monthlyGrossMinor: salarySchedule({ startMonth: 1, endMonth: 5, grossMinor: '500000' }) });
    expect(left.parts.map((p) => [p.part, p.date])).toEqual([['BEFORE_26', '2026-08-31']]);
    expect(engine(left, '2000-09-20').exemptionMinor).toBe('2500000');
  });

  it('PPK: wpłata pracodawcy 1,5% zwiększa przychód i zaliczkę, ale nie składki', () => {
    // 10 000 + 150 PPK: podstawa 10 150 − 1 371 − 250 = 8 529 zł, zaliczka 12% − 300 = 723,48 → 723 zł
    const r = forecastFromSalary({ ...base, monthlyGrossMinor: twelve('1000000'), ppkEmployerBps: 150 });
    expect(r.totals.revenueMinor).toBe('12180000');
    expect(r.totals.socialMinor).toBe('1645200');
    expect(r.monthly[0]).toMatchObject({ baseMinor: '852900', advanceMinor: '72300' });
    expect(engine(r, base.birthDate).taxMinor).not.toBeNull();
  });

  it('harmonogram: start, koniec i zmiana pensji; błędy danych', () => {
    expect(salarySchedule({ startMonth: 3, endMonth: 12, grossMinor: '100', changeFromMonth: 7, changedGrossMinor: '200' })).toEqual([null, null, '100', '100', '100', '100', '200', '200', '200', '200', '200', '200']);
    expect(() => forecastFromSalary({ ...base, monthlyGrossMinor: Array(12).fill(null) })).toThrow();
    expect(() => forecastFromSalary({ ...base, year: 2025, monthlyGrossMinor: twelve('100') })).toThrow();
  });
});

describe('na rękę miesiąc po miesiącu', () => {
  it('netto = brutto − składki − zdrowotna 9% − zaliczka − wpłata własna PPK', () => {
    const r = forecastFromSalary({ year: 2026, monthlyGrossMinor: Array(12).fill('1000000'), bonuses: [], pit2: true, elevatedCosts: false, birthDate: '1985-01-01', youthMode: 'AUTO', ppkEmployerBps: 150, ppkEmployeeBps: 200 });
    const jan = r.monthly[0]!;
    const social = 137100n, health = ((1000000n - social) * 900n + 5000n) / 10000n, ppkOwn = 20000n;
    expect(jan.socialMinor).toBe(String(social));
    expect(jan.healthMinor).toBe(String(health));
    expect(jan.netMinor).toBe(String(1000000n - social - health - BigInt(jan.advanceMinor) - ppkOwn));
  });
});

describe('umowa zlecenia', () => {
  const base = { year: 2026, bonuses: [], pit2: false, elevatedCosts: false, birthDate: '1985-01-01', youthMode: 'AUTO' as const, contract: 'MANDATE' as const };
  it('koszty 20% po składkach, zaliczka zawsze 12%, emerytalna i rentowa 11,26%', () => {
    const r = forecastFromSalary({ ...base, monthlyGrossMinor: Array(12).fill('1500000') });
    const m = r.monthly[11]!;
    const social = (1500000n * 1126n + 5000n) / 10000n, costs = ((1500000n - social) * 2000n + 5000n) / 10000n;
    expect(m.socialMinor).toBe(String(social));
    expect(m.costsMinor).toBe(String(costs));
    const baseZl = (1500000n - social - costs + 50n) / 100n * 100n;
    expect(m.advanceMinor).toBe(String((baseZl * 1200n + 5000n) / 10000n + 50n - ((baseZl * 1200n + 5000n) / 10000n + 50n) % 100n));
  });
  it('student do 26 lat: bez składek i bez zdrowotnej', () => {
    const r = forecastFromSalary({ ...base, mandateSocial: 'NONE', monthlyGrossMinor: Array(12).fill('300000') });
    expect(r.monthly[0]!.socialMinor).toBe('0'); expect(r.monthly[0]!.healthMinor).toBe('0');
  });
});

describe('brutto z wpływów netto', () => {
  it('odwraca prognozę: 7 147,39 zł netto → ok. 10 000 zł brutto (umowa o pracę, PIT-2)', async () => {
    const { grossFromNet } = await import('./salaryForecast');
    const g = grossFromNet({ year: 2026, monthlyNetMinor: [...Array(11).fill('714739'), null], pit2: true, elevatedCosts: false, birthDate: '1985-01-01', youthMode: 'AUTO' });
    for (const v of g.slice(0, 11)) expect(Math.abs(Number(v) - 1000000)).toBeLessThanOrEqual(100);
    expect(g[11]).toBeNull();
  });
  it('zlecenie z ulgą dla młodych: brutto bez zaliczki', async () => {
    const { grossFromNet, forecastFromSalary } = await import('./salaryForecast');
    const forward = forecastFromSalary({ year: 2026, monthlyGrossMinor: Array(12).fill('400000'), bonuses: [], pit2: false, elevatedCosts: false, birthDate: '2001-03-01', youthMode: 'AUTO', contract: 'MANDATE' });
    const g = grossFromNet({ year: 2026, monthlyNetMinor: forward.monthly.map(m => m.netMinor), pit2: false, elevatedCosts: false, birthDate: '2001-03-01', youthMode: 'AUTO', contract: 'MANDATE' });
    expect(g.every(v => Math.abs(Number(v) - 400000) <= 2)).toBe(true);
  });
});
