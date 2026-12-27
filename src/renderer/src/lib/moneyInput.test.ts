import { describe, expect, it } from 'vitest';
import { minorToMajorInput } from './moneyInput';

describe('minorToMajorInput', () => {
  it('formatuje grosze jako kwotę z przecinkiem', () => {
    expect(minorToMajorInput('123456')).toBe('1234,56');
    expect(minorToMajorInput('5')).toBe('0,05');
    expect(minorToMajorInput('-250')).toBe('-2,50');
    expect(minorToMajorInput('0')).toBe('0,00');
  });
});
