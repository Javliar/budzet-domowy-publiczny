// Punkt cofnięcia przed operacją, którą da się cofnąć: import, usunięcie, zmiana hurtowa, czyszczenie, reset.
// Gdy operacja się nie uda, punkt jest usuwany; gdy kopii nie da się zapisać, operacja i tak się wykona.
import type { UndoPointKind } from '@shared/types/dto';

type UndoContext = { db: { raw: { pragma(sql: string): unknown } }; backups: { createUndoPoint(label: string, kind?: UndoPointKind): { id: string }; discardUndoPoint(id: string): void } };

export async function withUndoPoint<T>(ctx: UndoContext, label: string, operation: () => Promise<T>, changed: (result: T) => boolean = () => true, kind: UndoPointKind = 'OPERATION'): Promise<T> {
  let pointId: string | null = null;
  try { ctx.db.raw.pragma('wal_checkpoint(TRUNCATE)'); pointId = ctx.backups.createUndoPoint(label, kind).id; } catch (error) { console.warn('Nie zapisano punktu cofnięcia:', error); }
  try {
    const result = await operation();
    if (pointId && !changed(result)) { try { ctx.backups.discardUndoPoint(pointId); } catch { /* bez znaczenia */ } }
    return result;
  } catch (error) {
    if (pointId) { try { ctx.backups.discardUndoPoint(pointId); } catch { /* bez znaczenia */ } }
    throw error;
  }
}
