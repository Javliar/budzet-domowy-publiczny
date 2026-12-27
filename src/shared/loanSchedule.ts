// Harmonogram kredytu: raty równe (annuitetowe) albo malejące, zmiany oprocentowania, nadpłaty
// (jednorazowe i comiesięczne, ze skróceniem okresu albo obniżeniem raty), wakacje kredytowe i korekta salda.
// Kwoty w groszach (liczby całkowite), oprocentowanie w punktach bazowych (725 = 7,25% w skali roku).
//
// Uproszczenia (opisane też w interfejsie): odsetki liczone metodą 30/360 (1/12 stopy rocznej na ratę);
// nadpłata księgowana po racie z okresu, w którym ją wpłacono; zmiana oprocentowania obowiązuje od pierwszej
// raty w dniu zmiany lub później. Bank może liczyć dni rzeczywiste — różnice to zwykle grosze lub złotówki.

export type InstallmentType = 'ANNUITY' | 'DECREASING';
export type OverpaymentMode = 'REDUCE_TERM' | 'REDUCE_INSTALLMENT';

export type LoanEventInput =
  | { type: 'RATE_CHANGE'; date: string; annualRateBps: number }
  | { type: 'OVERPAYMENT'; date: string; amountMinor: number; mode: OverpaymentMode; repeatMonthly?: boolean; untilDate?: string | null; feeBps?: number; feeFixedMinor?: number }
  | { type: 'PAYMENT_HOLIDAY'; date: string }
  | { type: 'BALANCE'; date: string; balanceMinor: number };

export type LoanInput = {
  principalMinor: number;
  firstPaymentDate: string;
  termMonths: number;
  annualRateBps: number;
  installmentType: InstallmentType;
  events: LoanEventInput[];
};

export type ScheduleRow = {
  n: number;
  date: string;
  annualRateBps: number;
  paymentMinor: number;
  interestMinor: number;
  principalMinor: number;
  overpaymentMinor: number;
  feeMinor: number;
  balanceMinor: number;
  holiday: boolean;
};

export type LoanSchedule = {
  rows: ScheduleRow[];
  totals: { interestMinor: number; installmentsMinor: number; overpaidMinor: number; feesMinor: number; paidMinor: number; months: number; endDate: string | null };
  warnings: string[];
};

const MAX_MONTHS = 1200;

export function addMonths(date: string, months: number): string {
  const [y, m, d] = date.slice(0, 10).split('-').map(Number) as [number, number, number];
  const total = (y * 12 + (m - 1)) + months;
  const year = Math.floor(total / 12), month = total % 12;
  const last = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return `${year}-${String(month + 1).padStart(2, '0')}-${String(Math.min(d, last)).padStart(2, '0')}`;
}

/** Rata annuitetowa dla salda, miesięcznej stopy i liczby rat. */
export function annuityPayment(balance: number, monthlyRate: number, months: number): number {
  if (months <= 0) return balance;
  if (monthlyRate === 0) return Math.ceil(balance / months);
  return Math.round(balance * monthlyRate / (1 - Math.pow(1 + monthlyRate, -months)));
}

/** Liczba rat potrzebna do spłaty salda daną ratą (po skróceniu okresu). */
function monthsToRepay(balance: number, monthlyRate: number, payment: number): number {
  if (balance <= 0) return 0;
  if (monthlyRate === 0) return Math.ceil(balance / payment);
  const x = 1 - balance * monthlyRate / payment;
  if (x <= 0) return MAX_MONTHS;
  return Math.ceil(-Math.log(x) / Math.log(1 + monthlyRate) - 1e-9);
}

const monthly = (bps: number) => bps / 10000 / 12;
const monthIndex = (date: string) => Number(date.slice(0, 4)) * 12 + Number(date.slice(5, 7)) - 1;

/** Dzień wpłaty comiesięcznej nadpłaty (ten sam dzień miesiąca co start) przypadający na okres zakończony ratą `date`. */
function occurrenceOn(start: string, date: string): string {
  const k = monthIndex(date) - monthIndex(start);
  const sameMonth = addMonths(start, k);
  return sameMonth <= date ? sameMonth : addMonths(start, k - 1);
}

