// Duplikaty reguł kategoryzacji: to samo pole, typ dopasowania, wzorzec (porównywany jak w silniku reguł) i kategoria.
export type DuplicateRuleLike = { id: string; field: string; matchType: string; pattern: string; categoryId: string; isEnabled: boolean; hitCount: number; priority?: number };

/** Wzorzec w postaci porównywalnej: jak silnik reguł — bez wielkości liter i polskich znaków (poza regex). */
export function normalizeRulePattern(pattern: string, matchType: string): string {
  if (matchType === 'REGEX') return pattern.trim();
  return pattern.replace(/[łŁ]/g, 'l').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().replace(/\s+/g, ' ');
}

/** Kwota w regule AMOUNT porównywana jak w silniku (normalizeAmountRuleValue): znak minus ma znaczenie. */
const normalizeAmountPattern = (pattern: string): string => pattern.trim().replace(/\s+/g, '').replace(',', '.').replace(/[^0-9.-]/g, '');

export const ruleMatchKey = (r: Pick<DuplicateRuleLike, 'field' | 'matchType' | 'pattern'>): string =>
  `${r.field}|${r.matchType}|${r.field === 'AMOUNT' && r.matchType !== 'REGEX' ? normalizeAmountPattern(r.pattern) : normalizeRulePattern(r.pattern, r.matchType)}`;

/**
 * Które reguły usunąć, żeby z każdej grupy duplikatów została jedna. Zostaje ta, która działa w silniku: włączona, z wyższym
 * priorytetem (niższa liczba), potem z większą liczbą trafień. Reguły w konflikcie (ten sam wzorzec, inna
 * kategoria) nie są duplikatami — tu ich nie ruszamy.
 */
export function duplicateRuleRemovals<T extends DuplicateRuleLike>(rules: T[]): Array<{ remove: T; keep: T }> {
  const groups = new Map<string, T[]>();
  for (const r of rules) {
    const key = `${ruleMatchKey(r)}|${r.categoryId}`;
    groups.set(key, [...(groups.get(key) ?? []), r]);
  }
  const out: Array<{ remove: T; keep: T }> = [];
  for (const group of groups.values()) {
    if (group.length < 2) continue;
    // Kolejność musi być identyczna w oknie podglądu i na serwerze — dlatego tylko pola obecne po obu stronach.
    // Priorytet przed trafieniami: zostaje kopia, która wygrywa w silniku, więc działanie reguł się nie zmienia.
    const sorted = [...group].sort((a, b) =>
      Number(b.isEnabled) - Number(a.isEnabled)
      || (a.priority ?? 100) - (b.priority ?? 100)
      || b.hitCount - a.hitCount
      || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    const keep = sorted[0]!;
    for (const remove of sorted.slice(1)) out.push({ remove, keep });
  }
  return out;
}
