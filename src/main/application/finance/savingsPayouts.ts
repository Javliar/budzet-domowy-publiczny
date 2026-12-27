import { randomUUID } from 'node:crypto';
import type { PrismaClient } from '@main/infrastructure/persistence/generated';
import type { SavingsPayoutDto, WithdrawSavingInputDto } from '@shared/types/dto';
import { Transaction } from '@main/domain/banking/Transaction';
import { Money } from '@main/domain/shared/Money';

export const SAVINGS_PAYOUTS_KEY = 'savings_payouts_v1';
export async function readSavingsPayouts(prisma: PrismaClient): Promise<SavingsPayoutDto[]> {
  const setting = await prisma.appSetting.findUnique({ where: { key: SAVINGS_PAYOUTS_KEY } });
  if (!setting) return [];
  const data: unknown = JSON.parse(setting.value);
  if (!Array.isArray(data)) throw new Error('Nie można odczytać historii wypłat oszczędności.');
  return data as SavingsPayoutDto[];
}

export async function settleSaving(prisma: PrismaClient, input: WithdrawSavingInputDto, product: { name: string; currency: string; totalValueMinor?: string }, markClosed?: (tx: PrismaClient) => Promise<unknown>): Promise<SavingsPayoutDto> {
  const amount = BigInt(input.amountMinor);
  const date = new Date(input.date);
  if (amount <= 0n || !Number.isFinite(date.getTime()) || date > new Date()) throw new Error('Podaj dodatnią kwotę i prawidłową datę wypłaty, nie późniejszą niż dzisiaj.');
  return prisma.$transaction(async tx => {
    const payouts = await readSavingsPayouts(tx as PrismaClient);
    const retry = input.requestId ? payouts.find(p => p.requestId === input.requestId) : undefined;
    if (retry) {
      if (retry.kind !== input.kind || retry.productId !== input.productId || retry.accountId !== input.accountId || retry.amountMinor !== input.amountMinor) throw new Error('Ta wypłata została już zapisana z innymi danymi. Otwórz formularz ponownie.');
      return retry;
    }
    const history = payouts.filter(p => p.kind === input.kind && p.productId === input.productId);
    const previous = history.find(p => !p.isPartial);
    const paid = history.reduce((sum, p) => sum + BigInt(p.amountMinor), 0n);
    const remaining = product.totalValueMinor === undefined ? null : BigInt(product.totalValueMinor) - paid;
    const isPartial = input.kind === 'DEPOSIT' && input.closeProduct === false && remaining !== null && amount < remaining;
    if (!previous && remaining !== null && input.closeProduct === false && amount > remaining) throw new Error('Kwota wypłaty przekracza pozostałą wartość lokaty. Jeśli to końcowe rozliczenie z inną kwotą odsetek, zaznacz rozliczenie całości.');
    if (previous && !input.transactionId) throw new Error('Te oszczędności zostały już wypłacone.');
    if (previous && (previous.accountId !== input.accountId || previous.amountMinor !== input.amountMinor)) throw new Error('Przelew musi pasować do zapisanej wypłaty.');
    const account = await tx.account.findUnique({ where: { id: input.accountId } });
    if (!account || account.deletedAt || !account.isActive || ['INVESTMENT', 'BOND'].includes(account.type)) throw new Error('Wybierz aktywne konto bankowe do wypłaty.');
    if (account.currency !== product.currency) throw new Error('Konto wypłaty musi być w tej samej walucie co oszczędności.');
    let transactionId = input.transactionId || randomUUID();
    if (input.transactionId) {
      const existing = await tx.transaction.findUnique({ where: { id: input.transactionId } });
      if (!existing || existing.deletedAt || existing.accountId !== account.id || existing.currency !== product.currency || existing.amountMinor !== amount) throw new Error('Wybrany przelew nie pasuje do konta i kwoty wypłaty.');
      if (previous?.transactionId === existing.id) return previous;
      if (payouts.some(p => p.transactionId === existing.id)) throw new Error('Ten przelew jest już przypisany do innej wypłaty.');
      if (previous) {
        const placeholder = await tx.transaction.findUnique({ where: { id: previous.transactionId } });
        if (!placeholder || placeholder.importBatchId || placeholder.note !== `savings-payout:${input.kind}:${input.productId}`) throw new Error('Wypłata jest już połączona z historią banku.');
        await tx.transaction.delete({ where: { id: placeholder.id } });
      }
      await tx.transaction.update({ where: { id: existing.id }, data: { type: 'TRANSFER', isInternalTransfer: true } });
    } else {
      const description = `Wypłata oszczędności: ${product.name}`;
      await tx.transaction.create({ data: {
        id: transactionId, accountId: account.id, operationDate: date, bookingDate: date,
        description, transactionTitle: description, operationType: 'Wypłata oszczędności',
        amountMinor: amount, currency: product.currency, type: 'TRANSFER', isInternalTransfer: true,
        dedupHash: Transaction.computeDedupHash({ accountId: account.id, bookingDate: date, amount: Money.ofMinor(amount, product.currency), description, deduplicationKey: `${input.kind}:${input.productId}:${transactionId}` }),
        note: `savings-payout:${input.kind}:${input.productId}`
      } });
    }
    if (markClosed) await markClosed(tx as PrismaClient);
    const payout: SavingsPayoutDto = { kind: input.kind, productId: input.productId, accountId: account.id, amountMinor: amount.toString(), currency: product.currency, date: date.toISOString(), transactionId, name: product.name, ...(input.kind === 'DEPOSIT' ? { isPartial } : {}), ...(input.requestId ? { requestId: input.requestId } : {}) };
    const updated = [...payouts.filter(p => p !== previous), payout];
    await tx.appSetting.upsert({ where: { key: SAVINGS_PAYOUTS_KEY }, create: { key: SAVINGS_PAYOUTS_KEY, value: JSON.stringify(updated) }, update: { value: JSON.stringify(updated) } });
    return payout;
  });
}

export function canReconcileSavingsPayout(payout: SavingsPayoutDto, row: { accountId: string; amountMinor: bigint; currency: string; bookingDate: Date; description: string; counterpartyName?: string | null; transactionTitle?: string | null }): boolean {
  const text = `${row.description} ${row.counterpartyName ?? ''} ${row.transactionTitle ?? ''}`.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/ł/g, 'l');
  const name = payout.name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/ł/g, 'l');
  const recognizesSaving = /lokat|obligacj|wykup|oszczed|deposit|redemption/.test(text) || (name.length >= 4 && text.includes(name));
  return recognizesSaving && payout.accountId === row.accountId && payout.currency === row.currency && BigInt(payout.amountMinor) === row.amountMinor
    && Math.abs(new Date(payout.date).getTime() - row.bookingDate.getTime()) <= 7 * 86400000;
}