type BalanceEvent = Extract<LoanEventInput, { type: 'BALANCE' }>;
const isBalance = (e: LoanEventInput): e is BalanceEvent => e.type === 'BALANCE';

/** Liczy pełny harmonogram. Zdarzenie należy do raty, której data jest pierwszą datą ≥ dacie zdarzenia. */
export function loanSchedule(input: LoanInput): LoanSchedule {
  const warnings: string[] = [];
  const rows: ScheduleRow[] = [];
  if (!(input.principalMinor > 0) || !(input.termMonths > 0)) return { rows, totals: emptyTotals(), warnings: ['Podaj kwotę kredytu i liczbę rat.'] };
  const events = [...input.events].sort((a, b) => a.date.localeCompare(b.date));
  let balance = Math.round(input.principalMinor);
  let rateBps = input.annualRateBps;
  let remaining = input.termMonths;
  let payment = annuityPayment(balance, monthly(rateBps), remaining);
  let principalStep = Math.round(balance / remaining);
  let previousDate = '0000-00-00';
  const recompute = () => {
    if (input.installmentType === 'ANNUITY') payment = annuityPayment(balance, monthly(rateBps), remaining);
    else principalStep = Math.round(balance / Math.max(1, remaining));
  };

  for (let k = 0; balance > 0 && k < MAX_MONTHS; k++) {
    const date = addMonths(input.firstPaymentDate, k);
    const inPeriod = events.filter((e) => e.date > previousDate && e.date <= date);
    // Comiesięczne nadpłaty: każda rata od daty startu do daty końca.
    // Koniec nadpłat porównujemy z dniem wpłaty w tym okresie, nie z datą raty.
    const recurring = events.filter((e): e is Extract<LoanEventInput, { type: 'OVERPAYMENT' }> => e.type === 'OVERPAYMENT' && !!e.repeatMonthly && e.date <= previousDate && (!e.untilDate || e.untilDate >= occurrenceOn(e.date, date)));
    previousDate = date;

    for (const e of inPeriod) if (e.type === 'RATE_CHANGE' && e.annualRateBps !== rateBps) { rateBps = e.annualRateBps; if (input.installmentType === 'ANNUITY') payment = annuityPayment(balance, monthly(rateBps), remaining); }

    // Saldo z banku sprzed dnia raty to saldo przed tą ratą; z dnia raty — saldo po racie.
    const before = inPeriod.filter(isBalance).filter((e) => e.date < date).pop();
    if (before) { balance = Math.max(0, Math.round(before.balanceMinor)); recompute(); }

    const holiday = inPeriod.some((e) => e.type === 'PAYMENT_HOLIDAY');
    let interest = 0, principal = 0;
    if (!holiday) {
      interest = Math.round(balance * monthly(rateBps));
      if (input.installmentType === 'ANNUITY') {
        principal = Math.min(balance, Math.max(0, payment - interest));
        if (payment <= interest && !warnings.some((w) => w.startsWith('Rata nie pokrywa'))) warnings.push('Rata nie pokrywa odsetek — saldo by nie malało. Sprawdź oprocentowanie i liczbę rat.');
      } else {
        principal = Math.min(balance, remaining <= 1 ? balance : principalStep);
      }
      if (remaining <= 1) principal = balance; // ostatnia rata domyka saldo (zaokrąglenia)
      balance -= principal;
      remaining = Math.max(0, remaining - 1);
    }

    let overpaid = 0, fee = 0, reduceInstallment = false, reduceTerm = false;
    const overpayments = [...inPeriod.filter((e) => e.type === 'OVERPAYMENT'), ...recurring] as Array<Extract<LoanEventInput, { type: 'OVERPAYMENT' }>>;
    for (const o of overpayments) {
      const amount = Math.min(Math.max(0, Math.round(o.amountMinor)), balance);
      if (!amount) continue;
      balance -= amount; overpaid += amount; fee += Math.round(amount * (o.feeBps ?? 0) / 10000) + Math.max(0, Math.round(o.feeFixedMinor ?? 0));
      if (o.mode === 'REDUCE_INSTALLMENT') reduceInstallment = true; else reduceTerm = true;
    }
    const correction = inPeriod.filter(isBalance).filter((e) => e.date === date).pop();
    if (correction) { balance = Math.max(0, Math.round(correction.balanceMinor)); recompute(); }
    else if (overpaid > 0 && balance > 0) {
      if (reduceInstallment) recompute();
      else if (reduceTerm) {
        if (input.installmentType === 'ANNUITY') remaining = monthsToRepay(balance, monthly(rateBps), payment);
        else remaining = Math.ceil(balance / Math.max(1, principalStep));
      }
    }
    if (balance > 0 && remaining === 0) { remaining = 1; recompute(); }

    rows.push({ n: k + 1, date, annualRateBps: rateBps, paymentMinor: interest + principal, interestMinor: interest, principalMinor: principal, overpaymentMinor: overpaid, feeMinor: fee, balanceMinor: balance, holiday });
  }
  if (balance > 0) warnings.push('Harmonogram przekracza 100 lat — sprawdź dane kredytu.');
  return { rows, totals: totalsOf(rows), warnings };
}

