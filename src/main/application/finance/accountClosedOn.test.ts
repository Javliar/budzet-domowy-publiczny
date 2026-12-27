import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { correctClosedOn, readClosedOn, rememberClosedOn } from './accountClosedOn';

beforeEach(() => vi.useFakeTimers({ toFake: ['Date'] }).setSystemTime(new Date('2027-04-10T10:00:00Z')));
afterEach(() => vi.useRealTimers());

function db() {
  const store = new Map<string, string>();
  return {
    appSetting: {
      upsert: async ({ where, create, update }: any) => { store.set(where.key, store.has(where.key) ? update.value ?? store.get(where.key)! : create.value); },
      deleteMany: async ({ where }: any) => { store.delete(where.key); },
      findMany: async ({ where }: any) => [...store].filter(([key]) => where.key.in.includes(key)).map(([key, value]) => ({ key, value }))
    }
  } as any;
}
const account = (isActive: boolean, updatedAt = '2027-01-01T10:00:00Z') => ({ id: 'demo', isActive, updatedAt: new Date(updatedAt) });

describe('dzień zamknięcia konta', () => {
  it('późniejsza edycja zamkniętego konta nie przesuwa daty', async () => {
    const d = db();
    await rememberClosedOn(d, account(true), false);
    vi.setSystemTime(new Date('2028-03-05T10:00:00Z'));
    await rememberClosedOn(d, account(false, '2028-03-05T10:00:00Z'), false);
    expect((await readClosedOn(d, [account(false, '2028-03-05T10:00:00Z')])).get('demo')).toBe('2027-04-10');
  });
  it('konto zamknięte wcześniej bierze datę z updatedAt w czasie polskim i zapamiętuje ją przed edycją', async () => {
    const d = db(), old = account(false, '2026-12-31T23:30:00Z');
    expect((await readClosedOn(d, [old])).get('demo')).toBe('2027-01-01');
    await rememberClosedOn(d, old, false);
    expect((await readClosedOn(d, [account(false, '2028-03-05T10:00:00Z')])).get('demo')).toBe('2027-01-01');
  });
  it('data poprawiona ręcznie zastępuje dzień ostatniej edycji i zostaje po kolejnych edycjach', async () => {
    const d = db(), old = account(false, '2026-12-31T23:30:00Z');
    await rememberClosedOn(d, old, false);
    await correctClosedOn(d, 'demo', '2026-05-14');
    await rememberClosedOn(d, account(false, '2028-03-05T10:00:00Z'), false);
    expect((await readClosedOn(d, [account(false, '2028-03-05T10:00:00Z')])).get('demo')).toBe('2026-05-14');
  });
  it('odrzuca nieistniejącą datę i datę z przyszłości, przyjmuje dzisiejszą', async () => {
    const d = db();
    for (const wrong of ['2027-02-30', '14.05.2026', '']) await expect(correctClosedOn(d, 'demo', wrong)).rejects.toThrow(/poprawną datę/);
    await expect(correctClosedOn(d, 'demo', '2027-04-11')).rejects.toThrow(/przyszłości/);
    await correctClosedOn(d, 'demo', '2027-04-10');
    expect((await readClosedOn(d, [account(false)])).get('demo')).toBe('2027-04-10');
  });
  it('wznowienie konta kasuje datę', async () => {
    const d = db();
    await rememberClosedOn(d, account(true), false);
    await rememberClosedOn(d, account(false), true);
    expect((await readClosedOn(d, [account(false, '2027-06-01T10:00:00Z')])).get('demo')).toBe('2027-06-01');
  });
});
