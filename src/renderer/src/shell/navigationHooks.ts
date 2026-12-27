// Hooki nawigacji powłoki aplikacji: historia Wstecz/Dalej, synchronizacja adresu (#/…) i skróty klawiszowe.
// Logika przeniesiona z App.tsx bez zmian zachowania.
import { useCallback, useEffect, useRef, useState } from 'react';
import { buildRouteHash, parseRouteHash, type SettingsRouteSection, type TabId, type WealthSectionId } from '../navigation';
import { NAV_ITEMS } from './navConfig';

export const TAB_HISTORY_LIMIT = 50;

export type TabHistoryState = { stack: TabId[]; index: number; navigating: boolean };

export const EMPTY_TAB_HISTORY: TabHistoryState = { stack: [], index: -1, navigating: false };

/**
 * Zapisuje wejście na zakładkę. Przejście wywołane przez Wstecz/Dalej (`navigating`) nie dokłada wpisu;
 * nowa zakładka po cofnięciu ucina „przyszłość”, jak w przeglądarce. Pamiętane jest ostatnie 50 kroków.
 */
export function recordTabVisit(history: TabHistoryState, tab: TabId): TabHistoryState {
  if (history.navigating) return { ...history, navigating: false };
  if (history.stack[history.index] === tab) return history;
  const stack = [...history.stack.slice(0, history.index + 1), tab].slice(-TAB_HISTORY_LIMIT);
  return { stack, index: stack.length - 1, navigating: false };
}

/** Krok w historii; null, gdy nie ma dokąd iść. */
export function stepTabHistory(history: TabHistoryState, direction: -1 | 1): { history: TabHistoryState; tab: TabId } | null {
  const index = history.index + direction;
  const tab = history.stack[index];
  if (tab === undefined) return null;
  return { history: { ...history, index, navigating: true }, tab };
}

/** Historia zakładek dla przycisków Wstecz/Dalej w górnym pasku. */
export function useTabHistory(tab: TabId, setTab: (tab: TabId) => void) {
  const historyRef = useRef<TabHistoryState>(EMPTY_TAB_HISTORY);
  const [position, setPosition] = useState({ canBack: false, canForward: false });
  useEffect(() => {
    const history = recordTabVisit(historyRef.current, tab);
    historyRef.current = history;
    setPosition({ canBack: history.index > 0, canForward: history.index < history.stack.length - 1 });
  }, [tab]);
  const navigateHistory = useCallback((direction: -1 | 1) => {
    const step = stepTabHistory(historyRef.current, direction);
    if (!step) return;
    historyRef.current = step.history;
    setTab(step.tab);
  }, [setTab]);
  return { canBack: position.canBack, canForward: position.canForward, navigateHistory };
}

type RouteState = {
  tab: TabId;
  wealthSection: WealthSectionId;
  settingsSection: SettingsRouteSection;
  setTab: (tab: TabId) => void;
  setWealthSection: (section: WealthSectionId) => void;
  setSettingsSection: (section: SettingsRouteSection) => void;
};

/**
 * Router: adres (#/…) odzwierciedla zakładkę i sekcję. replaceState nie dokłada wpisów do historii
 * przeglądarki — Wstecz/Dalej obsługuje własna historia zakładek — i nie wywołuje hashchange.
 * Zmiana adresu z zewnątrz (hashchange) przełącza zakładkę.
 */
export function useHashRouteSync({ tab, wealthSection, settingsSection, setTab, setWealthSection, setSettingsSection }: RouteState): void {
  useEffect(() => {
    const hash = buildRouteHash({ tab, wealthSection, settingsSection });
    if (window.location.hash !== hash) window.history.replaceState(window.history.state, '', hash);
  }, [tab, wealthSection, settingsSection]);
  useEffect(() => {
    const applyHash = (): void => {
      const route = parseRouteHash(window.location.hash);
      if (route.wealthSection) setWealthSection(route.wealthSection);
      if (route.settingsSection) setSettingsSection(route.settingsSection);
      setTab(route.tab);
    };
    window.addEventListener('hashchange', applyHash);
    return () => window.removeEventListener('hashchange', applyHash);
  }, []);
}

/** Numer pozycji paska bocznego dla skrótu Alt+1..9 (null, gdy klawisz nie jest skrótem). */
export function navShortcutTarget(event: Pick<KeyboardEvent, 'altKey' | 'ctrlKey' | 'metaKey' | 'key'>): TabId | null {
  if (!event.altKey || event.ctrlKey || event.metaKey) return null;
  const index = Number(event.key) - 1;
  if (Number.isInteger(index) && index >= 0 && index < NAV_ITEMS.length) return NAV_ITEMS[index]!.index;
  return null;
}

/** Czy klawisz otwiera wyszukiwarkę (Ctrl+K / Cmd+K, bez Alt i Shift). */
export function isPaletteShortcut(event: Pick<KeyboardEvent, 'altKey' | 'ctrlKey' | 'metaKey' | 'shiftKey' | 'key'>): boolean {
  return (event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && event.key.toLowerCase() === 'k';
}

/** Skróty Alt+1..9 (przejście do pozycji paska bocznego). */
export function useNavShortcuts(onNavigate: (tab: TabId) => void): void {
  const onNavigateRef = useRef(onNavigate);
  onNavigateRef.current = onNavigate;
  useEffect(() => {
    const handler = (event: KeyboardEvent): void => {
      const target = navShortcutTarget(event);
      if (target === null) return;
      event.preventDefault();
      onNavigateRef.current(target);
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, []);
}

/** Skrót Ctrl+K przełączający wyszukiwarkę; działa tylko po odblokowaniu aplikacji. */
export function usePaletteShortcut(enabled: boolean, toggle: () => void): void {
  const toggleRef = useRef(toggle);
  toggleRef.current = toggle;
  useEffect(() => {
    if (!enabled) return undefined;
    const handler = (event: KeyboardEvent): void => {
      if (!isPaletteShortcut(event)) return;
      event.preventDefault();
      toggleRef.current();
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [enabled]);
}
