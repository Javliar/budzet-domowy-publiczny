import { describe, expect, it } from 'vitest';
import { filterSortRows } from './tableTools';

describe('sortowanie dat w tabelach', () => {
  it('sortuje polskie daty kalendarzowo, a nie alfabetycznie', () => {
    const rows = [
      { date: '15 cze 2025' },
      { date: '14 lip 2026' },
      { date: '15 cze 2026' },
      { date: '15 lip 2026' }
    ];
    expect(filterSortRows(rows, {}, 'date', 'desc', (row) => row.date).map((row) => row.date)).toEqual([
      '15 lip 2026',
      '14 lip 2026',
      '15 cze 2026',
      '15 cze 2025'
    ]);
  });

  it('obsługuje też daty numeryczne używane przez filtry', () => {
    const rows = [{ date: '02.01.2026' }, { date: '15.12.2025' }, { date: '01.02.2026' }];
    expect(filterSortRows(rows, {}, 'date', 'asc', (row) => row.date).map((row) => row.date)).toEqual([
      '15.12.2025',
      '02.01.2026',
      '01.02.2026'
    ]);
  });
});
