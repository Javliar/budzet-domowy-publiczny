import { describe, expect, it } from 'vitest';
import { duplicateRuleRemovals } from './ruleDuplicates';

const rule = (id: string, over: Partial<{ field: string; matchType: string; pattern: string; categoryId: string; isEnabled: boolean; hitCount: number; priority: number; createdAt: string }> = {}) =>
  ({ id, field: 'DESCRIPTION', matchType: 'CONTAINS', pattern: 'SKLEP DEMO', categoryId: 'cat-food', isEnabled: true, hitCount: 0, priority: 100, createdAt: '2026-01-01T00:00:00Z', ...over });

describe('duplicateRuleRemovals', () => {
  it('z grupy duplikatów zostaje jedna reguła — ta, która działa', () => {
    const out = duplicateRuleRemovals([rule('a', { hitCount: 1 }), rule('b', { pattern: 'sklep  demo', hitCount: 7 }), rule('c', { pattern: 'Śklep demo', isEnabled: false, hitCount: 50 })]);
    expect(out.map(o => o.remove.id).sort()).toEqual(['a', 'c']);
    expect(out.every(o => o.keep.id === 'b')).toBe(true);
  });
  it('zostaje kopia o wyższym priorytecie (wygrywa w silniku), przy remisie ta z trafieniami, potem po id', () => {
    expect(duplicateRuleRemovals([rule('a', { priority: 10, hitCount: 5 }), rule('b', { priority: 100, hitCount: 8 })]).map(o => o.remove.id)).toEqual(['b']);
    expect(duplicateRuleRemovals([rule('a', { hitCount: 1 }), rule('b', { hitCount: 4 })]).map(o => o.remove.id)).toEqual(['a']);
    // Bez daty utworzenia: wynik zależy tylko od pól znanych i w oknie, i na serwerze.
    expect(duplicateRuleRemovals([rule('zz-starsza', { createdAt: '2026-01-01T00:00:00Z' }), rule('aa-nowsza', { createdAt: '2026-02-01T00:00:00Z' })]).map(o => o.remove.id)).toEqual(['zz-starsza']);
  });
  it('reguły kwotowe różniące się znakiem nie są duplikatami', () => {
    expect(duplicateRuleRemovals([rule('a', { field: 'AMOUNT', matchType: 'EQUALS', pattern: '-50,00' }), rule('b', { field: 'AMOUNT', matchType: 'EQUALS', pattern: '50,00' })])).toEqual([]);
    expect(duplicateRuleRemovals([rule('a', { field: 'AMOUNT', matchType: 'CONTAINS', pattern: '-5' }), rule('b', { field: 'AMOUNT', matchType: 'CONTAINS', pattern: '5' })])).toEqual([]);
    expect(duplicateRuleRemovals([rule('a', { field: 'AMOUNT', matchType: 'EQUALS', pattern: '-50,00' }), rule('b', { field: 'AMOUNT', matchType: 'EQUALS', pattern: ' -50.00 ' })])).toHaveLength(1);
  });
  it('nie rusza konfliktów, innych pól, typów dopasowania ani pojedynczych reguł', () => {
    expect(duplicateRuleRemovals([
      rule('a'), rule('b', { categoryId: 'cat-other' }), rule('c', { field: 'COUNTERPARTY' }), rule('d', { matchType: 'EQUALS' }), rule('e', { pattern: 'inny wzorzec' })
    ])).toEqual([]);
  });
  it('regex porównuje dosłownie (bez zmiany wielkości liter)', () => {
    expect(duplicateRuleRemovals([rule('a', { matchType: 'REGEX', pattern: 'ABC' }), rule('b', { matchType: 'REGEX', pattern: 'abc' })])).toEqual([]);
    expect(duplicateRuleRemovals([rule('a', { matchType: 'REGEX', pattern: 'ABC' }), rule('b', { matchType: 'REGEX', pattern: ' ABC ' })])).toHaveLength(1);
  });
});
