import { describe, expect, it, vi } from 'vitest';
import { FinanceService } from './FinanceService';

describe('kolejność i widoczność danych', () => {
  const store = () => {
    const values = new Map<string, string>();
    return { findUnique: vi.fn(async ({ where }: any) => values.has(where.key) ? { value: values.get(where.key)! } : null), upsert: vi.fn(async ({ where, create }: any) => { values.set(where.key, create.value); return create; }) };
  };
  it('zapamiętuje ręczną kolejność bez zmiany priorytetów reguł', async () => {
    const appSetting = store();
    const service = new FinanceService({ appSetting } as any);
    await service.saveDisplayOrder({ key: 'rules', mode: 'MANUAL', ids: ['b', 'a', 'b'] });
    expect(await service.readDisplaySetting('rules')).toEqual({ mode: 'MANUAL', ids: ['b', 'a'] });
    const rows = [{ id: 'a', pattern: 'Żabka', priority: 1 }, { id: 'b', pattern: 'Apteka', priority: 10 }];
    expect((await (service as any).orderDisplayRows('rules', rows, 'pattern')).map((row: any) => row.id)).toEqual(['b', 'a']);
    expect(rows.find((row) => row.id === 'b')?.priority).toBe(10);
    await service.saveDisplayOrder({ key: 'rules', mode: 'ALPHA', ids: [] });
    expect((await (service as any).orderDisplayRows('rules', rows, 'pattern'))[0].pattern).toBe('Apteka');
  });
  it('wyłączenie aktywa z dashboardu nie usuwa aktywa', async () => {
    const appSetting = store();
    const asset = { id: 'a', name: 'Mieszkanie', type: 'REAL_ESTATE', currentValueMinor: 100n, currency: 'PLN', valuationDate: new Date(), isActive: true };
    const service = new FinanceService({ appSetting, customAsset: { findUnique: async () => asset, findMany: async () => [asset] } } as any);
    expect((await service.listCustomAssets())[0]?.includeInDashboard).toBe(true);
    await service.setAssetDashboard({ id: 'a', included: false });
    expect((await service.listCustomAssets())[0]?.includeInDashboard).toBe(false);
    expect(asset.isActive).toBe(true);
    await service.setAssetDashboard({ id: 'a', included: true });
    expect((await service.listCustomAssets())[0]?.includeInDashboard).toBe(true);
  });
});

describe('zbiorcze przypisywanie kategorii', () => {
  it('odrzuca nieaktywną kategorię i nie zmienia transakcji', async () => {
    const updateMany = vi.fn();
    const db = { category: { findUnique: async () => ({ isActive: false }) }, transaction: { updateMany } };
    const service = new FinanceService({ $transaction: async (run: any) => run(db) } as any);
    await expect(service.categorizeTransactions({ ids: ['a'], categoryId: 'c' })).rejects.toThrow('aktywną kategorię');
    expect(updateMany).not.toHaveBeenCalled();
  });
  it('zmienia tylko kategorię, deduplikuje identyfikatory i nie tworzy reguł', async () => {
    const updateMany = vi.fn(async () => ({ count: 2 }));
    const db = { category: { findUnique: async () => ({ id: 'c', isActive: true }) }, transaction: { count: async () => 2, updateMany } };
    const service = new FinanceService({ $transaction: async (run: any) => run(db) } as any);
    expect(await service.categorizeTransactions({ ids: ['a', 'b', 'a'], categoryId: 'c' })).toEqual({ count: 2 });
    expect(updateMany).toHaveBeenCalledWith({ where: { id: { in: ['a', 'b'] }, deletedAt: null, account: { deletedAt: null } }, data: { categoryId: 'c' } });
  });
  it('nie wykonuje częściowej zmiany, gdy zaznaczona transakcja została usunięta', async () => {
    const updateMany = vi.fn();
    const db = { category: { findUnique: async () => ({ id: 'c', isActive: true }) }, transaction: { count: async () => 1, updateMany } };
    const service = new FinanceService({ $transaction: async (run: any) => run(db) } as any);
    await expect(service.categorizeTransactions({ ids: ['a', 'b'], categoryId: 'c' })).rejects.toThrow('usunięte');
    expect(updateMany).not.toHaveBeenCalled();
  });
});
