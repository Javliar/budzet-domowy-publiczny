// Kredyty: zapis umowy i zdarzeń, harmonogram ze wspólnego silnika i aktualizacja powiązanego zobowiązania
// (saldo, rata, termin), dzięki czemu kredyt trafia do Majątku, wartości netto i przypomnień na Pulpicie.
import { randomUUID } from 'node:crypto';
import type { PrismaClient } from '../../infrastructure/persistence/generated';
import { loanStatus, overpaymentEffect } from '@shared/loanSchedule';
import { matchLoanPayments, paymentTolerance, type PaymentMatchResult } from '@shared/loanPayments';
import { loanEventInput, loanInput, loanToScheduleInput, type LoanDto, type LoanEventDto, type LoanEventSaveInput, type LoanSaveInput, type LoanSummaryDto } from '@shared/loans';

const toDate = (day: string) => new Date(`${day}T00:00:00.000Z`);
const toDay = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : null);
const todayIso = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Warsaw' });

type LoanRow = Awaited<ReturnType<PrismaClient['loan']['findFirstOrThrow']>> & { events: Array<Awaited<ReturnType<PrismaClient['loanEvent']['findFirstOrThrow']>>> };

function toDto(row: LoanRow): LoanDto {
  return {
    id: row.id, name: row.name, lender: row.lender, kind: row.kind as LoanDto['kind'], principalMinor: row.principalMinor.toString(), currency: row.currency,
    startDate: toDay(row.startDate), firstPaymentDate: toDay(row.firstPaymentDate)!, termMonths: row.termMonths, annualRateBps: row.annualRateBps,
    installmentType: row.installmentType as LoanDto['installmentType'], paymentAccountId: row.paymentAccountId, liabilityId: row.liabilityId, note: row.note,
    events: [...row.events].sort((a, b) => a.date.getTime() - b.date.getTime()).map((e): LoanEventDto => ({
      id: e.id, type: e.type as LoanEventDto['type'], date: toDay(e.date)!, amountMinor: e.amountMinor === null ? null : e.amountMinor.toString(),
      annualRateBps: e.annualRateBps, mode: e.mode as LoanEventDto['mode'], repeatMonthly: Boolean(e.repeatMonthly), untilDate: toDay(e.untilDate), feeBps: e.feeBps, note: e.note
    }))
  };
}

export function summarize(loan: LoanDto, today: string): LoanSummaryDto {
  const input = loanToScheduleInput(loan);
  const effect = overpaymentEffect(input);
  const schedule = effect.withOverpayments;
  return { ...loan, status: loanStatus(schedule, input.principalMinor, today), totals: schedule.totals, interestSavedMinor: effect.interestSavedMinor, monthsSaved: effect.monthsSaved, warnings: schedule.warnings };
}

export class LoanService {
  constructor(private readonly prisma: PrismaClient) {}

  async list(today = todayIso()): Promise<LoanSummaryDto[]> {
    const rows = await this.prisma.loan.findMany({ where: { isActive: true }, include: { events: true }, orderBy: { createdAt: 'asc' } });
    const result = rows.map((r) => summarize(toDto(r as LoanRow), today));
    for (const loan of result) await this.syncLiability(loan);
    return result;
  }

  async get(id: string): Promise<LoanDto> {
    return toDto(await this.prisma.loan.findUniqueOrThrow({ where: { id }, include: { events: true } }) as LoanRow);
  }

  async schedule(id: string, today = todayIso()) {
    const loan = await this.get(id);
    const effect = overpaymentEffect(loanToScheduleInput(loan));
    const payments = await this.matchPayments(loan, effect.withOverpayments.rows, today);
    return { loan, schedule: effect.withOverpayments, baseline: effect.baseline.totals, payments };
  }

  /** Raty potwierdzone obciążeniami konta spłaty (null, gdy kredyt nie ma konta spłaty). */
  private async matchPayments(loan: LoanDto, rows: Array<{ date: string; paymentMinor: number; holiday: boolean }>, today: string): Promise<PaymentMatchResult | null> {
    if (!loan.paymentAccountId) return null;
    const past = rows.filter((r) => r.date <= today);
    if (!past.length) return { matches: [], missing: [], pending: [], checked: 0 };
    const account = await this.prisma.account.findUnique({ where: { id: loan.paymentAccountId }, select: { currency: true } });
    if (account && account.currency !== loan.currency) return { matches: [], missing: [], pending: [], checked: 0, currencyMismatch: account.currency };
    const from = new Date(toDate(past[0]!.date).getTime() - 10 * 86_400_000), to = new Date(toDate(today).getTime() + 86_400_000);
    // Tylko obciążenia w zakresie możliwych rat (z tolerancją), żeby przy długim kredycie nie czytać całej historii konta.
    const amounts = past.filter((r) => !r.holiday && r.paymentMinor > 0).map((r) => r.paymentMinor);
    if (!amounts.length) return { matches: [], missing: [], pending: [], checked: 0 };
    const hi = Math.max(...amounts), lo = Math.min(...amounts);
    const txns = await this.prisma.transaction.findMany({
      where: { accountId: loan.paymentAccountId, deletedAt: null, currency: loan.currency, amountMinor: { gte: BigInt(-(hi + paymentTolerance(hi))), lte: BigInt(-Math.max(1, lo - paymentTolerance(lo))) }, bookingDate: { gte: from, lt: to } },
      select: { id: true, bookingDate: true, amountMinor: true }
    });
    return matchLoanPayments(past, txns.map((t) => ({ id: t.id, date: toDay(t.bookingDate)!, amountMinor: Number(t.amountMinor) })), today);
  }

