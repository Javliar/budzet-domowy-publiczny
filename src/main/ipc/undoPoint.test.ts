import { describe, expect, it, vi } from 'vitest';
import { withUndoPoint } from './undoPoint';

const ctx = () => {
  const backups = { createUndoPoint: vi.fn((_label: string, _kind?: 'IMPORT' | 'OPERATION') => ({ id: 'p1' })), discardUndoPoint: vi.fn() };
  return { db: { raw: { pragma: vi.fn() } }, backups };
};

describe('withUndoPoint', () => {
  it('zapisuje kopię zwykłej operacji (domyślnie) albo importu', async () => {
    const c = ctx();
    await withUndoPoint(c, 'Usunięcie transakcji', async () => 1);
    await withUndoPoint(c, 'Import XTB', async () => 1, () => true, 'IMPORT');
    expect(c.backups.createUndoPoint.mock.calls).toEqual([['Usunięcie transakcji', 'OPERATION'], ['Import XTB', 'IMPORT']]);
    expect(c.db.raw.pragma).toHaveBeenCalledWith('wal_checkpoint(TRUNCATE)');
    expect(c.backups.discardUndoPoint).not.toHaveBeenCalled();
  });
  it('usuwa kopię, gdy operacja nic nie zmieniła albo się nie udała', async () => {
    const c = ctx();
    await withUndoPoint(c, 'Zastosowanie reguł', async () => ({ updatedCount: 0 }), (r) => r.updatedCount > 0);
    await expect(withUndoPoint(c, 'Usunięcie konta', async () => { throw new Error('nie'); })).rejects.toThrow('nie');
    expect(c.backups.discardUndoPoint).toHaveBeenCalledTimes(2);
  });
  it('gdy kopii nie da się zapisać, operacja i tak się wykonuje', async () => {
    const c = ctx();
    c.backups.createUndoPoint.mockImplementation(() => { throw new Error('dysk pełny'); });
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    await expect(withUndoPoint(c, 'Usunięcie reguły', async () => 'ok')).resolves.toBe('ok');
    warn.mockRestore();
  });
});
