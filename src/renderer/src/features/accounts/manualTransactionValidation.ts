import { majorToMinor } from '../../lib/format';

export type ManualTransactionDraft = { date: string; title: string; operationType: string; amount: string; type: string; categoryId: string; currency: string };
export type ManualTransactionField = 'date' | 'title' | 'operationType' | 'amount' | 'type' | 'categoryId';

/** Błędy formularza „Nowa transakcja”. Pola startują puste, więc sprawdzamy je dopiero przy zapisie. */
export function manualTransactionErrors(d: ManualTransactionDraft): Partial<Record<ManualTransactionField, string>> {
  const out: Partial<Record<ManualTransactionField, string>> = {};
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d.date) || Number.isNaN(new Date(`${d.date}T12:00:00`).getTime())) out.date = 'Podaj datę.';
  if (!d.title.trim()) out.title = 'Wpisz tytuł.';
  if (!d.operationType.trim()) out.operationType = 'Wpisz typ operacji, np. płatność kartą.';
  if (!d.amount.trim()) out.amount = 'Wpisz kwotę.';
  else {
    try {
      // Więcej miejsc po przecinku niż ma waluta (np. „1.500” jako tysiąc pięćset) nie jest po cichu obcinane.
      const decimals = /[.,](\d+)\s*(zł|pln)?\s*$/i.exec(d.amount.trim())?.[1]?.length ?? 0;
      if (decimals > (['JPY', 'HUF', 'KRW'].includes(d.currency) ? 0 : 2)) throw new Error('za dużo miejsc po przecinku');
      const minor = majorToMinor(d.amount, d.currency);
      if (/^-?0+$/.test(minor)) out.amount = 'Kwota nie może być zerowa.';
    } catch { out.amount = 'Nieprawidłowa kwota. Użyj formatu 1234,56.'; }
  }
  if (!d.type) out.type = 'Wybierz typ.';
  if (!d.categoryId) out.categoryId = 'Wybierz kategorię.';
  return out;
}
