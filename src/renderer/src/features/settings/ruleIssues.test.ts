import { describe, expect, it } from 'vitest';
import { findDuplicatesOf, normalizePattern, ruleIssues, type RuleLike } from './ruleIssues';

const rule = (id: string, patch: Partial<RuleLike> = {}): RuleLike => ({ id, field: 'DESCRIPTION', matchType: 'CONTAINS', pattern: 'Sklep Demo', categoryId: 'food', isEnabled: true, hitCount: 3, ...patch });

describe('problemy z regułami', () => {
  it('wzorce porównywane bez wielkości liter i polskich znaków, regex dosłownie', () => {
    expect(normalizePattern('  Żabka  Łódź ', 'CONTAINS')).toBe('zabka lodz');
    expect(normalizePattern('Sklep-Demo', 'CONTAINS')).toBe(normalizePattern('sklep demo', 'CONTAINS'));
    expect(normalizePattern('^ŻABKA', 'REGEX')).toBe('^ŻABKA');
  });
  it('duplikat, konflikt i reguła bez trafień', () => {
    const issues = ruleIssues([
      rule('a'), rule('b', { pattern: 'sklep demo' }), rule('c', { pattern: 'SKLEP DEMO', categoryId: 'home' }),
      rule('d', { field: 'COUNTERPARTY' }), rule('e', { pattern: 'Inny', hitCount: 0 }), rule('f', { pattern: 'Wyłączona', hitCount: 0, isEnabled: false })
    ]);
    expect(issues.get('a')).toEqual(['DUPLICATE', 'CONFLICT']);
    expect(issues.get('c')).toEqual(['CONFLICT']);
    expect(issues.get('d')).toEqual([]); // inne pole — nie duplikat
    expect(issues.get('e')).toEqual(['NO_HITS']);
    expect(issues.get('f')).toEqual([]); // wyłączona reguła bez trafień to nie problem
  });
  it('nowa reguła na dwa pola wykrywa istniejące duplikaty', () => {
    const existing = [rule('a', { field: 'COUNTERPARTY' }), rule('b', { pattern: 'Inny' })];
    expect(findDuplicatesOf({ fields: ['COUNTERPARTY', 'DESCRIPTION'], matchType: 'CONTAINS', pattern: 'sklep demo' }, existing).map((r) => r.id)).toEqual(['a']);
    expect(findDuplicatesOf({ fields: ['DESCRIPTION'], matchType: 'CONTAINS', pattern: '' }, existing)).toEqual([]);
  });
});
