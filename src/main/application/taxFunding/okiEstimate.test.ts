import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { okiEstimate } from './okiEstimate';
import { TaxFundingService } from './TaxFundingService';

beforeEach(() => vi.useFakeTimers({ toFake: ['Date'] }).setSystemTime(new Date('2027-12-31T10:00:00Z')));
afterEach(() => vi.useRealTimers());

const account = { id: 'a', name: 'OKI A', type: 'INVESTMENT', ownerId: 'p', isActive: true, taxTreatment: 'OKI', openingDate: '2027-01-01', closedOn: null };
const position = (instrumentId: string, amountMinor: string, instrumentType: 'STOCK' | 'ETF', ticker: string) => ({ accountId: 'a', status: 'OPEN', instrumentId, name: instrumentId, ticker, instrumentType, value: { amountMinor, currency: 'PLN' } });

function run(opts: { positions?: ReturnType<typeof position>[]; store?: Record<string, unknown>; ops?: object[]; instruments?: object[]; year?: number; cash?: string } = {}) {
  const store = new Map(Object.entries(opts.store ?? {}).map(([k, v]) => [k, typeof v === 'string' ? v : JSON.stringify(v)]));
  const positions = opts.positions ?? [];
  const value = positions.reduce((n, p) => n + BigInt(p.value.amountMinor), BigInt(opts.cash ?? '0'));
  const prisma = {
    appSetting: { findUnique: async ({ where }: { where: { key: string } }) => (store.has(where.key) ? { key: where.key, value: store.get(where.key)! } : null), upsert: async ({ where, create }: { where: { key: string }; create: { value: string } }) => { store.set(where.key, create.value); } },
    instrument: { findMany: async () => opts.instruments ?? [] },
    xtbCashOperation: { findMany: async () => opts.ops ?? [] }
  };
  const result = okiEstimate({ prisma: prisma as never, year: opts.year ?? 2027, personId: 'p', accounts: [account], rows: [{ accountId: 'a', name: 'OKI A', type: 'INVESTMENT', valueMinor: String(value) }], positions, xtbAccounts: opts.cash ? [{ accountId: 'a', cashBalance: { amountMinor: opts.cash, currency: 'PLN' } }] : [], toPln: (n, c) => (c === 'PLN' ? n : null) });
  return result.then(r => ({ oki: r!, store }));
}

