import { describe, expect, it } from 'vitest';
import { DEFAULT_CATEGORIES, DEFAULT_CATEGORIZATION_RULES } from './defaultCategories';
import { categorizationRuleMatchesTransaction } from './FinanceService';

const categoriesFor = (tx: { counterpartyName?: string; transactionTitle?: string; operationType?: string }): string[] =>
  [...new Set(DEFAULT_CATEGORIZATION_RULES.filter((rule) => categorizationRuleMatchesTransaction(tx, rule)).map((rule) => rule.categoryName))];

describe('startowy słownik kategorii', () => {
  it('nie powtarza kategorii ani reguł', () => {
    const categories = DEFAULT_CATEGORIES.map((item) => `${item.kind}|${item.name}`);
    const rules = DEFAULT_CATEGORIZATION_RULES.map((rule) => `${rule.categoryName}|${rule.field}|${rule.pattern.toLowerCase()}`);
    expect(new Set(categories).size).toBe(categories.length);
    expect(new Set(rules).size).toBe(rules.length);
  });

  it.each([
    [{ counterpartyName: 'JMP S.A. BIEDRONKA 1234' }, 'Zakupy spożywcze'],
    [{ transactionTitle: 'ZABKA Z0001 K.1' }, 'Zakupy spożywcze'],
    [{ counterpartyName: 'UBER *TRIP HELP.UBER.COM' }, 'Transport i paliwo'],
    [{ counterpartyName: 'UBER *EATS HELP.UBER.COM' }, 'Restauracje i jedzenie poza domem'],
    [{ transactionTitle: 'Wynagrodzenie za wrzesień' }, 'Wynagrodzenie'],
    [{ transactionTitle: 'Czynsz za październik' }, 'Mieszkanie i rachunki'],
    [{ operationType: 'Wypłata z bankomatu' }, 'Transfer wewnętrzny']
  ])('%o trafia tylko do kategorii %s', (tx, category) => {
    expect(categoriesFor(tx)).toEqual([category]);
  });

  it.each(['Podwyższenie kapitału', 'Wymiana po kursie średnim', 'Kobieta i mężczyzna', 'Prezentacja oferty', 'Zwrot pożyczki od brata'])(
    'zwykły tytuł „%s” nie dostaje przypadkowej kategorii', (transactionTitle) => {
      expect(categoriesFor({ transactionTitle })).toEqual([]);
    });
});
