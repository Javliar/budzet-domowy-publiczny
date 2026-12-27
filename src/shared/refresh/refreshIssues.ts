// Dlaczego odświeżanie skończyło się „częściowo”: czego nie pobrano, z jakiego powodu i co z tym zrobić.
import type { MarketQuoteRefreshItemDto } from '../types/dto';

export type RefreshArea = 'PRICE' | 'BONDS' | 'OTHER';

export interface RefreshIssue {
  area: RefreshArea;
  /** Ticker albo nazwa danych, np. „Obligacje skarbowe”. */
  subject: string;
  reason: string;
  fix: string;
  /** Wynika z ustawień albo z młodego notowania, więc ponowna próba nic nie zmieni i nie jest to błąd odświeżania. */
  expected: boolean;
}

export interface RefreshReport { completedAt: string; issues: RefreshIssue[] }

export interface RefreshIssueGroup extends Omit<RefreshIssue, 'subject'> { subjects: string[] }

export const REFRESH_AREA_LABEL: Record<RefreshArea, string> = { PRICE: 'Cena', BONDS: 'Oprocentowanie', OTHER: 'Inne dane' };
export const REFRESH_REPORT_LIMIT = 100;

interface Cause { test: RegExp; reason: string; fix: string; expected?: true }

const RETRY = 'Kliknij „Odśwież wszystko” za kilka minut.';
const EDIT_TICKER = 'Portfel → pozycja → „Edytuj ticker”';

// Kolejność ma znaczenie: komunikat ceny skleja próby kilku źródeł, a „brak symbolu” z zapasowego źródła
// nie jest przyczyną, gdy główne źródło po prostu nie odpowiedziało.
const CAUSES: readonly Cause[] = [
  { test: /HTTP 429|błąd 429|too many requests/i, reason: 'Dostawca danych chwilowo ogranicza liczbę zapytań.', fix: 'Odczekaj kilkanaście minut i kliknij „Odśwież wszystko”.' },
  { test: /nie odpowiedział w ciągu|timed? ?out|timeout|aborted/i, reason: 'Dostawca danych nie odpowiedział na czas.', fix: RETRY },
  { test: /fetch failed|network|ENOTFOUND|ECONN|EAI_AGAIN|socket|internet/i, reason: 'Nie udało się połączyć z dostawcą danych.', fix: 'Sprawdź połączenie z internetem i kliknij „Odśwież wszystko”.' },
  { test: /(?:HTTP|błąd) 5\d\d/i, reason: 'Dostawca danych ma awarię po swojej stronie.', fix: RETRY },
  { test: /(?:HTTP|błąd) 40[13]/i, reason: 'Dostawca danych odrzucił zapytanie.', fix: `${RETRY} Gdy to się powtarza, wybierz inne źródło: ${EDIT_TICKER}.` },
  { test: /zbyt dużą odpowiedź|nieprawidłowy kurs/i, reason: 'Dostawca przysłał nieprawidłowe dane, więc program ich nie zapisał.', fix: RETRY },
  { test: /brak kursu do przeliczenia/i, reason: 'Brakuje kursu waluty do przeliczenia ceny.', fix: 'Kliknij „Odśwież wszystko” później. Gdy to się powtarza, sprawdź walutę pozycji w Portfelu.' },
  { test: /różną walutą lub źródłem cen/i, reason: 'Ten sam symbol masz zapisany z różną walutą albo z różnym źródłem ceny.', fix: `Ustaw tę samą walutę i źródło: ${EDIT_TICKER}.` },
  { test: /jest notowany w .+ a giełda instrumentu/i, reason: 'Pod tym symbolem dostawca ma notowanie w innej walucie niż giełda Twojej pozycji.', fix: `Popraw symbol na właściwą giełdę: ${EDIT_TICKER}.` },
  { test: /nie można potwierdzić waluty/i, reason: 'Nie wiadomo, w jakiej walucie jest cena z wybranego źródła.', fix: `Wybierz inne źródło ceny: ${EDIT_TICKER}.` },
  { test: /dane\.gov\.pl/i, reason: 'Nie udało się pobrać oprocentowania obligacji z dane.gov.pl.', fix: RETRY },
  { test: /błędny ticker|nieprawidłowy ticker|HTTP 404|nie znaleziono ceny/i, reason: 'Dostawca nie zna tego symbolu.', fix: `Sprawdź pisownię symbolu (gdy masz tę pozycję: ${EDIT_TICKER}). Spółki z GPW mają na Yahoo końcówkę .WA, np. PKO.WA.` },
  { test: /zapisać lub odczytać danych/i, reason: 'Nie udało się zapisać wyniku na tym komputerze.', fix: `${RETRY} Gdy to się powtarza, zrób kopię danych w Ustawieniach.` }
];

/** Nieznanego komunikatu nie zgadujemy: pokazujemy go dosłownie, a gdy go nie ma, mówimy to wprost. */
export function explainRefreshFailure(area: RefreshArea, subject: string, message: string | null | undefined): RefreshIssue {
  const text = message?.trim() ?? '';
  const cause = CAUSES.find((item) => item.test.test(text));
  if (cause) return { area, subject, reason: cause.reason, fix: cause.fix, expected: cause.expected ?? false };
  return {
    area, subject, fix: RETRY, expected: false,
    reason: text ? `Komunikat dostawcy: ${text.slice(0, 160)}` : 'Program nie dostał informacji o przyczynie.'
  };
}

/** Cena ręczna to wybór użytkownika, a nie nieudane pobranie. */
export function priceRefreshIssues(items: ReadonlyArray<Pick<MarketQuoteRefreshItemDto, 'ticker' | 'source' | 'status' | 'message'>>): RefreshIssue[] {
  return items.filter((item) => item.status !== 'OK' && item.source !== 'MANUAL').map((item) => explainRefreshFailure('PRICE', item.ticker, item.message));
}

export function isPartialRefresh(issues: readonly RefreshIssue[]): boolean {
  return issues.some((issue) => !issue.expected);
}

/** Jedna przyczyna = jeden wpis z listą tickerów; najpierw to, co można poprawić. */
export function groupRefreshIssues(issues: readonly RefreshIssue[]): RefreshIssueGroup[] {
  const groups = new Map<string, RefreshIssueGroup>();
  for (const { subject, ...rest } of issues) {
    const key = `${rest.area}|${rest.reason}|${rest.fix}`;
    const group = groups.get(key) ?? { ...rest, subjects: [] };
    if (!group.subjects.includes(subject)) group.subjects.push(subject);
    groups.set(key, group);
  }
  return [...groups.values()].sort((left, right) => Number(left.expected) - Number(right.expected));
}

/** Kilka pierwszych nazw i liczba pozostałych, żeby dymek nie zasłonił ekranu. */
export function subjectList(subjects: readonly string[], limit = 6): string {
  return subjects.length <= limit ? subjects.join(', ') : `${subjects.slice(0, limit).join(', ')} i ${subjects.length - limit} więcej`;
}