function emptyTotals(): LoanSchedule['totals'] {
  return { interestMinor: 0, installmentsMinor: 0, overpaidMinor: 0, feesMinor: 0, paidMinor: 0, months: 0, endDate: null };
}

function totalsOf(rows: ScheduleRow[]): LoanSchedule['totals'] {
  const sum = (f: (r: ScheduleRow) => number) => rows.reduce((n, r) => n + f(r), 0);
  const installments = sum((r) => r.paymentMinor), overpaid = sum((r) => r.overpaymentMinor), fees = sum((r) => r.feeMinor);
  return { interestMinor: sum((r) => r.interestMinor), installmentsMinor: installments, overpaidMinor: overpaid, feesMinor: fees, paidMinor: installments + overpaid + fees, months: rows.filter((r) => !r.holiday).length, endDate: rows.at(-1)?.date ?? null };
}

/** Efekt nadpłat: harmonogram bez nadpłat vs z nadpłatami (oszczędność odsetek, krótszy okres). */
export function overpaymentEffect(input: LoanInput) {
  const withOverpayments = loanSchedule(input);
  // Saldo z banku wpisane po pierwszej nadpłacie zawiera już jej efekt — w planie „bez nadpłat” go pomijamy.
  const firstOverpayment = input.events.filter((e) => e.type === 'OVERPAYMENT').map((e) => e.date).sort()[0];
  const baseline = loanSchedule({ ...input, events: input.events.filter((e) => e.type !== 'OVERPAYMENT' && !(e.type === 'BALANCE' && firstOverpayment && e.date >= firstOverpayment)) });
  return {
    withOverpayments, baseline,
    interestSavedMinor: baseline.totals.interestMinor - withOverpayments.totals.interestMinor - withOverpayments.totals.feesMinor,
    monthsSaved: baseline.totals.months - withOverpayments.totals.months
  };
}

/** Stan kredytu na dzień: ile spłacono, saldo, najbliższa rata. */
export function loanStatus(schedule: LoanSchedule, principalMinor: number, today: string) {
  const paid = schedule.rows.filter((r) => r.date <= today);
  const next = schedule.rows.find((r) => r.date > today) ?? null;
  const last = paid.at(-1);
  const balance = last ? last.balanceMinor : principalMinor;
  const principalPaid = principalMinor - balance;
  return {
    balanceMinor: balance,
    paidInstallments: paid.filter((r) => !r.holiday).length,
    remainingInstallments: schedule.rows.filter((r) => r.date > today && !r.holiday).length,
    interestPaidMinor: paid.reduce((n, r) => n + r.interestMinor, 0),
    principalPaidMinor: principalPaid,
    progressPct: principalMinor > 0 ? Math.round(principalPaid / principalMinor * 1000) / 10 : 0,
    next: next ? { date: next.date, paymentMinor: next.paymentMinor, interestMinor: next.interestMinor, principalMinor: next.principalMinor, annualRateBps: next.annualRateBps } : null,
    currentRateBps: (next ?? last)?.annualRateBps ?? null,
    finished: balance <= 0
  };
}
