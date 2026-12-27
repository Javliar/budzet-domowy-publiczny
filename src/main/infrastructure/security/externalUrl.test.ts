import { describe, expect, it } from 'vitest';
import { normalizeExternalUrl } from './externalUrl';

describe('otwieranie linków poza aplikacją', () => {
  it('pozwala otwierać zwykłe strony HTTP i HTTPS', () => {
    expect(normalizeExternalUrl('https://example.com/path')).toBe('https://example.com/path');
    expect(normalizeExternalUrl('http://example.com')).toBe('http://example.com/');
  });

  it('blokuje protokoły systemowe oraz dane logowania w adresie', () => {
    expect(normalizeExternalUrl('file:///C:/Windows/System32/calc.exe')).toBeNull();
    expect(normalizeExternalUrl('mailto:test@example.com')).toBeNull();
    expect(normalizeExternalUrl('https://user:secret@example.com')).toBeNull();
  });
});
