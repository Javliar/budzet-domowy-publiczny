// Wiersze, którym w tej sesji przypisano kategorię, zostają w tabeli, nawet jeśli filtr (np. „Brak” kategorii)
// już ich nie zwraca. Dzięki temu po przypisaniu można od razu kliknąć „Zapisz jako regułę”.

export type StickyRow<T extends { source: { id: string } }> = { row: T; index: number };

/** Wstawia zapamiętane wiersze, których nie ma już w wynikach, w ich poprzednie miejsca (kolejność po indeksie). */
export function withRecentlyCategorized<T extends { source: { id: string } }>(rows: readonly T[], sticky: ReadonlyMap<string, StickyRow<T>>): T[] {
  const present = new Set(rows.map((r) => r.source.id));
  const missing = [...sticky.values()].filter((s) => !present.has(s.row.source.id)).sort((a, b) => a.index - b.index);
  const out = [...rows];
  for (const s of missing) out.splice(Math.min(s.index, out.length), 0, s.row);
  return out;
}

/** Zapamiętuje wiersz z nową kategorią w miejscu, w którym był widoczny. */
export function rememberCategorized<T extends { source: { id: string; categoryId?: string | null } }>(sticky: ReadonlyMap<string, StickyRow<T>>, row: T, index: number, categoryId: string | null): Map<string, StickyRow<T>> {
  const next = new Map(sticky);
  next.set(row.source.id, { row: { ...row, source: { ...row.source, categoryId } }, index });
  return next;
}
