// Dopasowanie rat z harmonogramu do rzeczywistych obciążeń konta spłaty (z importu wyciągów).
// Rata jest „potwierdzona”, gdy na koncie jest obciążenie o zbliżonej kwocie w pobliżu dnia raty.

export type PaymentTxn = { id: string; date: string; amountMinor: number; description?: string };
export type PaymentMatch = { date: string; transactionId: string; paidOn: string; amountMinor: number; differenceMinor: number };
/** `pending` — raty z ostatnich `windowDays` dni bez obciążenia (bank mógł jeszcze nie zaksięgować). `currencyMismatch` — konto spłaty w innej walucie niż kredyt. */
export type PaymentMatchResult = { matches: PaymentMatch[]; missing: string[]; pending: string[]; checked: number; currencyMismatch?: string };

const dayNumber = (iso: string) => Math.floor(Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10))) / 86_400_000);

/** Tolerancja kwoty: 2% raty, ale co najmniej 5 zł (ubezpieczenie, zaokrąglenia, dni rzeczywiste w banku). */
export const paymentTolerance = (paymentMinor: number) => Math.max(500, Math.round(paymentMinor * 0.02));

/**
 * Dla każdej przeszłej raty (data ≤ `today`, bez wakacji) szuka obciążenia konta w oknie ±`windowDays` dni
 * o kwocie w granicy tolerancji. Każda transakcja pasuje do najwyżej jednej raty; wybieramy najbliższą datą,
 * przy remisie — najbliższą kwotą.
 */
export function matchLoanPayments(rows: Array<{ date: string; paymentMinor: number; holiday?: boolean }>, txns: PaymentTxn[], today: string, windowDays = 7): PaymentMatchResult {
  const past = rows.filter((r) => r.date <= today && !r.holiday && r.paymentMinor > 0);
  const debits = txns.filter((t) => t.amountMinor < 0).map((t) => ({ ...t, day: dayNumber(t.date), paid: -t.amountMinor }));
  const used = new Set<string>();
  const matches: PaymentMatch[] = [];
  const missing: string[] = [], pending: string[] = [];
  const now = dayNumber(today);
  for (const r of past) {
    const day = dayNumber(r.date), tolerance = paymentTolerance(r.paymentMinor);
    const best = debits
      .filter((t) => !used.has(t.id) && Math.abs(t.day - day) <= windowDays && Math.abs(t.paid - r.paymentMinor) <= tolerance)
      .sort((a, b) => Math.abs(a.day - day) - Math.abs(b.day - day) || Math.abs(a.paid - r.paymentMinor) - Math.abs(b.paid - r.paymentMinor))[0];
    if (!best) { (now - day < windowDays ? pending : missing).push(r.date); continue; }
    used.add(best.id);
    matches.push({ date: r.date, transactionId: best.id, paidOn: best.date, amountMinor: best.paid, differenceMinor: best.paid - r.paymentMinor });
  }
  return { matches, missing, pending, checked: past.length };
}
