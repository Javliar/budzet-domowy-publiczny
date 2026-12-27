export function focusEventKey(item: { id?: string; action: string; title: string; eventDate?: string; meta?: string }): string {
  const eventDate = item.eventDate ?? item.meta?.match(/\d{1,2}\.\d{1,2}\.\d{4}/)?.[0] ?? '';
  const state = item.action === 'budgets' || item.action === 'wealth' ? item.meta ?? '' : '';
  const text = JSON.stringify([item.action, item.id ?? '', item.title, eventDate, state]);
  let hash = 2166136261;
  let second = 5381;
  for (let index = 0; index < text.length; index++) {
    hash = Math.imul(hash ^ text.charCodeAt(index), 16777619);
    second = Math.imul(second, 33) ^ text.charCodeAt(index);
  }
  return `${(hash >>> 0).toString(36)}-${(second >>> 0).toString(36)}`;
}

export function readDismissedFocusEvents(profileId: string): string[] {
  try {
    const value: unknown = JSON.parse(window.localStorage.getItem(`focus-dismissed-v2:${profileId}`) ?? '[]');
    return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string').slice(-2000) : [];
  } catch { return []; }
}

/** Kategorie przypominajek „Co warto sprawdzić” w kolejności wyświetlania. */
export const FOCUS_GROUPS = [
  { key: 'PAYMENTS', label: 'Płatności i zobowiązania' },
  { key: 'SAVINGS', label: 'Obligacje i lokaty' },
  { key: 'INVESTMENTS', label: 'Inwestycje' },
  { key: 'BUDGETS', label: 'Budżety i cele' },
  { key: 'DATA', label: 'Jakość danych' }
] as const;
export type FocusGroup = typeof FOCUS_GROUPS[number]['key'];

/** Grupy z liczbą przypominajek (tylko niepuste, w stałej kolejności). */
export function focusGroupCounts(items: ReadonlyArray<{ group: FocusGroup }>): Array<{ key: FocusGroup; label: string; count: number }> {
  return FOCUS_GROUPS.map((g) => ({ key: g.key, label: g.label, count: items.filter((i) => i.group === g.key).length })).filter((g) => g.count > 0);
}
