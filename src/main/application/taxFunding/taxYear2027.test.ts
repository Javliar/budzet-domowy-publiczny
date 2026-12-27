import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { accountTaxRules, ACCOUNT_TAX_RULES_2026, ACCOUNT_TAX_RULES_2027 } from '@shared/accountTaxRules';
import { PIT_SCALE_2026, scaleTax } from '@shared/pitScale';
import { forecastFromSalary, SALARY_FORECAST_RULES_2026, SALARY_FORECAST_RULES_2027, salarySchedule } from '@shared/salaryForecast';
import { defaultAccountEvidence, emptyAdvanced, type AdvancedTaxState } from '@shared/taxAdvanced';
import { annualDefaults, annualTaxInput } from '@shared/taxPlanning';
import { shiftToWorkday } from '@shared/workdays';
import { hasTaxRules, TAX_RULE_YEARS, taxYearNotice, unregisteredQuarterLimitMinor } from '@shared/taxYears';
import { AdvancedTaxService } from './AdvancedTaxService';
import { calculateCapital, type CapitalTrade } from './capitalEngine';
import { calculateHouseholdPIT, calculateIndividualPIT, childRelief, scaleTaxMinor } from './pitEngine';
import { PIT_2026, PIT_2027, pitRules, pitRulesWithChecksum, taxRulesChecksum } from './taxRules';

const personId = '11111111-1111-4111-8111-111111111111';
const person = { id: personId, name: 'Osoba', birthDate: '1980-01-01', taxResidence: 'PL' };
const settings = { ...annualDefaults(personId, 2027), incomeComplete: true, scopeConfirmed: true };
const income = (revenueMinor: string) => ({ id: 'x', personId, taxYear: 2027, sourceType: 'EMPLOYMENT', receivedOn: '2027-01-15', revenueMinor, costsMinor: '0', socialMinor: '0', advancesMinor: '0', evidence: 'DOCUMENT' });

describe('pakiet reguł na 2027', () => {
  it('ma własną wersję i sumę kontrolną, a pakiet 2026 się nie zmienił', () => {
    expect(taxRulesChecksum).toBe('26ef0d9bd3da9627226e72db64311d5883d0e80c02f0c715945a8e1de18d46c5');
    expect(pitRulesWithChecksum(2026)!.checksum).toBe(taxRulesChecksum);
    expect(pitRulesWithChecksum(2027)!.checksum).not.toBe(taxRulesChecksum);
    expect(PIT_2027.version).not.toBe(PIT_2026.version);
  });
  it('rok bez sprawdzonych reguł nie dostaje reguł z innego roku', () => {
    for (const year of [2025, 2028]) {
      expect(hasTaxRules(year)).toBe(false); expect(pitRules(year)).toBeNull(); expect(accountTaxRules(year)).toBeNull(); expect(unregisteredQuarterLimitMinor(year)).toBeNull(); expect(taxYearNotice(year)).toBeNull();
    }
    for (const year of TAX_RULE_YEARS) { expect(pitRules(year)!.year).toBe(year); expect(accountTaxRules(year)!.year).toBe(year); }
  });
  it.each([['3000000', '0'], ['12000000', '1080000'], ['12000100', '1080032'], ['15000000', '2040000'], ['20000000', '3640000']])('skala 2027: %s gr → %s gr, bez zawetowanego progu 130 000 zł i stawki 24%%', (base, tax) => {
    expect(String(scaleTaxMinor(BigInt(base), PIT_2027))).toBe(tax);
    expect(String(scaleTax(BigInt(base)))).toBe(tax);
  });
  it('skala na wykresie progów jest zgodna z oboma latami', () => {
    for (const rules of [PIT_2026, PIT_2027]) {
      expect(String(PIT_SCALE_2026.thresholdMinor)).toBe(rules.thresholdMinor); expect(String(PIT_SCALE_2026.reductionMinor)).toBe(rules.reductionMinor);
      expect(Number(PIT_SCALE_2026.lowerRateBps)).toBe(rules.lowerRateBps); expect(Number(PIT_SCALE_2026.upperRateBps)).toBe(rules.upperRateBps);
    }
  });
  it('termin zapłaty PIT za 2027 omija weekend i święto 1 maja', () => { expect(shiftToWorkday('2027-04-30')).toBe('2027-04-30'); expect(shiftToWorkday('2028-04-30')).toBe('2028-05-02'); });
  it('ostrzega, że Sejm może jeszcze odrzucić weto', () => { expect(taxYearNotice(2027)).toContain('weto'); expect(taxYearNotice(2026)).toBeNull(); });
});

