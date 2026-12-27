import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DashboardSettingsDto } from '@shared/types/dto';
import { FinanceService } from './FinanceService';

type Deps = ConstructorParameters<typeof FinanceService>[0];
type Tx = { bookingDate: Date; amountMinor: bigint };
type DateWhere = { gte?: Date; lte?: Date };

const tx = (day: string, amountMinor: bigint): Tx => ({ bookingDate: new Date(`${day}T00:00:00.000Z`), amountMinor });

/** Pulpit na danych demo: baza oddaje tylko operacje z zakresu dat, o który pyta usługa. */
async function dashboardSeries(settings: Partial<DashboardSettingsDto>, rows: Tx[]) {
  const prisma = {
    account: { findMany: async () => [{ id: 'demo' }] },
    appSetting: { findUnique: async ({ where }: { where: { key: string } }) => where.key.includes('dashboard') ? { value: JSON.stringify(settings) } : null },
    transaction: {
      groupBy: async () => [{ currency: 'PLN', _sum: { amountMinor: rows.reduce((sum, row) => sum + row.amountMinor, 0n) } }],
      findMany: async ({ where }: { where: { bookingDate: DateWhere } }) => rows
        .filter(({ bookingDate }) => (!where.bookingDate.gte || bookingDate >= where.bookingDate.gte) && (!where.bookingDate.lte || bookingDate <= where.bookingDate.lte))
        .map((row) => ({ ...row, amountBaseMinor: row.amountMinor, currency: 'PLN', categoryId: null, category: null }))
    }
  };
  const service = new FinanceService(prisma as unknown as Deps);
  vi.spyOn(service, 'portfolioSummary').mockResolvedValue({ positions: [], xtbAccounts: [], fxRatesPln: [{ currency: 'PLN', rate: 1 }] } as unknown as Awaited<ReturnType<FinanceService['portfolioSummary']>>);
  vi.spyOn(service, 'listBondValuations').mockResolvedValue([]);
  vi.spyOn(service, 'listBankDeposits').mockResolvedValue([]);
  return (await service.dashboard()).monthlySeries;
}

async function nextPayment(row: { frequency: 'MONTHLY' | 'YEARLY'; dayOfMonth: number; monthOfYear?: number }) {
  const base = { id: 'p', accountId: 'demo', name: 'Demo', amountMinor: '-1000', currency: 'PLN', categoryId: null, isActive: true, createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' };
  const service = new FinanceService({ appSetting: { findUnique: async () => ({ value: JSON.stringify([{ ...base, ...row }]) }) } } as unknown as Deps);
  const [payment] = await service.listRecurringPayments();
  return { on: payment!.nextPaymentDate.slice(0, 10), days: payment!.daysUntilNextPayment };
}

afterEach(() => { vi.useRealTimers(); });
const at = (instant: string) => vi.useFakeTimers({ now: new Date(instant), toFake: ['Date'] });

describe('przełom roku', () => {
  it('1 stycznia o 00:30 ostatnie 3 miesiące kończą się styczniem', async () => {
    at('2026-12-31T23:30:00Z');
    const series = await dashboardSeries({ mode: 'LAST_MONTHS', months: 3 }, []);
    expect(series.map((row) => row.month)).toEqual(['2026-11', '2026-12', '2027-01']);
  });

  it('płatność z 31 grudnia po północy przechodzi na następny termin, a dzisiejsza ma 0 dni', async () => {
    at('2026-12-31T23:30:00Z');
    expect(await nextPayment({ frequency: 'MONTHLY', dayOfMonth: 31 })).toEqual({ on: '2027-01-31', days: 30 });
    expect(await nextPayment({ frequency: 'YEARLY', monthOfYear: 12, dayOfMonth: 31 })).toEqual({ on: '2027-12-31', days: 364 });
    expect(await nextPayment({ frequency: 'MONTHLY', dayOfMonth: 1 })).toEqual({ on: '2027-01-01', days: 0 });
  });

  it('zakres za cały 2026 oglądany w marcu 2027 nie gubi miesięcy i liczy majątek z późniejszych przepływów', async () => {
    at('2027-03-10T11:00:00Z');
    const rows = [tx('2026-01-15', 1000n), tx('2026-12-31', 200n), tx('2027-02-05', 30n)];
    const series = await dashboardSeries({ mode: 'RANGE', dateFrom: '2026-01-01', dateTo: '2026-12-31' }, rows);
    const month = (key: string) => series.find((row) => row.month === key);
    expect(series[0]?.month).toBe('2026-01');
    expect(series).toHaveLength(15);
    expect(month('2026-01')).toMatchObject({ incomeMinor: '1000', netWorthMinor: '1000' });
    expect(month('2026-12')).toMatchObject({ incomeMinor: '200', netWorthMinor: '1200' });
    expect(month('2027-02')).toMatchObject({ incomeMinor: '0', netWorthMinor: '1230' });
  });

  it('zakres bez daty początkowej obejmuje pełną liczbę miesięcy przed datą końcową', async () => {
    at('2027-03-10T11:00:00Z');
    const series = await dashboardSeries({ mode: 'RANGE', months: 12, dateFrom: null, dateTo: '2026-12-31' }, []);
    expect(series[0]?.month).toBe('2026-01');
  });
});
