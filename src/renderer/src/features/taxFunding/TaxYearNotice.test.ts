import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { TaxYearNotice } from './TaxYearNotice';

const html = (year: number) => renderToStaticMarkup(createElement(TaxYearNotice, { year }));
describe('komunikat o regułach roku podatkowego', () => {
  it('2026: bez komunikatu, 2027: zastrzeżenie o wecie, 2028: brak reguł', () => {
    expect(html(2026)).toBe('');
    expect(html(2027)).toContain('zawetował');
    expect(html(2028)).toContain('2026 i 2027');
  });
});
