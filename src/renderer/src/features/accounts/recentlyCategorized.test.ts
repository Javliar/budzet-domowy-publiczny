import { describe, expect, it } from 'vitest';
import { rememberCategorized, withRecentlyCategorized } from './recentlyCategorized';

const row = (id: string, categoryId: string | null = null) => ({ source: { id, categoryId }, title: id });

describe('wiersze z kategorią przypisaną w tej sesji', () => {
  it('wiersz znikający z filtra „Brak” zostaje na swoim miejscu z nową kategorią', () => {
    const before = [row('a'), row('b'), row('c')];
    const sticky = rememberCategorized(new Map(), before[1]!, 1, 'cat-1');
    const after = withRecentlyCategorized([row('a'), row('c')], sticky);
    expect(after.map((r) => r.source.id)).toEqual(['a', 'b', 'c']);
    expect(after[1]!.source.categoryId).toBe('cat-1');
  });
  it('nie dubluje wiersza, który serwer nadal zwraca', () => {
    const sticky = rememberCategorized(new Map(), row('a'), 0, 'cat-1');
    expect(withRecentlyCategorized([row('a', 'cat-1'), row('b')], sticky).map((r) => r.source.id)).toEqual(['a', 'b']);
  });
  it('kilka przypisań po kolei i lista krótsza niż indeks', () => {
    let sticky = rememberCategorized(new Map(), row('a'), 0, 'x');
    sticky = rememberCategorized(sticky, row('d'), 3, 'y');
    expect(withRecentlyCategorized([row('b')], sticky).map((r) => r.source.id)).toEqual(['a', 'b', 'd']);
  });
});