  async save(raw: LoanSaveInput, today = todayIso()): Promise<LoanSummaryDto> {
    const input = loanInput.parse(raw);
    if (input.startDate && input.startDate > input.firstPaymentDate) throw new Error('Pierwsza rata nie może być przed wypłatą kredytu.');
    const data = {
      name: input.name, lender: input.lender || null, kind: input.kind, principalMinor: BigInt(input.principalMinor), currency: input.currency,
      startDate: input.startDate ? toDate(input.startDate) : null, firstPaymentDate: toDate(input.firstPaymentDate), termMonths: input.termMonths,
      annualRateBps: input.annualRateBps, installmentType: input.installmentType, paymentAccountId: input.paymentAccountId || null, note: input.note || null, updatedAt: new Date()
    };
    let id = input.id;
    if (id) {
      const existing = await this.prisma.loan.findUniqueOrThrow({ where: { id } });
      await this.prisma.loan.update({ where: { id }, data: { ...data, liabilityId: input.liabilityId === undefined ? existing.liabilityId : input.liabilityId || existing.liabilityId } });
    } else {
      id = randomUUID();
      const liabilityId = input.liabilityId || await this.createLiability(input.name, input.kind, input.currency, BigInt(input.principalMinor));
      await this.prisma.loan.create({ data: { id, ...data, liabilityId, createdAt: new Date() } });
    }
    const loan = summarize(await this.get(id), today);
    await this.syncLiability(loan);
    return loan;
  }

  /** Usuwa kredyt i jego zdarzenia; powiązane zobowiązanie zostaje ukryte (jak przy usuwaniu w Majątku). */
  async remove(id: string): Promise<{ deleted: true }> {
    const loan = await this.prisma.loan.findUniqueOrThrow({ where: { id } });
    await this.prisma.loan.delete({ where: { id } });
    if (loan.liabilityId) await this.prisma.liability.updateMany({ where: { id: loan.liabilityId }, data: { isActive: false, updatedAt: new Date() } });
    return { deleted: true };
  }

  async addEvent(raw: LoanEventSaveInput, today = todayIso()): Promise<LoanSummaryDto> {
    const e = loanEventInput.parse(raw);
    const loan = await this.get(e.loanId);
    if (e.date < (loan.startDate ?? loan.firstPaymentDate.slice(0, 8) + '01')) throw new Error('Zdarzenie nie może być przed uruchomieniem kredytu.');
    if (e.type === 'OVERPAYMENT' && e.untilDate && e.untilDate < e.date) throw new Error('Data końca nadpłat musi być po dacie startu.');
    await this.prisma.loanEvent.create({
      data: {
        id: randomUUID(), loanId: e.loanId, type: e.type, date: toDate(e.date), note: e.note || null, createdAt: new Date(),
        amountMinor: e.type === 'OVERPAYMENT' || e.type === 'BALANCE' ? BigInt(e.amountMinor) : null,
        annualRateBps: e.type === 'RATE_CHANGE' ? e.annualRateBps : null,
        mode: e.type === 'OVERPAYMENT' ? e.mode : null,
        repeatMonthly: e.type === 'OVERPAYMENT' ? e.repeatMonthly : false,
        untilDate: e.type === 'OVERPAYMENT' && e.repeatMonthly && e.untilDate ? toDate(e.untilDate) : null,
        feeBps: e.type === 'OVERPAYMENT' ? e.feeBps ?? null : null
      }
    });
    const summary = summarize(await this.get(e.loanId), today);
    await this.syncLiability(summary);
    return summary;
  }

  async deleteEvent(id: string, today = todayIso()): Promise<LoanSummaryDto> {
    const event = await this.prisma.loanEvent.findUniqueOrThrow({ where: { id } });
    await this.prisma.loanEvent.delete({ where: { id } });
    const summary = summarize(await this.get(event.loanId), today);
    await this.syncLiability(summary);
    return summary;
  }

  private async createLiability(name: string, kind: string, currency: string, balance: bigint): Promise<string> {
    const id = randomUUID();
    await this.prisma.liability.create({ data: { id, name, type: kind === 'MORTGAGE' ? 'MORTGAGE' : 'LOAN', currentBalanceMinor: balance, currency, isActive: true, note: 'Aktualizowane z modułu Kredyty', createdAt: new Date(), updatedAt: new Date() } });
    return id;
  }

  /** Przenosi stan z harmonogramu do zobowiązania w Majątku. Spłacony kredyt ukrywa zobowiązanie. */
  private async syncLiability(loan: LoanSummaryDto): Promise<void> {
    if (!loan.liabilityId) return;
    const current = await this.prisma.liability.findUnique({ where: { id: loan.liabilityId } });
    if (!current) return;
    const s = loan.status;
    // Typ poprawiamy tylko między kredytem a hipoteką; inny typ wybrany w Majątku zostaje.
    const type: typeof current.type = current.type === 'MORTGAGE' || current.type === 'LOAN' ? (loan.kind === 'MORTGAGE' ? 'MORTGAGE' : 'LOAN') : current.type;
    const next = {
      name: loan.name,
      currency: loan.currency,
      type,
      currentBalanceMinor: BigInt(Math.max(0, s.balanceMinor)),
      monthlyPaymentMinor: s.next ? BigInt(s.next.paymentMinor) : null,
      dueDate: s.next ? toDate(s.next.date) : null,
      interestRateBps: s.currentRateBps,
      isActive: !s.finished
    };
    const same = current.name === next.name && current.currency === next.currency && current.type === next.type && current.currentBalanceMinor === next.currentBalanceMinor && current.monthlyPaymentMinor === next.monthlyPaymentMinor
      && toDay(current.dueDate) === toDay(next.dueDate) && current.interestRateBps === next.interestRateBps && current.isActive === next.isActive;
    if (!same) await this.prisma.liability.update({ where: { id: current.id }, data: { ...next, updatedAt: new Date() } });
  }
}