describe('OKI — szacunek z podziałem na grupy aktywów', () => {
  it('akcje zagraniczne nie korzystają z kwoty wolnej', async () => {
    const { oki } = await run({ positions: [position('us', '5000000', 'STOCK', 'AAPL.US'), position('pl', '3000000', 'STOCK', 'PKO.PL')], cash: '1000000' });
    expect(oki.groups).toEqual({ savingsMinor: '0', qualifiedMinor: '4000000', excludedMinor: '5000000', unknownMinor: '0' });
    expect(oki.estimate!.taxMinor).toBe('42500');
    expect(oki.lowEstimate).toBeNull();
    expect(oki.warnings).toEqual([]);
  });

  it('ETF bez wskazania: ostrożna kwota, niższy wariant i ostrzeżenie; wskazanie to usuwa', async () => {
    const positions = [position('etf', '8000000', 'ETF', 'ETF.PL')];
    const { oki } = await run({ positions });
    expect([oki.estimate!.taxMinor, oki.lowEstimate!.taxMinor]).toEqual(['68000', '0']);
    expect(oki.warnings.join()).toContain('Wskaż poniżej');
    const chosen = (await run({ positions, store: { oki_asset_groups_v1: { etf: 'QUALIFIED' } } })).oki;
    expect(chosen).toMatchObject({ lowEstimate: null, warnings: [] });
    expect(chosen.assets[0]).toMatchObject({ group: 'QUALIFIED', source: 'USER' });
  });

  it('pamięta skład z wcześniejszych dni, także sprzedane już akcje', async () => {
    const { oki, store } = await run({
      cash: '3650000', instruments: [{ id: 'us', isin: 'US0378331005', ticker: 'AAPL.US', type: 'STOCK' }],
      store: { 'oki_daily_values_v1:a': { '2027-01-01': '3650000' }, 'oki_daily_assets_v1:a': { '2027-01-01': { us: '3650000' } } }
    });
    expect(oki.groups).toMatchObject({ excludedMinor: '3640000', qualifiedMinor: '10000' });
    expect(JSON.parse(store.get('oki_daily_assets_v1:a')!)['2027-12-31']).toEqual({ 'cash:PLN': '3650000' });
  });

  it('dolicza wpłatę wypłaconą tego samego dnia, bez przelewów między subkontami', async () => {
    const time = new Date('2027-05-05T10:00:00Z');
    const op = (type: string, amountMinor: bigint, comment = '') => ({ accountId: 'a', type, rawType: type, comment, amountMinor, time, currency: 'PLN' });
    const { oki } = await run({ cash: '1000000', ops: [op('DEPOSIT', 730000n), op('WITHDRAWAL', -365000n), op('DEPOSIT', 900000n, 'Subaccount transfer')] });
    expect(oki.averageMinor).toBe('1001000');
    expect(oki.note).toContain('tego samego dnia');
  });

  it('2028: bez stopy NBP nie ma podatku, po wpisaniu jest', async () => {
    vi.setSystemTime(new Date('2028-06-01T10:00:00Z'));
    const positions = [position('us', '10000000', 'STOCK', 'AAPL.US')];
    const without = (await run({ positions, year: 2028 })).oki;
    expect(without.estimate!.taxMinor).toBeNull();
    expect(without.warnings[0]).toContain('Podatku nie liczymy');
    const entered = (await run({ positions, year: 2028, store: { oki_year_params_v1: { 2028: { referenceRateBps: 400 } } } })).oki;
    expect(entered.estimate).toMatchObject({ rateBps: 76, taxMinor: '76000' });
  });

  it('od 2030 r. ostrzega o nieznanych kwotach wolnych, uszkodzonych ustawień nie używa', async () => {
    vi.setSystemTime(new Date('2030-06-01T10:00:00Z'));
    const { oki, store } = await run({ cash: '1000000', year: 2030, store: { oki_year_params_v1: '{zepsute' } });
    expect(oki.warnings.some(w => w.includes('kwoty wolne rosną'))).toBe(true);
    expect(oki.warnings.some(w => w.includes('uszkodzone'))).toBe(true);
    expect(store.get('oki_year_params_v1')).toBe('{zepsute');
  });
});

describe('OKI — zapis ustawień', () => {
  function service(initial: Record<string, string> = {}) {
    const store = new Map(Object.entries(initial));
    const appSetting = { findUnique: async ({ where }: { where: { key: string } }) => (store.has(where.key) ? { value: store.get(where.key)! } : null), upsert: async ({ where, create }: { where: { key: string }; create: { value: string } }) => { store.set(where.key, create.value); } };
    const prisma = { $transaction: async <T>(fn: (db: object) => Promise<T>) => fn({ appSetting }) };
    return { store, api: new TaxFundingService(prisma as never, {} as never) };
  }
  it('zapisuje i cofa wskazanie grupy, nie ruszając pozostałych', async () => {
    const { store, api } = service();
    await api.saveOkiAssetGroup('x', 'QUALIFIED');
    await api.saveOkiAssetGroup('y', 'EXCLUDED');
    await api.saveOkiAssetGroup('x', null);
    expect(JSON.parse(store.get('oki_asset_groups_v1')!)).toEqual({ y: 'EXCLUDED' });
  });
  it('stawki 2027 nie da się zmienić, a 2028 zapisuje', async () => {
    const { store, api } = service();
    const params = { officialRateBps: null, referenceRateBps: 400, exemptionMinor: null, savingsExemptionMinor: null };
    await expect(api.saveOkiYearParams(2027, params)).rejects.toThrow('określa ustawa');
    await api.saveOkiYearParams(2028, params);
    expect(JSON.parse(store.get('oki_year_params_v1')!)).toEqual({ 2028: params });
  });
  it('nie nadpisuje uszkodzonych ustawień', async () => {
    const { store, api } = service({ oki_asset_groups_v1: '{zepsute' });
    await expect(api.saveOkiAssetGroup('x', 'SAVINGS')).rejects.toThrow('uszkodzone');
    expect(store.get('oki_asset_groups_v1')).toBe('{zepsute');
  });
});
