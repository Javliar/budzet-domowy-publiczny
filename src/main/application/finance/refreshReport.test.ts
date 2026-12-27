import { describe, expect, it, vi } from 'vitest';
import type { PrismaClient } from '@main/infrastructure/persistence/generated';
import type { RefreshIssue } from '@shared/refresh/refreshIssues';
import { FinanceService } from './FinanceService';

const { published } = vi.hoisted(() => ({ published: vi.fn() }));
vi.mock('@main/infrastructure/market/treasuryBondRates', () => ({ publishedBondRates: published }));

// Dane wyłącznie demonstracyjne.
function service(bonds: unknown[] = []): { finance: FinanceService; settings: Map<string, string> } {
  const settings = new Map<string, string>();
  const prisma = {
    bond: { findMany: vi.fn(async () => bonds) }, instrument: { findMany: vi.fn(async () => []) },
    appSetting: {
      findUnique: vi.fn(async ({ where }: { where: { key: string } }) => settings.has(where.key) ? { key: where.key, value: settings.get(where.key) } : null),
      upsert: vi.fn(async ({ create }: { create: { key: string; value: string } }) => { settings.set(create.key, create.value); })
    }
  };
  return { finance: new FinanceService(prisma as unknown as PrismaClient), settings };
}

describe('przyczyny niepełnego odświeżenia', () => {
  it('bez obligacji niedostępne dane.gov.pl nie psuje odświeżania', async () => {
    published.mockResolvedValue(new Map());
    const { finance } = service();
    vi.spyOn(finance, 'listBondValuations').mockResolvedValue([]);
    await expect(finance.refreshBondRates()).resolves.toEqual([]);
    expect(published).not.toHaveBeenCalled();
  });

  it('ostatni raport przetrwa ponowne uruchomienie, a uszkodzony jest pomijany', async () => {
    const { finance, settings } = service();
    expect(await finance.lastRefreshReport()).toBeNull();
    const issues: RefreshIssue[] = [{ area: 'PRICE', subject: 'DEMX.WA', reason: 'Powód', fix: 'Naprawa', expected: false }];
    await finance.saveRefreshReport({ completedAt: '2026-12-24T10:00:00.000Z', issues });
    expect(await finance.lastRefreshReport()).toEqual({ completedAt: '2026-12-24T10:00:00.000Z', issues });
    for (const key of settings.keys()) settings.set(key, '{uszkodzony');
    expect(await finance.lastRefreshReport()).toBeNull();
  });
});
