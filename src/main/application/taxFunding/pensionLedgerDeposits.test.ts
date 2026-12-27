import { describe, expect, it, vi } from 'vitest';
import { ledgerDepositsFromRows, ledgerPensionDeposits, polishYearRange } from './pensionLedgerDeposits';

// Dane demonstracyjne: rachunek „IKZE obligacje demo” i konto osobiste demo.
const IKZE = 'ikze-obligacje-demo';
const ROR = 'konto-osobiste-demo';
const d = (s: string) => new Date(`${s}T10:00:00Z`);
const tx = (over: Partial<{ id: string; accountId: string; counterAccountId: string | null; amountMinor: bigint; type: string; transferGroupId: string | null; bookingDate: Date }>) => ({ id: 'tx', accountId: ROR, counterAccountId: null, amountMinor: 0n, type: 'EXPENSE', transferGroupId: null, bookingDate: d('2026-03-01'), ...over });

describe('wpłaty IKE/IKZE z księgi aplikacji (rachunki bez raportu brokera)', () => {
  it('zakup obligacji na rachunku IKZE liczy się jako wpłata, gdy nie ma przelewów', () => {
    const result = ledgerDepositsFromRows([IKZE], [], [{ accountId: IKZE, nominalValueMinor: 10_000n, quantity: 50, purchaseDate: d('2026-05-04') }]);
    expect(result.get(IKZE)).toEqual({ amountMinor: 500_000n, operations: 1, source: 'BOND_PURCHASES' });
  });

  it('przelew z konta osobistego na IKZE liczy się raz, nawet gdy jest też zakup obligacji', () => {
    const transactions = [tx({ id: 'out', accountId: ROR, counterAccountId: IKZE, amountMinor: -500_000n, type: 'TRANSFER', transferGroupId: 'g1' })];
    const bonds = [{ accountId: IKZE, nominalValueMinor: 10_000n, quantity: 50, purchaseDate: d('2026-05-04') }];
    expect(ledgerDepositsFromRows([IKZE], transactions, bonds).get(IKZE)).toEqual({ amountMinor: 500_000n, operations: 1, source: 'TRANSFERS' });
  });

  it('para przelewu (wypływ z ROR i wpływ na IKZE) nie jest liczona podwójnie', () => {
    const transactions = [
      tx({ id: 'out', accountId: ROR, counterAccountId: IKZE, amountMinor: -300_000n, type: 'TRANSFER', transferGroupId: 'g1' }),
      tx({ id: 'in', accountId: IKZE, counterAccountId: ROR, amountMinor: 300_000n, type: 'TRANSFER', transferGroupId: 'g1' })
    ];
    expect(ledgerDepositsFromRows([IKZE], transactions, []).get(IKZE)).toEqual({ amountMinor: 300_000n, operations: 1, source: 'TRANSFERS' });
  });

  it('wydatki na rachunku IKZE i przelewy na inne konta nie są wpłatami', () => {
    const transactions = [
      tx({ id: 'e', accountId: IKZE, amountMinor: -10_000n, type: 'EXPENSE' }),
      tx({ id: 'other', accountId: ROR, counterAccountId: 'inne-konto-demo', amountMinor: -50_000n, type: 'TRANSFER' }),
      tx({ id: 'corr', accountId: IKZE, amountMinor: 1_000n, type: 'CORRECTION' })
    ];
    expect(ledgerDepositsFromRows([IKZE], transactions, []).get(IKZE)).toEqual({ amountMinor: 0n, operations: 0, source: 'NONE' });
  });

  it('odsetki i kapitalizacje (INCOME) na rachunku IKZE nie są wpłatami', () => {
    const transactions = [tx({ id: 'in', accountId: IKZE, amountMinor: 500_000n, type: 'TRANSFER' }), ...Array.from({ length: 12 }, (_, i) => tx({ id: `odsetki-${i}`, accountId: IKZE, amountMinor: 1_500n, type: 'INCOME' }))];
    expect(ledgerDepositsFromRows([IKZE], transactions, []).get(IKZE)).toEqual({ amountMinor: 500_000n, operations: 1, source: 'TRANSFERS' });
  });

  it('zakup obligacji za pieniądze z wykupu w tym samym roku nie jest nową wpłatą', () => {
    const range = polishYearRange(2026);
    const bonds = [
      { accountId: IKZE, nominalValueMinor: 10_000n, quantity: 100, purchaseDate: d('2022-03-01'), redeemedAt: d('2026-03-01') },
      { accountId: IKZE, nominalValueMinor: 10_000n, quantity: 100, purchaseDate: d('2026-03-02') },
      { accountId: IKZE, nominalValueMinor: 10_000n, quantity: 30, purchaseDate: d('2026-06-02') }
    ];
    expect(ledgerDepositsFromRows([IKZE], [], bonds, range).get(IKZE)).toEqual({ amountMinor: 300_000n, operations: 2, source: 'BOND_PURCHASES' });
    expect(ledgerDepositsFromRows([IKZE], [], bonds.slice(0, 2), range).get(IKZE)?.amountMinor).toBe(0n);
  });

  it('pobiera z bazy tylko nieusunięte transakcje i obligacje z danego okresu', async () => {
    const db = { transaction: { findMany: vi.fn(async (_args: unknown) => []) }, bond: { findMany: vi.fn(async (_args: unknown) => [{ accountId: IKZE, nominalValueMinor: 10_000n, quantity: 3, purchaseDate: d('2026-02-01') }]) } };
    const { from, to } = polishYearRange(2026);
    const result = await ledgerPensionDeposits(db, [IKZE], from, to);
    expect(result.get(IKZE)?.amountMinor).toBe(30_000n);
    expect(db.transaction.findMany.mock.calls[0]![0]).toMatchObject({ where: { deletedAt: null, bookingDate: { gte: from, lt: to } } });
    expect(db.bond.findMany.mock.calls[0]![0]).toMatchObject({ where: { accountId: { in: [IKZE] }, OR: [{ purchaseDate: { gte: from, lt: to } }, { redeemedAt: { gte: from, lt: to } }] } });
  });

  it('rok podatkowy liczony w czasie polskim (zima: UTC+1)', () => {
    const { from, to } = polishYearRange(2026);
    expect(from.toISOString()).toBe('2025-12-31T23:00:00.000Z');
    expect(to.toISOString()).toBe('2026-12-31T23:00:00.000Z');
  });
});
