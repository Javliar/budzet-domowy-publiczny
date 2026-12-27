// Kontrakty modułu kredytów: walidacja wejścia (tRPC) i typy odpowiedzi.
import { z } from 'zod';
import type { InstallmentType, LoanEventInput, LoanSchedule, OverpaymentMode } from './loanSchedule';

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Podaj datę w formacie RRRR-MM-DD.');
const minor = z.string().regex(/^\d{1,16}$/, 'Podaj nieujemną kwotę.');
const bps = z.number().int().min(0, 'Oprocentowanie nie może być ujemne.').max(10000, 'Oprocentowanie wygląda na zbyt wysokie.');

export const LOAN_KINDS = ['MORTGAGE', 'CASH', 'CAR', 'OTHER'] as const;
export type LoanKind = typeof LOAN_KINDS[number];
export const LOAN_KIND_LABELS: Record<LoanKind, string> = { MORTGAGE: 'Hipoteczny', CASH: 'Gotówkowy', CAR: 'Samochodowy', OTHER: 'Inny' };

export const loanInput = z.object({
  id: z.string().uuid().optional(),
  name: z.string().trim().min(1, 'Podaj nazwę kredytu.').max(120),
  lender: z.string().trim().max(120).nullish(),
  kind: z.enum(LOAN_KINDS),
  principalMinor: minor.refine((v) => BigInt(v) > 0n, 'Podaj kwotę kredytu.'),
  currency: z.string().regex(/^[A-Z]{3}$/).default('PLN'),
  startDate: day.nullish(),
  firstPaymentDate: day,
  termMonths: z.number().int().min(1, 'Podaj liczbę rat.').max(600, 'Maksymalnie 600 rat (50 lat).'),
  annualRateBps: bps,
  installmentType: z.enum(['ANNUITY', 'DECREASING']),
  paymentAccountId: z.string().min(1).max(160).nullish(),
  /** Istniejące zobowiązanie z Majątku do powiązania; bez niego moduł tworzy nowe. */
  liabilityId: z.string().min(1).max(160).nullish(),
  note: z.string().max(2000).nullish()
});
export type LoanSaveInput = z.input<typeof loanInput>;

export const loanEventInput = z.discriminatedUnion('type', [
  z.object({ loanId: z.string().uuid(), type: z.literal('RATE_CHANGE'), date: day, annualRateBps: bps, note: z.string().max(500).nullish() }),
  z.object({ loanId: z.string().uuid(), type: z.literal('OVERPAYMENT'), date: day, amountMinor: minor.refine((v) => BigInt(v) > 0n, 'Podaj kwotę nadpłaty.'), mode: z.enum(['REDUCE_TERM', 'REDUCE_INSTALLMENT']), repeatMonthly: z.boolean().default(false), untilDate: day.nullish(), feeBps: z.number().int().min(0).max(1000).nullish(), note: z.string().max(500).nullish() }),
  z.object({ loanId: z.string().uuid(), type: z.literal('PAYMENT_HOLIDAY'), date: day, note: z.string().max(500).nullish() }),
  z.object({ loanId: z.string().uuid(), type: z.literal('BALANCE'), date: day, amountMinor: minor, note: z.string().max(500).nullish() })
]);
export type LoanEventSaveInput = z.input<typeof loanEventInput>;

export type LoanEventDto = { id: string; type: LoanEventInput['type']; date: string; amountMinor: string | null; annualRateBps: number | null; mode: OverpaymentMode | null; repeatMonthly: boolean; untilDate: string | null; feeBps: number | null; note: string | null };

export type LoanDto = {
  id: string; name: string; lender: string | null; kind: LoanKind; principalMinor: string; currency: string;
  startDate: string | null; firstPaymentDate: string; termMonths: number; annualRateBps: number; installmentType: InstallmentType;
  paymentAccountId: string | null; liabilityId: string | null; note: string | null;
  events: LoanEventDto[];
};

export type LoanSummaryDto = LoanDto & {
  status: {
    balanceMinor: number; paidInstallments: number; remainingInstallments: number; interestPaidMinor: number; principalPaidMinor: number; progressPct: number;
    next: { date: string; paymentMinor: number; interestMinor: number; principalMinor: number; annualRateBps: number } | null;
    currentRateBps: number | null; finished: boolean;
  };
  totals: LoanSchedule['totals'];
  interestSavedMinor: number;
  monthsSaved: number;
  warnings: string[];
};

/** Zamienia zapisany kredyt na wejście silnika harmonogramu. */
export function loanToScheduleInput(loan: Pick<LoanDto, 'principalMinor' | 'firstPaymentDate' | 'termMonths' | 'annualRateBps' | 'installmentType' | 'events'>) {
  return {
    principalMinor: Number(loan.principalMinor),
    firstPaymentDate: loan.firstPaymentDate,
    termMonths: loan.termMonths,
    annualRateBps: loan.annualRateBps,
    installmentType: loan.installmentType,
    events: loan.events.map((e): LoanEventInput => {
      switch (e.type) {
        case 'RATE_CHANGE': return { type: 'RATE_CHANGE', date: e.date, annualRateBps: e.annualRateBps ?? 0 };
        case 'OVERPAYMENT': return { type: 'OVERPAYMENT', date: e.date, amountMinor: Number(e.amountMinor ?? 0), mode: e.mode ?? 'REDUCE_TERM', repeatMonthly: e.repeatMonthly, untilDate: e.untilDate, feeBps: e.feeBps ?? 0 };
        case 'PAYMENT_HOLIDAY': return { type: 'PAYMENT_HOLIDAY', date: e.date };
        default: return { type: 'BALANCE', date: e.date, balanceMinor: Number(e.amountMinor ?? 0) };
      }
    })
  };
}
