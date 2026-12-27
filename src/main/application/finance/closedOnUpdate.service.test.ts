import { describe, expect, it, vi } from 'vitest';
import { FinanceService } from './FinanceService';

const day = new Date('2026-12-01T10:00:00Z');
function demo(isActive: boolean) {
  const row = { id: 'konto-demo', name: 'Konto demo', institution: 'BANK DEMO', type: 'INVESTMENT', currency: 'PLN', brokerAccountKind: null, isActive, createdAt: day, updatedAt: day, deletedAt: null };
  const upsert = vi.fn(async (_args: { where: { key: string }; create: { key: string; value: string }; update: { value?: string } }) => ({}));
  const update = vi.fn(async ({ data }: { data: Record<string, unknown> }) => ({ ...row, ...data, taxMetadata: null }));
  const service = new FinanceService({ appSetting: { findUnique: vi.fn(async () => null), upsert, deleteMany: vi.fn(async () => ({})) }, account: { findUnique: vi.fn(async () => row), update } } as never);
  return { service, upsert, update };
}

describe('poprawka daty zamknięcia w edycji konta', () => {
  it('zapisuje podany dzień dla nieaktywnego konta', async () => {
    const { service, upsert } = demo(false);
    await service.updateAccount({ id: 'konto-demo', closedOn: '2026-05-14' });
    expect(upsert.mock.calls.map(([args]) => args).find((args) => args.update.value === '2026-05-14')?.where.key).toContain('konto-demo');
  });
  it('odrzuca datę dla aktywnego konta i niczego nie zapisuje', async () => {
    const { service, update } = demo(true);
    await expect(service.updateAccount({ id: 'konto-demo', closedOn: '2026-05-14' })).rejects.toThrow(/nieaktywnego/);
    expect(update).not.toHaveBeenCalled();
  });
});
