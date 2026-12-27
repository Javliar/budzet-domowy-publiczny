import { describe, expect, it } from 'vitest';
import { duplicateNoun } from './RuleDuplicatesButton';

describe('duplicateNoun', () => {
  it('odmienia liczebnik po polsku', () => {
    expect([1, 2, 4, 5, 12, 14, 22, 25, 112].map(duplicateNoun)).toEqual(['duplikat reguły', 'duplikaty reguł', 'duplikaty reguł', 'duplikatów reguł', 'duplikatów reguł', 'duplikatów reguł', 'duplikaty reguł', 'duplikatów reguł', 'duplikatów reguł']);
  });
});
