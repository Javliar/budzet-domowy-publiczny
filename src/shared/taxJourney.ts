import { z } from 'zod';
import { taxYearInput } from './taxFunding';

export const journeyStep = z.enum(['HOUSEHOLD', 'ACCOUNTS', 'INCOMES', 'TAX', 'ADVANCED', 'SCENARIOS']);
export type JourneyStep = z.infer<typeof journeyStep>;
export const journeyGoal = z.enum(['PIT', 'JOINT', 'INVEST', 'FUNDING']);
export type JourneyGoal = z.infer<typeof journeyGoal>;
export const journeyForm = z.enum(['PIT36', 'PIT37', 'PIT38']);
export type JourneyForm = z.infer<typeof journeyForm>;
export function goalsForForms(forms: JourneyForm[], previous: JourneyGoal[] = []): JourneyGoal[] {
  const scale = forms.some(f => f === 'PIT36' || f === 'PIT37');
  return [...(scale ? ['PIT' as const] : []), ...(forms.includes('PIT38') ? ['INVEST' as const] : []), ...(scale && previous.includes('JOINT') ? ['JOINT' as const] : []), ...(previous.includes('FUNDING') ? ['FUNDING' as const] : [])];
}
export function recentTaxYears(currentYear: number): number[] { return Array.from({ length: 6 }, (_, i) => currentYear - i); }
export const goalLabels: Record<JourneyGoal, string> = { PIT: 'Oszacować PIT według skali', JOINT: 'Porównać rozliczenie z małżonkiem', INVEST: 'Sprawdzić sprzedaż inwestycji i PIT-38', FUNDING: 'Zaplanować większy wydatek' };
export function journeySteps(goals: JourneyGoal[]): JourneyStep[] {
  const wanted = new Set<JourneyStep>(['HOUSEHOLD']);
  if (goals.some(g => ['INVEST', 'FUNDING'].includes(g))) wanted.add('ACCOUNTS');
  if (goals.some(g => ['PIT', 'JOINT', 'FUNDING'].includes(g))) { wanted.add('INCOMES'); wanted.add('TAX'); }
  if (goals.some(g => ['INVEST', 'FUNDING'].includes(g))) wanted.add('ADVANCED');
  if (goals.includes('FUNDING')) wanted.add('SCENARIOS');
  return journeyStep.options.filter(s => wanted.has(s));
}
export const documentInput = z.object({ id: z.string().min(1).max(180), ready: z.boolean(), reference: z.string().trim().max(120) });
export const reconciliationInput = z.object({ personId: z.string().uuid(), sourceType: z.enum(['EMPLOYMENT', 'MANDATE', 'DOMESTIC_SCALE', 'IKZE_RETURN', 'BUSINESS_SCALE', 'FOREIGN_SCALE', 'OTHER']),
  document: z.string().trim().min(1, 'Podaj nazwę dokumentu kontrolnego.').max(120),
  revenueMinor: z.string().regex(/^\d{1,16}$/), costsMinor: z.string().regex(/^\d{1,16}$/), socialMinor: z.string().regex(/^\d{1,16}$/), advancesMinor: z.string().regex(/^\d{1,16}$/),
  expectedMonths: z.array(z.number().int().min(1).max(12)).max(12).refine(a => new Set(a).size === a.length, 'Każdy miesiąc wybierz tylko raz.') });
export const journeyState = z.object({
  forms: z.array(journeyForm).max(3).default([]),
  goals: z.array(journeyGoal).min(1).max(4).nullable(), lastStep: journeyStep.nullable(), visited: z.array(journeyStep).max(6),
  reviewed: z.record(z.string(), z.object({ fingerprint: z.string().max(64), at: z.string().datetime() })),
  documents: z.array(documentInput).max(500), reconciliations: z.array(reconciliationInput).max(700)
});
export type JourneyState = z.infer<typeof journeyState>;
export const emptyJourney = (): JourneyState => ({ forms: [], goals: null, lastStep: null, visited: [], reviewed: {}, documents: [], reconciliations: [] });
export const journeyUpdate = z.object({ year: taxYearInput, forms: z.array(journeyForm).min(1).max(3).refine(a => new Set(a).size === a.length).optional(), goals: z.array(journeyGoal).min(1).max(4).refine(a => new Set(a).size === a.length).optional(), visit: journeyStep.optional(), review: journeyStep.optional(), document: documentInput.optional(), reconciliation: reconciliationInput.optional(), removeReconciliation: z.object({ personId: z.string().uuid(), sourceType: reconciliationInput.shape.sourceType }).optional() });
export type JourneyUpdate = z.infer<typeof journeyUpdate>;

