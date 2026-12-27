import { describe, expect, it, vi } from 'vitest';
import { FinanceService } from './FinanceService';
import { ACCOUNT_OWNER_NONE } from '@shared/accountOwnership';

// Atrapa Prisma z danymi demonstracyjnymi: jedno gospodarstwo, dwie fikcyjne osoby.
const DEMO_PEOPLE = [{ id: 'osoba-demo-a', name: 'Osoba A (demo)' }, { id: 'osoba-demo-b', name: 'Osoba B (demo)' }];
const now = new Date('2026-12-01T10:00:00Z');

function demoPrisma(account: Record<string, unknown> = {}) {
  const row = { id: 'konto-demo', name: 'Konto demo', institution: 'BANK DEMO', type: 'SAVINGS', currency: 'PLN', brokerAccountKind: null, isActive: true, createdAt: now, updatedAt: now, deletedAt: null, ...account };
  const prisma = {
    appSetting: { findUnique: vi.fn(async () => null), upsert: vi.fn(async () => ({})), findMany: vi.fn(async () => [{ key: 'tax_person_role_v1_osoba-demo-b', value: 'CHILD' }, { key: 'tax_person_role_v1_osoba-demo-a', value: 'XYZ' }]) },
    taxAccountMetadata: { groupBy: vi.fn(async () => [{ ownerId: 'osoba-demo-a', _count: { _all: 2 } }]) },
    taxPerson: {
      findFirst: vi.fn(async ({ where }: { where: { id: string; householdId: string } }) => DEMO_PEOPLE.find((p) => p.id === where.id && where.householdId === 'household') ?? null),
      findMany: vi.fn(async (_args: { where: Record<string, unknown> }) => DEMO_PEOPLE)
    },
    account: {
      findUnique: vi.fn(async () => row),
      update: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const meta = data.taxMetadata as { upsert?: { create: Record<string, unknown> } } | undefined;
        return { ...row, ...data, taxMetadata: meta?.upsert ? { taxTreatment: 'UNKNOWN', ownerId: null, ...meta.upsert.create } : null };
      }),
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => ({ ...data, taxMetadata: (data.taxMetadata as { create: Record<string, unknown> }).create, deletedAt: null }))
    },
    transaction: { findMany: vi.fn(async (_args: { where: Record<string, unknown> }): Promise<never> => { throw new Error('STOP'); }) },
    monthlyBudget: { findMany: vi.fn(async () => []) }
  };
  return prisma;
}

