import { describe, expect, it } from 'vitest';
import { focusEventKey, focusGroupCounts } from './focusEvents';

describe('tożsamość powiadomień centrum uwagi', () => {
  it('nie ukrywa nowej zmiany lub zdarzenia z innego dnia', () => {
    const event = { action: 'portfolio', title: 'AAPL: zmiana 6%', eventDate: '2026-10-11' };
    expect(focusEventKey(event)).not.toBe(focusEventKey({ ...event, title: 'AAPL: zmiana 8%' }));
    expect(focusEventKey(event)).not.toBe(focusEventKey({ ...event, eventDate: '2026-10-12' }));
  });
  it('rozróżnia kolejne terminy tej samej płatności', () => {
    const event = { id: 'rent', action: 'planner', title: 'Czynsz', eventDate: '2026-10-15' };
    expect(focusEventKey(event)).not.toBe(focusEventKey({ ...event, eventDate: '2026-11-15' }));
  });
});

describe('kategorie przypominajek', () => {
  it('liczy tylko niepuste kategorie, w stałej kolejności', () => {
    expect(focusGroupCounts([{ group: 'DATA' }, { group: 'PAYMENTS' }, { group: 'DATA' }])).toEqual([
      { key: 'PAYMENTS', label: 'Płatności i zobowiązania', count: 1 },
      { key: 'DATA', label: 'Jakość danych', count: 2 }
    ]);
  });
});
