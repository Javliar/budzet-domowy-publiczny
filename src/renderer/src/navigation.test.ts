import { describe, expect, it } from 'vitest';
import { TAB, TAB_IDS, activeTabFlags, buildRouteHash, isTabId, parseRouteHash } from './navigation';

describe('activeTabFlags', () => {
  it('dokładnie jedna flaga jest aktywna dla każdej zakładki z widokiem (poza Pomocą i Podatkami)', () => {
    for (const tab of TAB_IDS) {
      const active = Object.values(activeTabFlags(tab, 'BUDGETS')).filter(Boolean).length;
      expect(active).toBe(tab === TAB.HELP || tab === TAB.TAX || tab === TAB.LOANS ? 0 : 1);
    }
  });

  it('zakładka planu rozróżnia budżety i majątek', () => {
    expect(activeTabFlags(TAB.WEALTH, 'BUDGETS')).toMatchObject({ isBudgetsTab: true, isWealthTab: false });
    expect(activeTabFlags(TAB.WEALTH, 'WEALTH')).toMatchObject({ isBudgetsTab: false, isWealthTab: true });
    expect(activeTabFlags(TAB.DASHBOARD, 'WEALTH')).toMatchObject({ isDashboardTab: true, isWealthTab: false });
  });
});

describe('router (#/…)', () => {
  it('buduje czytelne adresy', () => {
    expect(buildRouteHash({ tab: TAB.DASHBOARD })).toBe('#/dashboard');
    expect(buildRouteHash({ tab: TAB.TAX })).toBe('#/podatki');
    expect(buildRouteHash({ tab: TAB.LOANS })).toBe('#/kredyty');
    expect(parseRouteHash('#/kredyty')).toMatchObject({ tab: TAB.LOANS });
    expect(buildRouteHash({ tab: TAB.WEALTH, wealthSection: 'WEALTH' })).toBe('#/plan/majatek');
    expect(buildRouteHash({ tab: TAB.SETTINGS, settingsSection: 'BACKUP' })).toBe('#/ustawienia/backup');
  });

  it('dla każdej zakładki adres odczytuje się z powrotem do tej samej zakładki', () => {
    for (const tab of TAB_IDS) expect(parseRouteHash(buildRouteHash({ tab })).tab).toBe(tab);
  });

  it('pomija sekcję w zakładkach, które jej nie mają', () => {
    expect(buildRouteHash({ tab: TAB.PORTFOLIO, settingsSection: 'BACKUP', wealthSection: 'WEALTH' })).toBe('#/portfel');
    expect(parseRouteHash('#/portfel/cokolwiek')).toEqual({ tab: TAB.PORTFOLIO });
  });

  it('uzupełnia brakującą lub nieznaną sekcję domyślną', () => {
    expect(parseRouteHash('#/ustawienia')).toEqual({ tab: TAB.SETTINGS, settingsSection: 'SYSTEM' });
    expect(parseRouteHash('#/ustawienia/xyz')).toEqual({ tab: TAB.SETTINGS, settingsSection: 'SYSTEM' });
    expect(parseRouteHash('#/plan')).toEqual({ tab: TAB.WEALTH, wealthSection: 'BUDGETS' });
  });

  it('nieznany lub pusty adres prowadzi do Dashboardu', () => {
    expect(parseRouteHash('')).toEqual({ tab: TAB.DASHBOARD });
    expect(parseRouteHash('#')).toEqual({ tab: TAB.DASHBOARD });
    expect(parseRouteHash('#/nie-ma-takiej')).toEqual({ tab: TAB.DASHBOARD });
  });

  it('toleruje wielkie litery, brak ukośnika i parametry', () => {
    expect(parseRouteHash('#USTAWIENIA/Backup')).toEqual({ tab: TAB.SETTINGS, settingsSection: 'BACKUP' });
    expect(parseRouteHash('#/raporty?rok=2026')).toEqual({ tab: TAB.REPORTS });
  });
});

describe('navigation', () => {
  it('zachowuje dotychczasowe indeksy zakładek', () => {
    expect(TAB).toEqual({ DASHBOARD: 0, ACCOUNTS: 1, PORTFOLIO: 2, SAVINGS: 3, REPORTS: 4, WEALTH: 5, PLANNER: 7, SETTINGS: 8, HELP: 10, TAX: 11, LOANS: 12 });
  });

  it('ma unikalne identyfikatory', () => {
    expect(new Set(TAB_IDS).size).toBe(TAB_IDS.length);
  });

  it('rozpoznaje tylko istniejące zakładki', () => {
    expect(isTabId(TAB.TAX)).toBe(true);
    expect(isTabId(6)).toBe(false);
    expect(isTabId('0')).toBe(false);
  });
});
