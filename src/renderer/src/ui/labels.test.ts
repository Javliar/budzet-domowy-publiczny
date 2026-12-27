import { describe, expect, it } from 'vitest';
import { sectionLabel } from './labels';

describe('sectionLabel', () => {
  it('zmienia wyłącznie etykiety pisane wersalikami', () => {
    expect(sectionLabel('PRZEGLĄD FINANSÓW')).toBe('Przegląd finansów');
    expect(sectionLabel('Udział klas')).toBe('Udział klas');
    expect(sectionLabel('')).toBe('');
  });
  it('zachowuje skróty instytucji, produktów i formatów', () => {
    expect(sectionLabel('IKE I IKZE')).toBe('IKE i IKZE');
    expect(sectionLabel('EKSPORT CSV')).toBe('Eksport CSV');
    expect(sectionLabel('RYNEK USA')).toBe('Rynek USA');
  });
});