describe('PIT 2027', () => {
  it('liczy rozliczenie indywidualne i małżeńskie, 2028 zostawia bez wyniku', () => {
    const run = (year: number) => calculateHouseholdPIT({ year, people: [person], incomes: [income('20000000')], household: null, settings: [{ ...settings, taxYear: year }] });
    expect(run(2027)).toMatchObject({ rules: { version: PIT_2027.version }, people: [{ taxMinor: '3640000' }] });
    expect(run(2028)).toMatchObject({ rules: null, people: [{ taxMinor: null }] });
  });
  it('IKZE: 12 039,60 zł przechodzi co do grosza, nadwyżki ponad limit nie odliczamy', () => {
    const at = (ikzeMinor: string) => calculateIndividualPIT(person, [income('10000000')], { ...settings, ikzeMinor, ikzeConfirmed: true }, 2027);
    expect(at('1203960').taxMinor).toBe('695500'); // 12% × 87 960 zł − 3 600 zł = 6 955,20 zł
    expect(at('5000000').taxMinor).toBe('695500'); expect(at('1130400').taxMinor).toBe('704400'); // limit z 2026 dałby 7 043,52 zł
  });
  it('ulga internetowa: tylko kontynuacja po pierwszym odliczeniu za 2026, bez zgadywania', () => {
    const paid = { ...settings, internetMinor: '90000', deductionsConfirmed: true };
    const without = calculateIndividualPIT(person, [income('10000000')], paid, 2027);
    expect(without.internetDeductionMinor).toBe('0'); expect(without.taxMinor).toBe('840000'); expect(without.warnings.join(' ')).toContain('zniesiona');
    const continued = calculateIndividualPIT(person, [income('10000000')], { ...paid, internetContinuation: true }, 2027);
    expect(continued.internetDeductionMinor).toBe('76000'); expect(continued.taxMinor).toBe('830900'); // 12% × 99 240 zł − 3 600 zł = 8 308,80 zł
    expect(calculateIndividualPIT(person, [{ ...income('10000000'), receivedOn: '2026-01-15' }], { ...paid, taxYear: 2026 }, 2026).internetDeductionMinor).toBe('76000');
  });
  it('stare zapisane ustawienia bez nowego pola nadal się wczytują', () => { expect(annualTaxInput.parse(settings).internetContinuation).toBeUndefined(); });
  it('ulga na dzieci: te same kwoty i limity dochodu', () => {
    const relief = (year: number) => childRelief({ year, people: [{ id: 'a', incomeMinor: '5000000' }], childrenCount: 2 } as unknown as Parameters<typeof childRelief>[0]);
    expect(relief(2027).creditMinor).toBe(relief(2026).creditMinor); expect(relief(2028).creditMinor).toBe(0n);
  });
});

describe('IKE, IKZE i prognoza z pensji na 2027', () => {
  it('limity z obwieszczeń, stawki zwrotów i wypłat bez zmian', () => {
    expect(ACCOUNT_TAX_RULES_2027).toMatchObject({ ikeLimitMinor: 3009900n, ikzeLimitMinor: 1203960n });
    expect(String(ACCOUNT_TAX_RULES_2027.ikzeLimitMinor)).toBe(PIT_2027.ikzeStandardLimitMinor);
    expect({ ...ACCOUNT_TAX_RULES_2027, year: 0, ikeLimitMinor: 0n, ikzeLimitMinor: 0n, sources: [] }).toEqual({ ...ACCOUNT_TAX_RULES_2026, year: 0, ikeLimitMinor: 0n, ikzeLimitMinor: 0n, sources: [] });
    expect(unregisteredQuarterLimitMinor(2027)).toBe(495000n * 225n / 100n); expect(unregisteredQuarterLimitMinor(2026)).toBe(480600n * 225n / 100n);
  });
  it('prognoza: rok 2027 daje te same zaliczki, wyższy jest tylko limit składek', () => {
    const run = (year: number) => forecastFromSalary({ year, bonuses: [], pit2: true, elevatedCosts: false, birthDate: '1985-05-10', youthMode: 'AUTO', monthlyGrossMinor: salarySchedule({ startMonth: 1, endMonth: 12, grossMinor: '1000000' }) });
    const strip = (r: ReturnType<typeof run>) => r.parts.map((p) => [p.revenueMinor, p.socialMinor, p.costsMinor, p.advancesMinor]);
    expect(strip(run(2027))).toEqual(strip(run(2026))); expect(run(2027).parts.every((p) => p.date.startsWith('2027-'))).toBe(true);
    expect(() => run(2028)).toThrow('2026 i 2027');
    expect(SALARY_FORECAST_RULES_2027).toEqual({ ...SALARY_FORECAST_RULES_2026, year: 2027, socialCapReviewMinor: 30099000n });
  });
});

