import { describe, expect, it, vi } from 'vitest';
import { FinanceService } from './FinanceService';

const rules = [
  { id: 'r1', field: 'DESCRIPTION', matchType: 'CONTAINS', pattern: 'SKLEP DEMO', categoryId: 'c1', isEnabled: true, hitCount: 3, priority: 100, createdAt: new Date('2026-01-01') },
  { id: 'r2', field: 'DESCRIPTION', matchType: 'CONTAINS', pattern: 'sklep demo', categoryId: 'c1', isEnabled: true, hitCount: 0, priority: 100, createdAt: new Date('2026-01-02') },
  { id: 'r3', field: 'DESCRIPTION', matchType: 'CONTAINS', pattern: 'KAWIARNIA DEMO', categoryId: 'c2', isEnabled: true, hitCount: 0, priority: 100, createdAt: new Date('2026-01-03') }
];

function fakePrisma() {
  return { categorizationRule: { findMany: vi.fn(async () => rules), deleteMany: vi.fn(async ({ where }: { where: { id: { in: string[] } } }) => ({ count: where.id.in.length })) } };
}

describe('FinanceService.deleteDuplicateCategorizationRules', () => {
  it('usuwa tylko zbędną kopię', async () => {
    const prisma = fakePrisma();
    await expect(new FinanceService(prisma as never).deleteDuplicateCategorizationRules(['r2', 'r2'])).resolves.toEqual({ deleted: 1 });
    expect(prisma.categorizationRule.deleteMany).toHaveBeenCalledWith({ where: { id: { in: ['r2'] } } });
  });
  it('odmawia usunięcia reguły, która duplikatem nie jest albo jest tą zostającą', async () => {
    for (const ids of [['r3'], ['r1'], ['r1', 'r2']]) {
      const prisma = fakePrisma();
      await expect(new FinanceService(prisma as never).deleteDuplicateCategorizationRules(ids)).rejects.toThrow(/zmieniła się/);
      expect(prisma.categorizationRule.deleteMany).not.toHaveBeenCalled();
    }
  });
});
