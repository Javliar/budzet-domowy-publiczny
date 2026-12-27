// Zwijany pasek boczny (układ B): stan zapamiętany w ustawieniach okna (to preferencja wyglądu, bez danych finansowych).
import { useCallback, useState } from 'react';

export const SIDEBAR_COLLAPSED_KEY = 'budzet-domowy:sidebar-collapsed';
/** Stan początkowy: zwinięty tylko wtedy, gdy użytkownik sam go zwinął (bez samoczynnego zwijania — nazwy pozycji widać od razu). */
export function initialSidebarCollapsed(stored: string | null): boolean {
  return stored === '1';
}

export function useSidebarCollapsed(): [boolean, () => void] {
  const [collapsed, setCollapsed] = useState(() => {
    let stored: string | null = null;
    try { stored = window.localStorage.getItem(SIDEBAR_COLLAPSED_KEY); } catch { /* brak pamięci okna — domyślny stan */ }
    return initialSidebarCollapsed(stored);
  });
  const toggle = useCallback(() => setCollapsed((current) => {
    const next = !current;
    try { window.localStorage.setItem(SIDEBAR_COLLAPSED_KEY, next ? '1' : '0'); } catch { /* wybór zadziała do zamknięcia okna */ }
    return next;
  }), []);
  return [collapsed, toggle];
}