describe('PIT-38 za 2027', () => {
  beforeEach(() => vi.useFakeTimers({ toFake: ['Date'] }).setSystemTime(new Date('2027-01-10T10:00:00Z')));
  afterEach(() => vi.useRealTimers());
  const accounts = [{ id: 'a', name: 'Broker', ownerId: personId, taxTreatment: 'STANDARD' }];
  const trade = (id: string, side: string, quantity: string, executedOn: string): CapitalTrade => ({ id, side, quantity, executedOn, accountId: 'a', instrumentId: 'i', label: 'Akcja', type: 'STOCK', priceMinor: '10000', commissionMinor: '0', taxMinor: '0', currency: 'PLN' });
  const rows = [trade('buy', 'BUY', '10', '2026-01-02'), trade('sell-2026', 'SELL', '4', '2026-12-30'), trade('sell-2027', 'SELL', '6', '2027-01-04')];
  const gross = ['100000', '60000', '90000'];
  const state = (year: number): AdvancedTaxState => ({ ...emptyAdvanced(year), annualCapitalComplete: true, noOtherCapitalIncome: true, capitalConfirmations: [{ personId, complete: true, noOther: true }],
    accounts: [{ ...defaultAccountEvidence('a'), complete: true, fifoConfirmed: true, noCorporateActions: true, supportedInstruments: true }],
    trades: rows.map((t, i) => ({ tradeId: t.id, tradeFingerprint: null, taxDate: t.executedOn, feeDate: t.executedOn, grossMinor: gross[i]!, rate: '1', rateDate: '2025-12-31', feeRate: '1', feeRateDate: '2025-12-31', sequence: i, confirmed: true })) });
  it('przełom roku: każda sprzedaż trafia do swojego roku, a partie FIFO są ciągłe', () => {
    const y2026 = calculateCapital(2026, personId, accounts, rows, state(2026)), y2027 = calculateCapital(2027, personId, accounts, rows, state(2027));
    expect(y2026.sales.map((s) => s.id)).toEqual(['sell-2026']); expect(y2026.taxMinor).toBe('3800');
    expect(y2027.errors).toEqual([]); expect(y2027.sales.map((s) => s.id)).toEqual(['sell-2027']);
    expect(y2027).toMatchObject({ engineVersion: 'capital-2027-v1', costsMinor: '60000', gainMinor: '30000', taxMinor: '5700' }); // 19% × 300 zł
  });
  it('strata z 2026 obniża dochód 2027', () => {
    const s = { ...state(2027), losses: [{ id: '22222222-2222-4222-8222-222222222222', personId, year: 2026, originalMinor: '20000', usedBeforeMinor: '0', requestedMinor: '10000', method: 'HALF' as const, onceUsed: false, confirmed: true }] };
    expect(calculateCapital(2027, personId, accounts, rows, s)).toMatchObject({ deductionMinor: '10000', taxMinor: '3800' });
  });
});

