// Dzienne wyceny kont OKI: wartość całego konta i jej skład (instrument albo gotówka w danej walucie).
import type { PrismaClient } from '@main/infrastructure/persistence/generated';

const today = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Warsaw' });
const OKI_DAILY_PREFIX = 'oki_daily_values_v1:';
const OKI_DAILY_KEEP = 800;
export type OkiSeries = Record<string, string>;

/** Seria wycen dziennych konta: { 'RRRR-MM-DD': grosze }. Null, gdy zapis jest uszkodzony — wtedy niczego nie nadpisujemy. */
export function parseOkiSeries(raw: string | null | undefined): OkiSeries | null {
  if (!raw) return {};
  try {
    const data = JSON.parse(raw) as unknown;
    if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
    const entries = Object.entries(data as Record<string, unknown>);
    return entries.every(([d, v]) => /^\d{4}-\d{2}-\d{2}$/.test(d) && typeof v === 'string' && /^-?\d+$/.test(v)) ? data as OkiSeries : null;
  } catch { return null; }
}

/**
 * Zapisuje dzisiejszą wycenę każdego OKI (osobny klucz na konto, żeby równoległe liczenie dla kilku osób
 * nie nadpisywało sobie zapisów) i zwraca serie. Uszkodzonej serii nie nadpisujemy — konto trafia do `corrupted`.
 */
export async function recordOkiDailyValues(prisma: Pick<PrismaClient, 'appSetting'>, rows: Array<{ accountId: string; valueMinor: string | null }>, day = today()): Promise<{ series: Record<string, OkiSeries>; corrupted: string[] }> {
  const series: Record<string, OkiSeries> = {}, corrupted: string[] = [];
  for (const r of rows) {
    const key = OKI_DAILY_PREFIX + r.accountId;
    const setting = await prisma.appSetting.findUnique({ where: { key } });
    const current = parseOkiSeries(setting?.value);
    if (current === null) { corrupted.push(r.accountId); series[r.accountId] = {}; continue; }
    let changed = false;
    if (r.valueMinor !== null && current[day] !== r.valueMinor) { current[day] = r.valueMinor; changed = true; }
    const dates = Object.keys(current).sort();
    for (const d of dates.slice(0, Math.max(0, dates.length - OKI_DAILY_KEEP))) { delete current[d]; changed = true; }
    if (changed) {
      const value = JSON.stringify(current);
      await prisma.appSetting.upsert({ where: { key }, create: { key, value }, update: { value, updatedAt: new Date() } });
    }
    series[r.accountId] = current;
  }
  return { series, corrupted };
}

const OKI_ASSETS_PREFIX = 'oki_daily_assets_v1:';
/** Skład konta w danym dniu: { 'RRRR-MM-DD': { klucz aktywa: grosze } }. */
export type OkiAssetSeries = Record<string, OkiSeries>;

export function parseOkiAssetSeries(raw: string | null | undefined): OkiAssetSeries | null {
  if (!raw) return {};
  try {
    const data = JSON.parse(raw) as unknown;
    if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
    const valid = Object.entries(data as Record<string, unknown>).every(([day, assets]) => /^\d{4}-\d{2}-\d{2}$/.test(day) && !!assets && typeof assets === 'object' && !Array.isArray(assets)
      && Object.values(assets as Record<string, unknown>).every(v => typeof v === 'string' && /^\d+$/.test(v)));
    return valid ? data as OkiAssetSeries : null;
  } catch { return null; }
}

/**
 * Zapisuje dzisiejszy skład kont, a nie gotowe grupy: gdy użytkownik później wskaże grupę instrumentu,
 * wcześniejsze dni roku policzą się od razu dobrze.
 */
export async function recordOkiDailyAssets(prisma: Pick<PrismaClient, 'appSetting'>, rows: Array<{ accountId: string; assets: OkiSeries | null }>, day = today()): Promise<Record<string, OkiAssetSeries>> {
  const out: Record<string, OkiAssetSeries> = {};
  for (const r of rows) {
    const key = OKI_ASSETS_PREFIX + r.accountId;
    const current = parseOkiAssetSeries((await prisma.appSetting.findUnique({ where: { key } }))?.value);
    if (current === null) { out[r.accountId] = {}; continue; }
    const before = JSON.stringify(current);
    if (r.assets !== null && Object.keys(r.assets).length) current[day] = r.assets;
    const dates = Object.keys(current).sort();
    for (const d of dates.slice(0, Math.max(0, dates.length - OKI_DAILY_KEEP))) delete current[d];
    const value = JSON.stringify(current);
    if (value !== before) await prisma.appSetting.upsert({ where: { key }, create: { key, value }, update: { value, updatedAt: new Date() } });
    out[r.accountId] = current;
  }
  return out;
}
