// Dzień zamknięcia (dezaktywacji) konta, potrzebny podatkom. Trzymamy go w ustawieniach, bo `updatedAt`
// przesuwa się przy każdej edycji konta. Konta zamknięte wcześniej nie mają zapisu — dla nich zostaje `updatedAt`.
import type { PrismaClient } from '@main/infrastructure/persistence/generated';

const PREFIX = 'account_closed_on_v1:';
type SettingsDb = Pick<PrismaClient, 'appSetting'>;
const warsawDay = (date: Date): string => date.toLocaleDateString('sv-SE', { timeZone: 'Europe/Warsaw' });

/** Wywołaj PRZED zapisem konta. `nextActive` — stan po zapisie. */
export async function rememberClosedOn(db: SettingsDb, account: { id: string; isActive: boolean; updatedAt: Date }, nextActive: boolean): Promise<void> {
  const key = PREFIX + account.id;
  if (nextActive) {
    if (!account.isActive) await db.appSetting.deleteMany({ where: { key } });
    return;
  }
  // Pusty `update`: raz zapisany dzień zostaje.
  await db.appSetting.upsert({ where: { key }, create: { key, value: warsawDay(account.isActive ? new Date() : account.updatedAt) }, update: {} });
}

/** Data podana ręcznie: program nie zna prawdziwego dnia zamknięcia kont zamkniętych, zanim zaczął go zapisywać. */
export async function correctClosedOn(db: SettingsDb, accountId: string, closedOn: string, today: string = warsawDay(new Date())): Promise<void> {
  const parsed = /^\d{4}-\d{2}-\d{2}$/.test(closedOn) ? new Date(`${closedOn}T00:00:00Z`) : null;
  if (!parsed || Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== closedOn) throw new Error('Podaj poprawną datę zamknięcia konta.');
  if (closedOn > today) throw new Error('Data zamknięcia konta nie może być z przyszłości.');
  const key = PREFIX + accountId;
  await db.appSetting.upsert({ where: { key }, create: { key, value: closedOn }, update: { value: closedOn } });
}

export async function readClosedOn(db: SettingsDb, accounts: ReadonlyArray<{ id: string; isActive: boolean; updatedAt: Date }>): Promise<Map<string, string>> {
  const closed = accounts.filter((a) => !a.isActive);
  if (!closed.length) return new Map();
  const rows = await db.appSetting.findMany({ where: { key: { in: closed.map((a) => PREFIX + a.id) } } });
  const saved = new Map(rows.map((r) => [r.key.slice(PREFIX.length), r.value]));
  return new Map(closed.map((a) => [a.id, saved.get(a.id) ?? warsawDay(a.updatedAt)]));
}
