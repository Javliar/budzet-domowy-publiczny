// Problemy z regułami kategoryzacji: duplikaty, konflikty (ten sam wzorzec, inna kategoria) i reguły bez trafień.
import { normalizeRulePattern, ruleMatchKey } from '@shared/ruleDuplicates';

export type RuleLike = { id: string; field: string; matchType: string; pattern: string; categoryId: string; isEnabled: boolean; hitCount: number };
export type RuleIssue = 'DUPLICATE' | 'CONFLICT' | 'NO_HITS';

/** Wzorzec w postaci porównywalnej — wspólny z usuwaniem duplikatów (src/shared/ruleDuplicates). */
export const normalizePattern = normalizeRulePattern;

const keyOf = ruleMatchKey;

/** Dla każdej reguły lista problemów. Duplikat/konflikt dotyczy reguł z tym samym polem, typem i wzorcem. */
export function ruleIssues(rules: RuleLike[]): Map<string, RuleIssue[]> {
  const groups = new Map<string, RuleLike[]>();
  for (const r of rules) groups.set(keyOf(r), [...(groups.get(keyOf(r)) ?? []), r]);
  const result = new Map<string, RuleIssue[]>();
  for (const r of rules) {
    const issues: RuleIssue[] = [];
    const others = (groups.get(keyOf(r)) ?? []).filter((o) => o.id !== r.id);
    if (others.some((o) => o.categoryId === r.categoryId)) issues.push('DUPLICATE');
    if (others.some((o) => o.categoryId !== r.categoryId)) issues.push('CONFLICT');
    if (r.isEnabled && r.hitCount === 0) issues.push('NO_HITS');
    result.set(r.id, issues);
  }
  return result;
}

/** Istniejące reguły, które nowa reguła by zdublowała (te same pola, typ i wzorzec). */
export function findDuplicatesOf(draft: { fields: string[]; matchType: string; pattern: string }, rules: RuleLike[]): RuleLike[] {
  if (!draft.pattern.trim()) return [];
  const keys = new Set(draft.fields.map((field) => keyOf({ field, matchType: draft.matchType, pattern: draft.pattern })));
  return rules.filter((r) => keys.has(keyOf(r)));
}

export const RULE_ISSUE_LABELS: Record<RuleIssue, { label: string; hint: string; color: 'warning' | 'error' | 'default' }> = {
  DUPLICATE: { label: 'duplikat', hint: 'Jest druga reguła z tym samym wzorcem i kategorią — jedną można usunąć.', color: 'warning' },
  CONFLICT: { label: 'konflikt', hint: 'Ten sam wzorzec przypisuje inną kategorię w innej regule — wygrywa niższy priorytet.', color: 'error' },
  NO_HITS: { label: '0 trafień', hint: 'Reguła nie przypisała jeszcze żadnej transakcji — sprawdź pisownię albo usuń ją.', color: 'default' }
};
