import { describe, expect, it } from 'vitest';
import { HELP_ARTICLES } from './helpArticles';
import { normalizeSearchText } from './helpSearch';

describe('kompletność pomocy', () => {
  it('artykuły mają unikalne identyfikatory i treść', () => {
    expect(new Set(HELP_ARTICLES.map(a => a.id)).size).toBe(HELP_ARTICLES.length);
    for (const article of HELP_ARTICLES) {
      expect(article.title.trim()).not.toBe('');
      expect(article.summary.trim()).not.toBe('');
      expect(article.sections.length).toBeGreaterThan(0);
      for (const section of article.sections) {
        expect(section.heading.trim()).not.toBe('');
        expect((section.paragraphs?.length ?? 0) + (section.bullets?.length ?? 0)).toBeGreaterThan(0);
      }
    }
  });
  it('opisuje dostawców, wpłaty netto, wypłaty częściowe i lokalną ochronę danych', () => {
    const text = normalizeSearchText(JSON.stringify(HELP_ARTICLES));
    for (const phrase of ['yahoo finance', 'biznesradar', 'stooq', 'wplaty netto', 'czesciami', 'tbbackup', 'zaznacz kilka']) {
      expect(text).toContain(phrase);
    }
  });
});