export type CheckIncome = { id: string; personId: string; sourceType: string; receivedOn: string; revenueMinor: string; costsMinor: string; socialMinor: string; advancesMinor: string; evidence: string; note: string | null };
export interface JourneyCheck { code: string; step: JourneyStep; message: string; personId?: string; incomeId?: string }
export function checkJourney(incomes: CheckIncome[], reconciliations: JourneyState['reconciliations'], annual: Array<{ personId: string; noIncome: boolean; incomeComplete: boolean }>, year: number): JourneyCheck[] {
  const issues: JourneyCheck[] = [];
  const seen = new Map<string, string>();
  for (const row of incomes) {
    const signature = JSON.stringify([row.personId, row.sourceType, row.receivedOn, row.revenueMinor, row.costsMinor, row.socialMinor, row.advancesMinor, row.evidence]);
    if (seen.has(signature)) issues.push({ code: 'POSSIBLE_DUPLICATE', step: 'INCOMES', personId: row.personId, incomeId: row.id, message: `Możliwy duplikat wypłaty z ${row.receivedOn}. Porównaj dokumenty obu wpisów; nie usuwamy ich automatycznie.` });
    else seen.set(signature, row.id);
    if (row.evidence === 'ESTIMATE') issues.push({ code: 'FORECAST', step: 'INCOMES', personId: row.personId, incomeId: row.id, message: `Wypłata z ${row.receivedOn} jest prognozą, nie potwierdzonym dokumentem.` });
  }
  for (const setting of annual) if (setting.noIncome && incomes.some(r => r.personId === setting.personId)) issues.push({ code: 'NO_INCOME_CONFLICT', step: 'TAX', personId: setting.personId, message: 'Potwierdzono brak przychodów, ale zapisano wypłaty. Popraw wpisy lub potwierdzenie roczne.' });
  for (const control of reconciliations) {
    const rows = incomes.filter(r => r.personId === control.personId && r.sourceType === control.sourceType);
    const keys = ['revenueMinor', 'costsMinor', 'socialMinor', 'advancesMinor'] as const;
    const names = ['przychód', 'koszty', 'składki społeczne', 'zaliczki PIT'];
    const pln = (n: bigint) => `${n / 100n},${(n % 100n).toString().padStart(2, '0')} zł`;
    keys.forEach((key, i) => { const sum = rows.reduce((n, r) => n + BigInt(r[key]), 0n); if (sum !== BigInt(control[key])) issues.push({ code: 'ANNUAL_MISMATCH', step: 'INCOMES', personId: control.personId, message: `${control.document}: ${names[i]} — suma wpisów ${pln(sum)}, dokument ${pln(BigInt(control[key]))}. Sprawdź zakres dokumentu, brakujące wypłaty i duplikaty; dokument kontrolny nie jest dodawany do przychodu.` }); });
    const months = new Set(rows.map(r => Number(r.receivedOn.slice(5, 7))));
    const missing = control.expectedMonths.filter(m => !months.has(m));
    if (missing.length) issues.push({ code: 'MISSING_PERIOD', step: 'INCOMES', personId: control.personId, message: `${control.document}: brak wpisów w zadeklarowanych miesiącach ${missing.map(m => `${year}-${String(m).padStart(2, '0')}`).join(', ')}. Sprawdź faktyczne daty otrzymania wypłat.` });
  }
  return issues;
}
