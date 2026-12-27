import { describe, expect, it } from 'vitest';
import { matchLoanPayments } from './loanPayments';

const rows = [
  { date: '2026-10-10', paymentMinor: 215_877 },
  { date: '2026-11-10', paymentMinor: 215_877 },
  { date: '2026-12-10', paymentMinor: 215_877 },
  { date: '2027-01-10', paymentMinor: 215_877 }
];

describe('dopasowanie rat do transakcji konta', () => {
  it('rata zapłacona dzień później i z ubezpieczeniem w tolerancji jest potwierdzona', () => {
    const r = matchLoanPayments(rows, [
      { id: 'a', date: '2026-10-11', amountMinor: -215_877 },
      { id: 'b', date: '2026-11-09', amountMinor: -219_000 }, // +31,23 zł (ubezpieczenie) mieści się w 2%
      { id: 'c', date: '2026-12-10', amountMinor: 215_877 } // wpływ, nie rata
    ], '2026-12-12');
    expect(r.checked).toBe(3);
    expect(r.matches.map((m) => [m.date, m.transactionId])).toEqual([['2026-10-10', 'a'], ['2026-11-10', 'b']]);
    expect(r.matches[1]!.differenceMinor).toBe(3_123);
    expect(r.missing).toEqual([]);
    expect(r.pending).toEqual(['2026-12-10']); // 2 dni temu — bank mógł jeszcze nie zaksięgować
  });

  it('jedna transakcja nie potwierdza dwóch rat, a odległa data lub inna kwota nie pasują', () => {
    const r = matchLoanPayments(rows.slice(0, 2), [
      { id: 'a', date: '2026-10-25', amountMinor: -215_877 }, // 15 dni od 10.10 i od 10.11
      { id: 'b', date: '2026-11-10', amountMinor: -150_000 }
    ], '2026-12-12');
    expect(r.matches).toEqual([]);
    expect(r.missing).toEqual(['2026-10-10', '2026-11-10']);
  });

  it('wakacje kredytowe i przyszłe raty nie są sprawdzane', () => {
    const r = matchLoanPayments([{ ...rows[0]!, holiday: true }, ...rows.slice(1)], [], '2026-11-30');
    expect(r.checked).toBe(1);
    expect(r.missing).toEqual(['2026-11-10']);
    expect(r.pending).toEqual([]);
  });
});
