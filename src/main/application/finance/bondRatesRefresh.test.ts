import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PrismaClient } from '@main/infrastructure/persistence/generated';
import { FinanceService } from './FinanceService';

const { published } = vi.hoisted(() => ({ published: vi.fn() }));
vi.mock('@main/infrastructure/market/treasuryBondRates', () => ({ publishedBondRates: published }));

type Period = { periodIndex: number; startDate: Date; endDate: Date; rateBps: number; isProjected: boolean };
const day = (iso: string): Date => new Date(`${iso}T12:00:00`);

/** COI kupione przez dawną wersję: „kapitalizowane” i stawka drugiego roku zgadnięta z marży. */
function legacyCoi(): { service: FinanceService; periods: Period[] } {
  const purchaseDate = day('2025-01-10');
  const periods: Period[] = [600, 725, 725, 725].map((rateBps, periodIndex) => ({ periodIndex, rateBps, isProjected: false, startDate: day(`${2025 + periodIndex}-01-10`), endDate: day(`${2026 + periodIndex}-01-10`) }));
  const row = { id: 'b', accountId: null, type: 'COI', seriesCode: 'COI0129', purchaseDate, maturityDate: day('2029-01-10'), nominalValueMinor: 10_000n, quantity: 10, firstPeriodRateBps: 600, marginBps: 125, indexation: 'CPI', interestHandling: 'CAPITALIZED', payoutFrequency: 'ANNUAL', earlyRedemptionFeeMinor: 0n, isRedeemed: false, redeemedAt: null };
  const prisma = {
    bond: { findMany: vi.fn(async () => [{ ...row, periods: [...periods] }]), findUnique: vi.fn(async () => ({ ...row, periods: [...periods] })), update: vi.fn(async () => row) },
    bondInterestPeriod: {
      findMany: vi.fn(async () => [...periods]),
      upsert: vi.fn(async ({ create }: { create: Period }) => { periods[create.periodIndex] = { ...create }; })
    },
    $transaction: vi.fn((work: Array<Promise<unknown>>) => Promise.all(work))
  };
  return { service: new FinanceService(prisma as unknown as PrismaClient), periods };
}

describe('stawki obligacji w FinanceService', () => {
  afterEach(() => { vi.useRealTimers(); });
  beforeEach(() => { vi.useFakeTimers({ now: day('2026-12-22'), toFake: ['Date'] }); published.mockReset(); });

  it('zastępuje zgadywane stawki ogłoszonymi', async () => {
    published.mockResolvedValue(new Map([['COI0129', [630, 400]]]));
    const { service, periods } = legacyCoi();
    vi.spyOn(service, 'listBondValuations').mockResolvedValue([]);
    await service.refreshBondRates();
    expect(periods.map((period) => [period.rateBps, period.isProjected])).toEqual([[630, false], [400, false], [400, true], [400, true]]);
  });

  it('bez internetu zgłasza błąd odświeżania, a zmiana liczby sztuk nie kasuje pobranych stawek', async () => {
    published.mockResolvedValue(new Map());
    const { service, periods } = legacyCoi();
    periods[1] = { ...periods[1]!, rateBps: 400 };
    await expect(service.refreshBondRates()).rejects.toThrow('dane.gov.pl');
    const valuation = await service.updateBond({ id: 'b', quantity: 10 });
    expect(periods[1]!.rateBps).toBe(400);
    expect(valuation).toMatchObject({ interestHandling: 'PAYOUT', currentRateBps: 400, paidInterest: { amountMinor: '6000' }, projectedRedemptionValue: { amountMinor: '104000' } });
  });
});
