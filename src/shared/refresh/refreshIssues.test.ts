import { describe, expect, it } from 'vitest';
import { explainRefreshFailure, groupRefreshIssues, isPartialRefresh, priceRefreshIssues, subjectList } from './refreshIssues';

describe('przyczyny częściowego odświeżenia', () => {
  it.each([
    ['Dostawca danych nie odpowiedział w ciągu 15 sekund.', /nie odpowiedział na czas/, /za kilka minut/],
    ['Nie udało się pobrać danych z Yahoo Finance (HTTP 429)', /ogranicza liczbę zapytań/, /kilkanaście minut/],
    ['Nie udało się pobrać danych z Yahoo Finance (HTTP 503)', /awarię po swojej stronie/, /za kilka minut/],
    ['fetch failed', /połączyć z dostawcą/, /internetem/],
    ['Błędny ticker - uzupełnij ticker z Yahoo Finance', /nie zna tego symbolu/, /Edytuj ticker/],
    ['Brak kursu do przeliczenia USD/PLN. Nie zapisano ceny w niewłaściwej walucie.', /kursu waluty/, /walutę pozycji/]
  ])('tłumaczy „%s”', (message, reason, fix) => {
    const issue = explainRefreshFailure('PRICE', 'DEMA.WA', message);
    expect(issue.reason).toMatch(reason);
    expect(issue.fix).toMatch(fix);
    expect(issue.expected).toBe(false);
  });

  it('przy kilku źródłach podaje awarię głównego, a nie brak symbolu w zapasowym', () => {
    expect(explainRefreshFailure('PRICE', 'DEMA', 'DEMA.WA: Nie udało się pobrać danych z Yahoo Finance (HTTP 429); dema: Błędny ticker').reason).toMatch(/ogranicza/);
  });

  it('nie zgaduje: nieznany komunikat pokazuje dosłownie, a brak komunikatu nazywa wprost', () => {
    expect(explainRefreshFailure('PRICE', 'DEMA', 'Coś nowego 17').reason).toBe('Komunikat dostawcy: Coś nowego 17');
    expect(explainRefreshFailure('PRICE', 'DEMA', '').reason).toBe('Program nie dostał informacji o przyczynie.');
  });

  it('cena ręczna nie jest błędem, a brak symbolu jest', () => {
    const issues = priceRefreshIssues([
      { ticker: 'DEMA', source: 'YAHOO', status: 'OK', message: null },
      { ticker: 'RECZNA', source: 'MANUAL', status: 'NOT_FOUND', message: 'Dla instrumentu wybrano cenę ręczną.' },
      { ticker: 'DEMB', source: 'AUTO', status: 'NOT_FOUND', message: 'Nie znaleziono ceny w źródle AUTO.' }
    ]);
    expect(issues.map((issue) => issue.subject)).toEqual(['DEMB']);
  });

  it('oczekiwany brak jest pokazany, ale nie robi z odświeżenia częściowego', () => {
    const issues = [{ ...explainRefreshFailure('PRICE', 'NOWA', ''), expected: true }];
    expect(isPartialRefresh(issues)).toBe(false);
    expect(isPartialRefresh([...issues, explainRefreshFailure('BONDS', 'Obligacje', 'dane.gov.pl: HTTP 500')])).toBe(true);
  });

  it('łączy spółki z tą samą przyczyną i stawia najpierw to, co da się poprawić', () => {
    const groups = groupRefreshIssues([
      { ...explainRefreshFailure('PRICE', 'NOWA', ''), expected: true },
      explainRefreshFailure('PRICE', 'DEMA', 'fetch failed'), explainRefreshFailure('PRICE', 'DEMB', 'fetch failed'), explainRefreshFailure('PRICE', 'DEMA', 'fetch failed')
    ]);
    expect(groups.map((group) => group.subjects)).toEqual([['DEMA', 'DEMB'], ['NOWA']]);
  });

  it('długą listę skraca', () => {
    expect(subjectList(['A', 'B'])).toBe('A, B');
    expect(subjectList(['A', 'B', 'C', 'D'], 2)).toBe('A, B i 2 więcej');
  });
});
