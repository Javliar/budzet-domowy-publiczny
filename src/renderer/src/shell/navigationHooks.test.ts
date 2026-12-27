import { describe, expect, it } from 'vitest';
import { TAB } from '../navigation';
import { EMPTY_TAB_HISTORY, TAB_HISTORY_LIMIT, isPaletteShortcut, navShortcutTarget, recordTabVisit, stepTabHistory, type TabHistoryState } from './navigationHooks';
import { NAV_ITEMS } from './navConfig';

const visit = (...tabs: Parameters<typeof recordTabVisit>[1][]): TabHistoryState => tabs.reduce(recordTabVisit, EMPTY_TAB_HISTORY);

describe('historia zakładek', () => {
  it('zapisuje kolejne zakładki i pomija powtórzenie tej samej', () => {
    expect(visit(TAB.DASHBOARD, TAB.ACCOUNTS, TAB.ACCOUNTS)).toEqual({ stack: [TAB.DASHBOARD, TAB.ACCOUNTS], index: 1, navigating: false });
  });

  it('Wstecz cofa bez dopisywania wpisu, nowa zakładka ucina „przyszłość”', () => {
    const start = visit(TAB.DASHBOARD, TAB.ACCOUNTS, TAB.REPORTS);
    const back = stepTabHistory(start, -1)!;
    expect(back.tab).toBe(TAB.ACCOUNTS);
    const afterBack = recordTabVisit(back.history, back.tab);
    expect(afterBack).toEqual({ stack: [TAB.DASHBOARD, TAB.ACCOUNTS, TAB.REPORTS], index: 1, navigating: false });
    expect(stepTabHistory(afterBack, 1)?.tab).toBe(TAB.REPORTS);
    expect(recordTabVisit(afterBack, TAB.TAX).stack).toEqual([TAB.DASHBOARD, TAB.ACCOUNTS, TAB.TAX]);
  });

  it('nie wychodzi poza historię i pamięta najwyżej 50 kroków', () => {
    expect(stepTabHistory(visit(TAB.DASHBOARD), -1)).toBeNull();
    expect(stepTabHistory(EMPTY_TAB_HISTORY, 1)).toBeNull();
    const long = Array.from({ length: 60 }, (_, i) => (i % 2 === 0 ? TAB.DASHBOARD : TAB.ACCOUNTS)).reduce(recordTabVisit, EMPTY_TAB_HISTORY);
    expect(long.stack).toHaveLength(TAB_HISTORY_LIMIT);
    expect(long.index).toBe(TAB_HISTORY_LIMIT - 1);
  });
});

describe('skróty klawiszowe', () => {
  const key = (k: string, mods: Partial<Record<'altKey' | 'ctrlKey' | 'metaKey' | 'shiftKey', boolean>> = {}) => ({ key: k, altKey: false, ctrlKey: false, metaKey: false, shiftKey: false, ...mods });

  it('Alt+1..9 prowadzi do kolejnych pozycji paska bocznego', () => {
    expect(navShortcutTarget(key('1', { altKey: true }))).toBe(NAV_ITEMS[0]!.index);
    expect(navShortcutTarget(key('9', { altKey: true }))).toBe(NAV_ITEMS[8]!.index);
    expect(navShortcutTarget(key('1'))).toBeNull();
    expect(navShortcutTarget(key('1', { altKey: true, ctrlKey: true }))).toBeNull();
    expect(navShortcutTarget(key('0', { altKey: true }))).toBeNull();
  });

  it('Ctrl+K i Cmd+K otwierają wyszukiwarkę, z Shift lub Alt — nie', () => {
    expect(isPaletteShortcut(key('k', { ctrlKey: true }))).toBe(true);
    expect(isPaletteShortcut(key('K', { metaKey: true }))).toBe(true);
    expect(isPaletteShortcut(key('k', { ctrlKey: true, shiftKey: true }))).toBe(false);
    expect(isPaletteShortcut(key('k'))).toBe(false);
  });
});