describe('właściciel konta (FinanceService)', () => {
  it('zapisuje właściciela w metadanych podatkowych i zwraca go w DTO', async () => {
    const prisma = demoPrisma();
    const service = new FinanceService(prisma as never);
    const result = await service.updateAccount({ id: 'konto-demo', ownerId: 'osoba-demo-a' });
    const data = prisma.account.update.mock.calls[0]![0].data as { taxMetadata: { upsert: { create: Record<string, unknown>; update: Record<string, unknown> } } };
    expect(data.taxMetadata.upsert.update).toEqual({ ownerId: 'osoba-demo-a' });
    expect(data.taxMetadata.upsert.create).toEqual({ taxTreatment: 'UNKNOWN', ownerId: 'osoba-demo-a' });
    expect(result.ownerId).toBe('osoba-demo-a');
  });

  it('przy samym właścicielu nie gubi IKE zapisanego jako rodzaj rachunku maklerskiego', async () => {
    const prisma = demoPrisma({ type: 'INVESTMENT', brokerAccountKind: 'IKE' });
    const service = new FinanceService(prisma as never);
    await service.updateAccount({ id: 'konto-demo', ownerId: 'osoba-demo-b' });
    const data = prisma.account.update.mock.calls[0]![0].data as { taxMetadata: { upsert: { create: Record<string, unknown> } } };
    expect(data.taxMetadata.upsert.create).toEqual({ taxTreatment: 'IKE', ownerId: 'osoba-demo-b' });
  });

  it('null odpina właściciela, a brak pola niczego nie zmienia', async () => {
    const prisma = demoPrisma();
    const service = new FinanceService(prisma as never);
    await service.updateAccount({ id: 'konto-demo', ownerId: null });
    expect((prisma.account.update.mock.calls[0]![0].data as { taxMetadata: { upsert: { update: unknown } } }).taxMetadata.upsert.update).toEqual({ ownerId: null });
    await service.updateAccount({ id: 'konto-demo', name: 'Nowa nazwa demo' });
    expect((prisma.account.update.mock.calls[1]![0].data as Record<string, unknown>).taxMetadata).toBeUndefined();
  });

  it('odrzuca osobę spoza gospodarstwa i nic nie zapisuje', async () => {
    const prisma = demoPrisma();
    const service = new FinanceService(prisma as never);
    await expect(service.updateAccount({ id: 'konto-demo', ownerId: 'osoba-obca' })).rejects.toThrow(/gospodarstwa/);
    expect(prisma.account.update).not.toHaveBeenCalled();
  });

  it('zapisuje rodzaj podatkowy i właściciela razem', async () => {
    const prisma = demoPrisma();
    const service = new FinanceService(prisma as never);
    const result = await service.updateAccount({ id: 'konto-demo', taxTreatment: 'IKZE', ownerId: 'osoba-demo-a' });
    const data = prisma.account.update.mock.calls[0]![0].data as { brokerAccountKind: unknown; taxMetadata: { upsert: { update: unknown } } };
    expect(data.taxMetadata.upsert.update).toEqual({ taxTreatment: 'IKZE', ownerId: 'osoba-demo-a' });
    expect(result.taxTreatment).toBe('IKZE');
  });

  it('nowy rachunek inwestycyjny dostaje rodzaj podatkowy i właściciela od razu', async () => {
    const prisma = demoPrisma();
    const service = new FinanceService(prisma as never);
    const result = await service.createBrokerAccount({ name: 'IKE demo', institution: 'dom maklerski demo', currency: 'PLN', taxTreatment: 'IKE', ownerId: 'osoba-demo-b' });
    const data = prisma.account.create.mock.calls[0]![0].data as { brokerAccountKind: unknown; taxMetadata: { create: unknown } };
    expect(data.taxMetadata.create).toEqual({ taxTreatment: 'IKE', ownerId: 'osoba-demo-b' });
    expect(data.brokerAccountKind).toBe('IKE');
    expect(result).toMatchObject({ taxTreatment: 'IKE', ownerId: 'osoba-demo-b', brokerAccountKind: 'IKE' });
  });

  it('sprawdza rodzaj i właściciela nowego zwykłego konta przed jego utworzeniem', async () => {
    const service = new FinanceService(demoPrisma() as never);
    await expect(service.validateNewAccountTaxInfo({ type: 'SAVINGS', taxTreatment: 'IKE', ownerId: 'osoba-demo-a' })).resolves.toBeUndefined();
    await expect(service.validateNewAccountTaxInfo({ type: 'CHECKING', taxTreatment: 'IKE' })).rejects.toThrow(/IKE/);
    await expect(service.validateNewAccountTaxInfo({ type: 'SAVINGS', ownerId: 'osoba-obca' })).rejects.toThrow(/gospodarstwa/);
  });

  it('lista właścicieli to osoby z gospodarstwa', async () => {
    const prisma = demoPrisma();
    const owners = await new FinanceService(prisma as never).listAccountOwners();
    expect(owners).toEqual([
      { ...DEMO_PEOPLE[0], role: 'ADULT', accountCount: 2 },
      { ...DEMO_PEOPLE[1], role: 'CHILD', accountCount: 0 }
    ]);
    expect(prisma.taxPerson.findMany.mock.calls[0]![0]).toMatchObject({ where: { householdId: 'household' } });
    // Liczy tylko konta nieusunięte z przypisaną osobą; nieznana rola → dorosły.
    expect((prisma.taxAccountMetadata.groupBy.mock.calls as unknown as Array<[Record<string, unknown>]>)[0]![0]).toMatchObject({ by: ['ownerId'], where: { ownerId: { not: null }, account: { deletedAt: null } } });
  });
});

describe('filtr właściciela w raportach (FinanceService)', () => {
  const reportWhere = async (ownerId?: string | null) => {
    const prisma = demoPrisma();
    await new FinanceService(prisma as never).report({ ownerId, year: 2026 }).catch(() => undefined);
    return prisma.transaction.findMany.mock.calls[0]![0].where as Record<string, unknown>;
  };

  it('raport bez filtra zostawia tylko domyślny zakres (bez usuniętych kont)', async () => {
    expect((await reportWhere(null)).account).toEqual({ deletedAt: null });
  });

  it('raport dla osoby bierze tylko transakcje z jej kont', async () => {
    expect((await reportWhere('osoba-demo-a')).account).toEqual({ deletedAt: null, taxMetadata: { is: { ownerId: 'osoba-demo-a' } } });
  });

  it('raport „bez właściciela” bierze konta bez przypisanej osoby', async () => {
    expect((await reportWhere(ACCOUNT_OWNER_NONE)).account).toEqual({ deletedAt: null, OR: [{ taxMetadata: { is: null } }, { taxMetadata: { is: { ownerId: null } } }] });
  });

  it('raport budżetów też filtruje transakcje po właścicielu', async () => {
    const prisma = demoPrisma();
    await new FinanceService(prisma as never).budgetReport({ ownerId: 'osoba-demo-b', year: 2026 }).catch(() => undefined);
    const where = prisma.transaction.findMany.mock.calls[0]?.[0]?.where as Record<string, unknown> | undefined;
    expect(where?.account).toEqual({ deletedAt: null, taxMetadata: { is: { ownerId: 'osoba-demo-b' } } });
  });
});
