// Wpłaty na IKE/IKZE dla rachunków bez raportu brokera (np. IKZE w obligacjach skarbowych, konto oszczędnościowe).
// Raport XTB (XtbCashOperation) pokrywa tylko rachunki maklerskie — tu bierzemy księgę aplikacji:
//  1) przelewy na rachunek: wpływy typu TRANSFER na samym rachunku albo przelewy wewnętrzne z innego konta
//     z tym rachunkiem jako kontem przeciwnym (kwota < 0 po stronie konta źródłowego), bez podwójnego liczenia pary.
//     Przychody (INCOME) na rachunku to odsetki, kapitalizacje i wykupy — wpłatami nie są;
//  2) gdy przelewów nie ma — zakupy obligacji na tym rachunku (nominał × liczba) w danym okresie minus obligacje
//     wykupione w tym okresie (zakup za pieniądze z wykupu wewnątrz IKZE nie jest nową wpłatą). To szacunek.
// Źródła nie są sumowane (zakup obligacji zwykle jest opłacony właśnie tym przelewem).

export type LedgerDepositSource = 'TRANSFERS' | 'BOND_PURCHASES' | 'NONE';
export type LedgerDeposit = { amountMinor: bigint; operations: number; source: LedgerDepositSource };

type Tx = { id: string; accountId: string; counterAccountId: string | null; amountMinor: bigint; type: string; transferGroupId?: string | null; bookingDate: Date };
type BondRow = { accountId: string | null; nominalValueMinor: bigint; quantity: number; purchaseDate: Date; redeemedAt?: Date | null; currency?: string };

export type LedgerDepositDb = {
  transaction: { findMany(args: unknown): Promise<Tx[]> };
  bond: { findMany(args: unknown): Promise<BondRow[]> };
};

/** Czysta logika: wpłaty na rachunki `accountIds` w okresie [from, to). */
export function ledgerDepositsFromRows(accountIds: readonly string[], transactions: readonly Tx[], bonds: readonly BondRow[], range?: { from: Date; to: Date }, pensionIds: ReadonlySet<string> = new Set()): Map<string, LedgerDeposit> {
  const inRange = (date: Date | null | undefined) => Boolean(date) && (!range || (date!.getTime() >= range.from.getTime() && date!.getTime() < range.to.getTime()));
  const out = new Map<string, LedgerDeposit>();
  for (const accountId of accountIds) {
    // Wpływy zapisane na samym rachunku (wyciąg rachunku IKZE).
    const own = transactions.filter((t) => t.accountId === accountId && BigInt(t.amountMinor) > 0n && t.type === 'TRANSFER');
    // Przelewy z innego konta wskazujące ten rachunek; pomijamy te, które mają już parę po stronie rachunku.
    const ownGroups = new Set(own.map((t) => t.transferGroupId).filter((g): g is string => Boolean(g)));
    const incoming = transactions.filter((t) => t.accountId !== accountId && t.counterAccountId === accountId && BigInt(t.amountMinor) < 0n && !(t.transferGroupId && ownGroups.has(t.transferGroupId)));
    // Przeniesienie z innego IKE/IKZE tej samej osoby nie jest nową wpłatą — liczy się już na rachunku źródłowym.
    const fromPension = (id: string | null) => !!id && id !== accountId && pensionIds.has(id);
    const movedGroups = new Set(transactions.filter((t) => fromPension(t.accountId) && t.transferGroupId).map((t) => t.transferGroupId!));
    const fresh = own.filter((t) => !fromPension(t.counterAccountId) && !(t.transferGroupId && movedGroups.has(t.transferGroupId)));
    const paid = incoming.filter((t) => !fromPension(t.accountId));
    const transfers = [...fresh.map((t) => BigInt(t.amountMinor)), ...paid.map((t) => -BigInt(t.amountMinor))];
    if (transfers.length) {
      out.set(accountId, { amountMinor: transfers.reduce((n, v) => n + v, 0n), operations: transfers.length, source: 'TRANSFERS' });
      continue;
    }
    // Same przeniesienia: zakupy za przeniesione pieniądze też nie są wpłatą.
    if (own.length + incoming.length) {
      out.set(accountId, { amountMinor: 0n, operations: 0, source: 'NONE' });
      continue;
    }
    const pln = bonds.filter((b) => b.accountId === accountId && (b.currency ?? 'PLN') === 'PLN');
    const purchases = pln.filter((b) => inRange(b.purchaseDate));
    const redeemed = pln.filter((b) => inRange(b.redeemedAt));
    if (purchases.length) {
      const value = (list: BondRow[]) => list.reduce((n, b) => n + BigInt(b.nominalValueMinor) * BigInt(b.quantity), 0n);
      const net = value(purchases) - value(redeemed);
      out.set(accountId, { amountMinor: net > 0n ? net : 0n, operations: purchases.length, source: 'BOND_PURCHASES' });
      continue;
    }
    out.set(accountId, { amountMinor: 0n, operations: 0, source: 'NONE' });
  }
  return out;
}

/** Pobiera transakcje i obligacje z bazy dla okresu i liczy wpłaty (kwoty w PLN; rachunki IKE/IKZE są złotowe). */
export async function ledgerPensionDeposits(db: LedgerDepositDb, accountIds: readonly string[], from: Date, to: Date, pensionIds: ReadonlySet<string> = new Set()): Promise<Map<string, LedgerDeposit>> {
  if (!accountIds.length) return new Map();
  const ids = [...accountIds];
  const [transactions, bonds] = await Promise.all([
    db.transaction.findMany({
      where: { deletedAt: null, bookingDate: { gte: from, lt: to }, OR: [{ accountId: { in: ids } }, { counterAccountId: { in: ids } }] },
      select: { id: true, accountId: true, counterAccountId: true, amountMinor: true, type: true, transferGroupId: true, bookingDate: true }
    }),
    db.bond.findMany({ where: { accountId: { in: ids }, OR: [{ purchaseDate: { gte: from, lt: to } }, { redeemedAt: { gte: from, lt: to } }] }, select: { accountId: true, nominalValueMinor: true, quantity: true, purchaseDate: true, redeemedAt: true } })
  ]);
  return ledgerDepositsFromRows(ids, transactions, bonds, { from, to }, pensionIds);
}

/** Granice roku podatkowego w czasie polskim (1 stycznia 00:00 – 1 stycznia następnego roku). */
export function polishYearRange(year: number): { from: Date; to: Date } {
  const start = (y: number) => { const utc = new Date(Date.UTC(y, 0, 1)); const offset = new Date(utc.toLocaleString('en-US', { timeZone: 'Europe/Warsaw' })).getTime() - new Date(utc.toLocaleString('en-US', { timeZone: 'UTC' })).getTime(); return new Date(utc.getTime() - offset); };
  return { from: start(year), to: start(year + 1) };
}
