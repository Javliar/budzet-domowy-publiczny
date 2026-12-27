/**
 * Identyfikatory zakładek aplikacji. Wartości liczbowe są zachowane z poprzedniej wersji
 * (indeksy zakładek), żeby nie zmieniać działania nawigacji, skrótów Alt+1..9 ani historii.
 * Indeksy 6 i 9 nie są używane.
 */
export const TAB = {
  DASHBOARD: 0,
  ACCOUNTS: 1,
  PORTFOLIO: 2,
  SAVINGS: 3,
  REPORTS: 4,
  WEALTH: 5,
  PLANNER: 7,
  SETTINGS: 8,
  HELP: 10,
  TAX: 11,
  LOANS: 12
} as const;

export type TabId = (typeof TAB)[keyof typeof TAB];

export const TAB_IDS: readonly TabId[] = Object.values(TAB);

export const isTabId = (value: unknown): value is TabId =>
  typeof value === 'number' && (TAB_IDS as readonly number[]).includes(value);

/**
 * Który widok jest aktywny — od tego zależy, które zapytania tRPC są włączone.
 * Zakładka TAB.WEALTH ma dwa widoki: budżety i cele (`budgets`) albo majątek (`wealth`).
 */
export function activeTabFlags(tab: TabId, wealthSection: 'BUDGETS' | 'WEALTH') {
  return {
    isDashboardTab: tab === TAB.DASHBOARD,
    isAccountsTab: tab === TAB.ACCOUNTS,
    isPortfolioTab: tab === TAB.PORTFOLIO,
    isSavingsTab: tab === TAB.SAVINGS,
    isReportsTab: tab === TAB.REPORTS,
    isWealthTab: tab === TAB.WEALTH && wealthSection === 'WEALTH',
    isBudgetsTab: tab === TAB.WEALTH && wealthSection === 'BUDGETS',
    isPlanningTab: tab === TAB.PLANNER,
    isSettingsTab: tab === TAB.SETTINGS
  };
}

/*
 * Router oparty na fragmencie adresu (#/…). Aplikacja w wersji produkcyjnej jest ładowana
 * z pliku (loadFile), więc adresy ścieżkowe nie wchodzą w grę; fragment działa zarówno
 * w trybie deweloperskim, jak i w paczce, i przetrwa przeładowanie okna.
 */

export type WealthSectionId = 'BUDGETS' | 'WEALTH';
export type SettingsRouteSection = 'SYSTEM' | 'QUALITY' | 'ACCOUNTS' | 'HOUSEHOLD' | 'CATEGORIES' | 'DASHBOARD' | 'BACKUP' | 'RESET' | 'ABOUT';

export type AppRoute = {
  tab: TabId;
  /** Tylko dla TAB.WEALTH. */
  wealthSection?: WealthSectionId;
  /** Tylko dla TAB.SETTINGS. */
  settingsSection?: SettingsRouteSection;
};

const TAB_SLUGS: Record<TabId, string> = {
  [TAB.DASHBOARD]: 'dashboard',
  [TAB.ACCOUNTS]: 'konta',
  [TAB.PORTFOLIO]: 'portfel',
  [TAB.SAVINGS]: 'oszczedzanie',
  [TAB.REPORTS]: 'raporty',
  [TAB.WEALTH]: 'plan',
  [TAB.PLANNER]: 'planer',
  [TAB.SETTINGS]: 'ustawienia',
  [TAB.HELP]: 'pomoc',
  [TAB.TAX]: 'podatki',
  [TAB.LOANS]: 'kredyty'
};

const WEALTH_SLUGS: Record<WealthSectionId, string> = { BUDGETS: 'budzety', WEALTH: 'majatek' };

const SETTINGS_SLUGS: Record<SettingsRouteSection, string> = {
  SYSTEM: 'profile',
  QUALITY: 'jakosc-danych',
  ACCOUNTS: 'konta',
  HOUSEHOLD: 'domownicy',
  CATEGORIES: 'kategorie',
  DASHBOARD: 'preferencje',
  BACKUP: 'backup',
  RESET: 'reset',
  ABOUT: 'o-programie'
};

const bySlug = <K extends string | number>(keys: readonly K[], slugs: Record<K, string>): Map<string, K> =>
  new Map(keys.map((key) => [slugs[key], key]));

const TAB_BY_SLUG = bySlug(TAB_IDS, TAB_SLUGS);
const WEALTH_BY_SLUG = bySlug(Object.keys(WEALTH_SLUGS) as WealthSectionId[], WEALTH_SLUGS);
const SETTINGS_BY_SLUG = bySlug(Object.keys(SETTINGS_SLUGS) as SettingsRouteSection[], SETTINGS_SLUGS);

export const DEFAULT_ROUTE: AppRoute = { tab: TAB.DASHBOARD };

/** Zamienia stan nawigacji na fragment adresu, np. `#/ustawienia/backup`. */
export function buildRouteHash(route: AppRoute): string {
  const parts = [TAB_SLUGS[route.tab]];
  if (route.tab === TAB.WEALTH) parts.push(WEALTH_SLUGS[route.wealthSection ?? 'BUDGETS']);
  if (route.tab === TAB.SETTINGS) parts.push(SETTINGS_SLUGS[route.settingsSection ?? 'SYSTEM']);
  return `#/${parts.join('/')}`;
}

/** Odczytuje fragment adresu. Nieznany lub pusty adres prowadzi do Dashboardu. */
export function parseRouteHash(hash: string): AppRoute {
  const [tabSlug = '', sectionSlug = ''] = hash.replace(/^#\/?/, '').toLowerCase().split(/[/?]/);
  const tab = TAB_BY_SLUG.get(tabSlug);
  if (tab === undefined) return DEFAULT_ROUTE;
  if (tab === TAB.WEALTH) return { tab, wealthSection: WEALTH_BY_SLUG.get(sectionSlug) ?? 'BUDGETS' };
  if (tab === TAB.SETTINGS) return { tab, settingsSection: SETTINGS_BY_SLUG.get(sectionSlug) ?? 'SYSTEM' };
  return { tab };
}