describe('warianty sprzedaży w 2027', () => {
  beforeEach(() => vi.useFakeTimers({ toFake: ['Date'] }).setSystemTime(new Date('2027-01-04T10:00:00Z')));
  afterEach(() => vi.useRealTimers());
  async function fixture() {
    const store = new Map<string, string>();
    const account = { id: 'a', name: 'Broker', type: 'INVESTMENT', currency: 'PLN', taxTreatment: 'STANDARD', ownerId: personId, openingDate: '2020-01-01' };
    const row = { id: 'trade', accountId: 'a', instrumentId: 'i', instrument: { name: 'Akcja', ticker: 'ABC', type: 'STOCK' }, side: 'BUY', quantity: '10', priceMinor: 10000n, commissionMinor: 0n, taxMinor: 0n, currency: 'PLN', executedAt: new Date('2026-01-02T10:00:00Z') };
    const data = { people: [person], accounts: [account], incomes: [income('12000000')], household: null };
    const source = { id: 'position:p', accountId: 'a', label: 'Źródło', kind: 'POSITION', valueMinor: '120000', priceDate: '2027-01-04T09:00:00Z', source: 'Test', warnings: [] };
    const full = { ...settings, domesticScaleConfirmed: true, exclusionsConfirmed: true };
    const db = {
      appSetting: { findUnique: async ({ where }: { where: { key: string } }) => store.has(where.key) ? { value: store.get(where.key) } : null, upsert: async ({ create }: { create: { key: string; value: string } }) => { store.set(create.key, create.value); return create; } },
      trade: { findMany: async () => [row] }, xtbCashOperation: { findMany: async () => [] }, position: { findMany: async () => [{ id: 'p', accountId: 'a', instrumentId: 'i', quantity: '10' }] }
    };
    const parent = { overview: async () => data, fundingSources: async () => ({ capturedAt: '2027-01-04T10:00:00Z', sources: [source], fxRatesPln: [], fx: null }), taxReport: async (year: number) => ({ ...calculateHouseholdPIT({ year, people: [person], incomes: data.incomes, household: null, settings: [full] }), settings: [full] }) };
    const service = new AdvancedTaxService(db as unknown as ConstructorParameters<typeof AdvancedTaxService>[0], parent as unknown as ConstructorParameters<typeof AdvancedTaxService>[1]);
    const evidence = { ...defaultAccountEvidence('a'), ownerId: personId, taxTreatment: 'STANDARD' as const, complete: true, fifoConfirmed: true, noCorporateActions: true, supportedInstruments: true, pensionHistoryConfirmed: true, noPpeTransfers: true, institutionTermsConfirmed: true, availableOn: '2027-01-08', feesMinor: '1000', pensionBasisMinor: '100000' };
    const prepared = await service.prepareTrade(2027, 'trade', '2026-01-02', '2026-01-02', 0);
    await service.save({ ...emptyAdvanced(2027), accounts: [evidence], trades: [{ ...prepared, confirmed: true }], annualCapitalComplete: true, noOtherCapitalIncome: true, capitalConfirmations: [{ personId, complete: true, noOther: true }] });
    const input = { year: 2027, personId, neededOn: '2027-01-20', targetMinor: '100000', reserveMinor: '1000', selectedSourceIds: [source.id], settlement: 'INDIVIDUAL' as const };
    return { service, input };
  }
  it('sprzedaż ze stycznia 2027 dostaje podatek PIT-38 tak jak w 2026', async () => {
    const { service, input } = await fixture(), result = await service.automatic(input);
    expect(result.blocked).toEqual([]); expect(result.variants.every((v) => v.enough)).toBe(true);
    expect(result.variants[0]).toMatchObject({ taxLaterMinor: '3600', netAfterTaxReserveMinor: '115400' });
  });
  it('odmawia za rok zamknięty, za rok bez reguł, wstecz i przez granicę roku, z podaniem powodu', async () => {
    const { service, input } = await fixture();
    await expect(service.automatic({ ...input, year: 2026, neededOn: '2026-12-31' })).rejects.toThrow('Wybierz rok 2027');
    await expect(service.automatic({ ...input, year: 2028, neededOn: '2028-01-10' })).rejects.toThrow('Brak reguł nie oznacza zerowego podatku');
    await expect(service.automatic({ ...input, neededOn: '2028-01-10' })).rejects.toThrow('podatku za 2028');
    await expect(service.automatic({ ...input, neededOn: '2027-01-03' })).rejects.toThrow('od dziś');
  });
  it('w grudniu 2026 sprzedaż planowana na 2027 czeka na zmianę roku', async () => {
    const { service, input } = await fixture();
    vi.setSystemTime(new Date('2026-12-22T10:00:00Z'));
    await expect(service.automatic({ ...input, year: 2026 })).rejects.toThrow('policzysz od 1 stycznia 2027');
    // 31 grudnia o 23:30 UTC w Polsce jest już nowy rok podatkowy
    vi.setSystemTime(new Date('2026-12-31T23:30:00Z'));
    await expect(service.automatic({ ...input, year: 2026 })).rejects.toThrow('Wybierz rok 2027');
  });
});
