import { describe, expect, it } from 'vitest';
import { parseOkiSeries, recordOkiDailyValues } from './okiDailyValues';

function fakePrisma(initial: Record<string, string> = {}) {
  const store = new Map(Object.entries(initial));
  let writes = 0;
  const appSetting = {
    findUnique: async ({ where }: { where: { key: string } }) => (store.has(where.key) ? { key: where.key, value: store.get(where.key)! } : null),
    upsert: async ({ where, create }: { where: { key: string }; create: { value: string } }) => { writes++; store.set(where.key, create.value); return null; }
  };
  return { prisma: { appSetting } as never, store, writes: () => writes };
}

describe('OKI — zapis dziennych wycen', () => {
  it('zapisuje dzisiejszą wycenę osobno dla każdego konta i nie zapisuje bez zmian', async () => {
    const f = fakePrisma();
    await recordOkiDailyValues(f.prisma, [{ accountId: 'a', valueMinor: '100' }, { accountId: 'b', valueMinor: '200' }], '2027-03-01');
    expect(JSON.parse(f.store.get('oki_daily_values_v1:a')!)).toEqual({ '2027-03-01': '100' });
    expect(JSON.parse(f.store.get('oki_daily_values_v1:b')!)).toEqual({ '2027-03-01': '200' });
    await recordOkiDailyValues(f.prisma, [{ accountId: 'a', valueMinor: '100' }], '2027-03-01');
    expect(f.writes()).toBe(2);
  });

  it('dwa równoległe wywołania dla różnych osób nie gubią swoich wycen', async () => {
    const f = fakePrisma();
    await Promise.all([recordOkiDailyValues(f.prisma, [{ accountId: 'a', valueMinor: '1' }], '2027-03-01'), recordOkiDailyValues(f.prisma, [{ accountId: 'b', valueMinor: '2' }], '2027-03-01')]);
    expect(f.store.has('oki_daily_values_v1:a') && f.store.has('oki_daily_values_v1:b')).toBe(true);
  });

  it('uszkodzonego zapisu nie nadpisuje', async () => {
    const f = fakePrisma({ 'oki_daily_values_v1:a': '{"2027-01-01":"abc"}' });
    const r = await recordOkiDailyValues(f.prisma, [{ accountId: 'a', valueMinor: '100' }], '2027-03-01');
    expect(r.corrupted).toEqual(['a']);
    expect(f.store.get('oki_daily_values_v1:a')).toBe('{"2027-01-01":"abc"}');
    expect(parseOkiSeries('null')).toBeNull();
    expect(parseOkiSeries('[]')).toBeNull();
    expect(parseOkiSeries('{bad')).toBeNull();
  });

  it('trzyma najwyżej 800 ostatnich wycen', async () => {
    const old = Object.fromEntries(Array.from({ length: 805 }, (_, i) => [new Date(Date.UTC(2025, 0, 1 + i)).toISOString().slice(0, 10), '1']));
    const f = fakePrisma({ 'oki_daily_values_v1:a': JSON.stringify(old) });
    const r = await recordOkiDailyValues(f.prisma, [{ accountId: 'a', valueMinor: '5' }], '2027-06-01');
    expect(Object.keys(r.series.a!)).toHaveLength(800);
    expect(r.series.a!['2027-06-01']).toBe('5');
  });
});
