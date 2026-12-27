import { describe, expect, it } from 'vitest';
import { normalizeSearchText } from './helpSearch';

describe('wyszukiwanie w polskiej pomocy', () => {
  it('rozpoznaje polskie litery, wielkość liter i znaki bez ogonków', () => {
    expect(normalizeSearchText('WPŁATY Łódź Żółć')).toBe('wplaty lodz zolc');
  });
  it('obsługuje pustą frazę', () => expect(normalizeSearchText('')).toBe(''));
});
