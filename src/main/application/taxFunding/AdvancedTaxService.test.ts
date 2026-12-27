import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AdvancedTaxService } from './AdvancedTaxService';
import { defaultAccountEvidence, emptyAdvanced } from '@shared/taxAdvanced';
import { annualDefaults } from '@shared/taxPlanning';
import { calculateHouseholdPIT } from './pitEngine';
const personId = '11111111-1111-4111-8111-111111111111';
beforeEach(() => vi.useFakeTimers({ toFake: ['Date'] }).setSystemTime(new Date('2026-11-01T10:00:00Z')));
afterEach(() => vi.useRealTimers());
async function fixture(treatment = 'STANDARD') {
  const store = new Map<string, string>();
  const person = { id: personId, name: 'Osoba', birthDate: '1980-01-01', taxResidence: 'PL' };
  const account = { id: 'a', name: 'Broker', type: 'INVESTMENT', currency: 'PLN', taxTreatment: treatment, ownerId: personId, openingDate: '2020-01-01' };
  const row = { id: 'trade', accountId: 'a', instrumentId: 'i', instrument: { name: 'Akcja', ticker: 'ABC', type: 'STOCK' }, side: 'BUY', quantity: '10', priceMinor: 10000n, commissionMinor: 0n, taxMinor: 0n, currency: 'PLN', executedAt: new Date('2026-01-02T10:00:00Z') };
  const settings = { ...annualDefaults(personId, 2026), incomeComplete: true, scopeConfirmed: true, domesticScaleConfirmed: true, exclusionsConfirmed: true };
  const income = { id: 'salary', personId, sourceType: 'EMPLOYMENT', receivedOn: '2026-01-15', revenueMinor: '12000000', costsMinor: '0', socialMinor: '0', advancesMinor: '0', evidence: 'DOCUMENT', taxYear: 2026 };
  const data = { people: [person], accounts: [account], incomes: [income], household: null };
  const source = { id: treatment === 'STANDARD' ? 'position:p' : 'pension:a', accountId: 'a', label: 'Źródło', kind: treatment === 'STANDARD' ? 'POSITION' : 'PENSION', valueMinor: treatment === 'IKZE' ? '1000000' : '120000', priceDate: '2026-11-01T09:00:00Z', source: 'Test', warnings: [] };
  const db = { appSetting: { findUnique: vi.fn(async ({ where }: any) => store.has(where.key) ? { value: store.get(where.key) } : null), upsert: vi.fn(async ({ create }: any) => { store.set(create.key, create.value); return create; }) }, trade: { findMany: vi.fn(async () => [row]) }, xtbCashOperation: { findMany: vi.fn(async (): Promise<any[]> => []) }, position: { findMany: vi.fn(async () => [{ id: 'p', accountId: 'a', instrumentId: 'i', quantity: '10' }]) } };
  const parent = { overview: vi.fn(async () => data), fundingSources: vi.fn(async () => ({ capturedAt: '2026-11-01T10:00:00Z', sources: [source], fxRatesPln: [], fx: null })), taxReport: vi.fn(async () => ({ ...calculateHouseholdPIT({ year: 2026, people: [person], incomes: [income], household: null, settings: [settings] }), settings: [settings] })) };
  const service = new AdvancedTaxService(db as any, parent as any);
  const evidence = { ...defaultAccountEvidence('a'), ownerId: personId, taxTreatment: treatment as 'STANDARD' | 'IKE' | 'IKZE', complete: true, fifoConfirmed: true, noCorporateActions: true, supportedInstruments: true, pensionHistoryConfirmed: true, noPpeTransfers: true, institutionTermsConfirmed: true, availableOn: '2026-11-05', feesMinor: treatment === 'IKZE' ? '0' : '1000', pensionBasisMinor: '100000' };
  const prepared = await service.prepareTrade(2026, 'trade', '2026-01-02', '2026-01-02', 0);
  const state = { ...emptyAdvanced(2026), accounts: [evidence], trades: [{ ...prepared, confirmed: true }], annualCapitalComplete: true, noOtherCapitalIncome: true, capitalConfirmations: [{ personId, complete: true, noOther: true }] };
  await service.save(state);
  const input = { year: 2026, personId, neededOn: '2026-11-20', targetMinor: treatment === 'IKZE' ? '500000' : '100000', reserveMinor: '1000', selectedSourceIds: [source.id], settlement: 'INDIVIDUAL' as const };
  return { service, db, parent, data, account, person, row, state, input, source, settings, income };
}
describe('Integracja podatków i automatycznego finansowania', () => {
  it('panel portfela używa potwierdzonych partii i nie zapisuje symulacji', async () => {
    const f = await fixture();
    f.db.position.findMany.mockResolvedValue([{ id: 'p', accountId: 'a', instrumentId: 'i', quantity: '10', instrument: f.row.instrument }] as any);
    const writes = f.db.appSetting.upsert.mock.calls.length;
    (f.source.warnings as string[]).push('Cena sprzedaży jest założeniem. Podatkowy koszt partii nie jest równy automatycznie średniej cenie zakupu.');
    const r = await f.service.portfolioPreview(2026, personId, ['a'], [{ id: 'a:i', quantity: '5', feesMinor: '1000' }]);
    expect(r.complete).toBe(true); expect(r.options[0]!.quantity).toBe('10');
    expect(r.simulation?.extraGainMinor).toBe('9000'); expect(r.simulation?.taxAfterMinor).toBe('1700');
    expect(f.db.appSetting.upsert.mock.calls.length).toBe(writes);
  });
  it('przygotowanie z importu: daty i kolejność z historii brokera, bez nadpisania ręcznie potwierdzonych', async () => {
    const f = await fixture();
    const sell = { ...f.row, id: 'sell', side: 'SELL', quantity: '4', priceMinor: 15000n, executedAt: new Date('2026-03-02T14:00:00Z') };
    f.db.trade.findMany.mockResolvedValue([f.row, sell] as any);
    const result = await f.service.prepareImportedTrades(2026, personId);
    expect(result).toMatchObject({ prepared: 1, kept: 1, skipped: [], total: 2 });
    const report = await f.service.report(2026, personId);
    // sprzedaż 4 × 150 zł = 600 zł, koszt 4 × 100 zł = 400 zł → dochód 200 zł, podatek 19% = 38 zł
    expect(report.report.sales).toHaveLength(1);
    expect(report.report.sales[0]).toMatchObject({ date: '2026-03-02', revenueMinor: '60000', costMinor: '40000', gainMinor: '20000' });
    expect(report.report.taxMinor).toBe('3800');
  });
  it('wyliczenie wstępne: liczy niepotwierdzone sprzedaże z importu bez zapisu i podaje powód pominięcia', async () => {
    const f = await fixture();
    const sell = { ...f.row, id: 'sell', side: 'SELL', quantity: '4', priceMinor: 15000n, executedAt: new Date('2026-03-02T14:00:00Z') };
    const orphan = { ...f.row, id: 'orphan', instrumentId: 'x', instrument: { name: 'Bonus', ticker: 'BNS', type: 'STOCK' }, side: 'SELL', quantity: '1', executedAt: new Date('2026-04-02T14:00:00Z') };
    f.db.trade.findMany.mockResolvedValue([f.row, sell, orphan] as any);
    const before = (await f.service.report(2026, personId)).report.sales.length;
    const writes = f.db.appSetting.upsert.mock.calls.length;
    const p = await f.service.yearSalesPreview(2026, personId);
    expect(before).toBe(0);
    expect(p.unconfirmed).toBe(2);
    expect(p.sales.find(s => s.id === 'sell')).toMatchObject({ accountId: 'a', gainMinor: '20000' });
    expect(f.db.appSetting.upsert.mock.calls.length).toBe(writes);
    expect(p.yearSellCount).toBe(2);
  });
  it('panel portfela nie przyjmuje IKE/IKZE ani cudzych kont', async () => {
    const f = await fixture('IKE');
    await expect(f.service.portfolioPreview(2026, personId, ['a'])).rejects.toThrow('IKE');
    await expect(f.service.portfolioPreview(2026, personId, ['nieistniejące'])).rejects.toThrow('rachunki');
  });
  it('podgląd kont nie zmniejsza rocznego podatku osoby', async () => {
    const f = await fixture();
    const baseline = await f.service.report(2026, personId);
    vi.spyOn(f.service, 'report').mockResolvedValue({ ...baseline, data: { ...baseline.data, accounts: [f.account, { ...f.account, id: 'b', name: 'Drugi broker' }] }, trades: [...baseline.trades, { ...baseline.trades[0]!, id: 'sale-a' }, { ...baseline.trades[0]!, id: 'sale-b', accountId: 'b' }], report: { ...baseline.report, taxMinor: '5700', gainMinor: '30000', sales: [{ id: 'sale-a', date: '2026-01-03', label: 'A', revenueMinor: '20000', costMinor: '10000', gainMinor: '10000', matches: [] }, { id: 'sale-b', date: '2026-01-04', label: 'B', revenueMinor: '30000', costMinor: '10000', gainMinor: '20000', matches: [] }] } } as any);
    f.db.position.findMany.mockResolvedValue([]);
    const r = await f.service.portfolioPreview(2026, personId, ['a']);
    expect(r.totals.gainMinor).toBe('10000'); expect(r.sales).toHaveLength(1);
    expect(r.annual.taxMinor).toBe('5700'); expect(r.annual.gainMinor).toBe('30000');
    expect(r.selectedAccountCount).toBe(1); expect(r.allAccountCount).toBe(2);
  });
  it('podgląd konta uwzględnia kwoty roku wpisane ręcznie (np. z PIT-8C)', async () => {
    const f = await fixture();
    const baseline = await f.service.report(2026, personId);
    vi.spyOn(f.service, 'report').mockResolvedValue({ ...baseline, data: { ...baseline.data, accounts: [f.account, { ...f.account, id: 'b', name: 'Drugi broker' }] }, trades: [], report: { ...baseline.report, sales: [{ id: 'override:a', accountId: 'a', date: '2026-12-31', label: 'A: kwoty roku wpisane ręcznie', revenueMinor: '50000', costMinor: '20000', gainMinor: '30000', matches: [] }, { id: 'override:b', accountId: 'b', date: '2026-12-31', label: 'B', revenueMinor: '10000', costMinor: '0', gainMinor: '10000', matches: [] }] } } as any);
    f.db.position.findMany.mockResolvedValue([]);
    const r = await f.service.portfolioPreview(2026, personId, ['a']);
    expect(r.sales.map(s => s.id)).toEqual(['override:a']);
    expect(r.totals).toEqual({ revenueMinor: '50000', costsMinor: '20000', gainMinor: '30000' });
  });
  it('panel blokuje przeterminowane ceny i niespójne ilości', async () => {
    const f = await fixture();
    f.db.position.findMany.mockResolvedValue([{ id: 'p', accountId: 'a', instrumentId: 'i', quantity: '10', instrument: f.row.instrument }] as any);
    f.source.priceDate = '2026-01-01T10:00:00Z';
    expect((await f.service.portfolioPreview(2026, personId, [])).options[0]!.valueMinor).toBeNull();
    f.source.priceDate = '2026-11-01T09:00:00Z';
    f.db.position.findMany.mockResolvedValue([{ id: 'p', accountId: 'a', instrumentId: 'i', quantity: '11', instrument: f.row.instrument }] as any);
    expect((await f.service.portfolioPreview(2026, personId, [])).options[0]!.reason).toContain('Ilość');
  });
  it('sprzedaż: używa pozostałych partii, prowizji i przyrostu rocznego PIT-38', async () => {
    const f = await fixture(); const result = await f.service.automatic(f.input);
    expect(result.blocked).toEqual([]); expect(result.variants.every(v => v.enough)).toBe(true);
    expect(result.variants[0]!.taxLaterMinor).toBe('3600'); expect(result.variants[0]!.netAfterTaxReserveMinor).toBe('115400');
  });
  it('IKE: podatek od przyrostu wartości, nie od pełnej kwoty zwrotu', async () => {
    const f = await fixture('IKE'); const r = await f.service.automatic(f.input);
    expect(r.blocked).toEqual([]); expect(r.candidates[0]!.withheldTaxMinor).toBe('3800'); expect(r.variants[0]!.taxLaterMinor).toBe('0'); expect(r.variants[0]!.enough).toBe(true);
  });
  it('IKZE: przyrost skali po zwrocie ponad próg, nie stałe 19% wpływu', async () => {
    const f = await fixture('IKZE'); const r = await f.service.automatic(f.input);
    expect(r.blocked).toEqual([]); expect(r.variants[0]!.taxLaterMinor).toBe('320000'); expect(r.variants[0]!.netAfterTaxReserveMinor).toBe('680000');
  });
  it('zmiana prowizji po potwierdzeniu unieważnia dokumentację transakcji', async () => {
    const f = await fixture(); f.row.commissionMinor = 100n;
    const r = await f.service.automatic(f.input); expect(r.candidates).toEqual([]); expect(r.variants.every(v => !v.enough)).toBe(true);
  });
  it('zmiana właściciela albo rodzaju konta nie przenosi potwierdzeń historii', async () => {
    const f = await fixture('IKE'); f.account.taxTreatment = 'IKZE';
    const r = await f.service.automatic(f.input); expect(r.blocked[0]!.reasons.join(' ')).toContain('zmienił');
  });
  it('sprzedaż bez bazowego PIT skali i ryzyko daniny nie stają się podatkiem zero', async () => {
    const f = await fixture(); f.settings.incomeComplete = false;
    const r = await f.service.automatic(f.input); expect(r.variants.every(v => v.taxLaterMinor === null && !v.enough)).toBe(true);
    f.settings.incomeComplete = true; f.income.revenueMinor = '100000000';
    const large = await f.service.automatic(f.input); expect(large.variants[0]!.errors.join(' ')).toContain('solidarnościowej');
  });
  it('nie używa cen z przyszłości i środków dostępnych dopiero w dniu wydatku', async () => {
    const f = await fixture(); f.source.priceDate = '2026-11-02T10:00:00Z';
    expect((await f.service.automatic(f.input)).candidates).toEqual([]);
    f.source.priceDate = '2026-11-01T09:00:00Z'; f.state.accounts[0]!.availableOn = f.input.neededOn; await f.service.save(f.state);
    expect((await f.service.automatic(f.input)).candidates).toEqual([]);
  });
  it('nie zamienia obcej rezydencji w standardowe polskie rozliczenie', async () => {
    const f = await fixture(); f.person.taxResidence = 'OTHER'; expect((await f.service.report(2026, personId)).report.taxMinor).toBeNull();
  });
});
