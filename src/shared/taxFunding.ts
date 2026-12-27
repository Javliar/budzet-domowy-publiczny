import { z } from 'zod';
import { warsawToday } from './warsawToday';

export const TAX_FUNDING_YEARS = { min: 2000, max: 2100 };
export const dateOnly = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Podaj datę w formacie RRRR-MM-DD.')
  .refine(value => Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value, 'Podaj istniejącą datę.');
const optionalDate = dateOnly.nullable();
const minor = z.string().regex(/^\d{1,16}$/, 'Podaj nieujemną kwotę (maksymalnie 16 cyfr w groszach).');
export const taxYearInput = z.number().int().min(TAX_FUNDING_YEARS.min).max(TAX_FUNDING_YEARS.max);
export const householdInput = z.object({ marriageDate: optionalDate, communityFrom: optionalDate, communityTo: optionalDate,
  jointMode: z.enum(['INDIVIDUAL', 'COUPLE']).optional(), jointPersonIds: z.array(z.string().uuid()).max(2).optional() })
  .superRefine((value, ctx) => {
    if (value.jointMode === 'COUPLE' && (value.jointPersonIds?.length !== 2 || new Set(value.jointPersonIds).size !== 2)) ctx.addIssue({ code: 'custom', path: ['jointPersonIds'], message: 'Wybierz dwie różne osoby do porównania wspólnego rozliczenia.' });
    if (value.marriageDate && value.communityFrom && value.communityFrom < value.marriageDate) ctx.addIssue({ code: 'custom', path: ['communityFrom'], message: 'Początek wspólności małżeńskiej nie może poprzedzać daty ślubu.' });
    if (value.communityTo && !value.communityFrom) ctx.addIssue({ code: 'custom', path: ['communityFrom'], message: 'Podaj początek wspólności majątkowej.' });
    if (value.communityFrom && value.communityTo && value.communityTo < value.communityFrom) ctx.addIssue({ code: 'custom', path: ['communityTo'], message: 'Koniec wspólności nie może być przed jej początkiem.' });
  });
export const personInput = z.object({
  id: z.string().uuid().optional(), name: z.string().trim().min(1, 'Podaj imię lub nazwę osoby.').max(80),
  birthDate: optionalDate.refine(value => !value || value <= warsawToday(), 'Data urodzenia nie może być w przyszłości.'),
  taxResidence: z.enum(['UNKNOWN', 'PL', 'OTHER']), role: z.enum(['ADULT', 'CHILD', 'OTHER']).optional()
});
export const accountTaxInput = z.object({ accountId: z.string().min(1), ownerId: z.string().uuid().nullable(), taxTreatment: z.enum(['UNKNOWN', 'STANDARD', 'IKE', 'IKZE', 'PPK', 'OKI']), openingDate: optionalDate });
export const incomeInput = z.object({
  id: z.string().uuid().optional(), personId: z.string().uuid(), taxYear: taxYearInput,
  sourceType: z.enum(['EMPLOYMENT', 'MANDATE', 'DOMESTIC_SCALE', 'IKZE_RETURN', 'BUSINESS_SCALE', 'FOREIGN_SCALE', 'OTHER']), receivedOn: dateOnly,
  revenueMinor: minor, costsMinor: minor, socialMinor: minor, advancesMinor: minor,
  evidence: z.enum(['DOCUMENT', 'MANUAL', 'ESTIMATE']), note: z.string().trim().max(500).nullable()
}).superRefine((value, ctx) => {
  if (Number(value.receivedOn.slice(0, 4)) !== value.taxYear) ctx.addIssue({ code: 'custom', path: ['receivedOn'], message: 'Data otrzymania przychodu musi należeć do wybranego roku.' });
  if (/^\d{1,16}$/.test(value.socialMinor) && /^\d{1,16}$/.test(value.revenueMinor) && BigInt(value.socialMinor) > BigInt(value.revenueMinor)) ctx.addIssue({ code: 'custom', path: ['socialMinor'], message: 'Składki nie mogą przekraczać przychodu z tej pozycji.' });
  if (value.evidence !== 'ESTIMATE' && value.receivedOn > warsawToday()) ctx.addIssue({ code: 'custom', path: ['evidence'], message: 'Przyszłą wypłatę oznacz jako prognozę, nie potwierdzony przychód.' });
});
export type HouseholdInput = z.infer<typeof householdInput>;
export type TaxPersonInput = z.infer<typeof personInput>;
export type AccountTaxInput = z.infer<typeof accountTaxInput>;
export type TaxIncomeInput = z.infer<typeof incomeInput>;

export interface TaxFundingIssue { code: string; section: 'HOUSEHOLD' | 'ACCOUNTS' | 'INCOMES'; message: string; entityId?: string }

/** Completeness is not legal eligibility and not a percentage of prediction confidence. */
export function assessTaxFundingData(data: {
  year: number; people: Array<{ id: string; name: string; birthDate: string | null; taxResidence: string; role?: string }>;
  accounts: Array<{ id: string; name: string; ownerId: string | null; taxTreatment: string; openingDate: string | null; ownershipConfirmed: boolean }>;
  incomes: Array<{ personId: string; sourceType: string; evidence: string }>;
  household: HouseholdInput | null;
}): TaxFundingIssue[] {
  const issues: TaxFundingIssue[] = [];
  const add = (code: string, section: TaxFundingIssue['section'], message: string, entityId?: string) => issues.push({ code, section, message, entityId });
  if (!data.people.length) add('PEOPLE', 'HOUSEHOLD', 'Dodaj siebie i pozostałe osoby, których dane chcesz uwzględnić. Jedna osoba wystarczy do rozliczenia indywidualnego.');
  for (const person of data.people) {
    if (person.role === 'CHILD') { add('CHILD_SCOPE', 'HOUSEHOLD', `${person.name}: zapisano dziecko / osobę na utrzymaniu. Do ulgi liczymy tę osobę jako dziecko, z pełną ulgą za 12 miesięcy; sprawdź, czy przysługuje. Jej dochodów nie rozliczamy.`, person.id); continue; }
    if (!person.birthDate) add('BIRTH_DATE', 'HOUSEHOLD', `Uzupełnij datę urodzenia: ${person.name}.`, person.id);
    if (person.taxResidence === 'UNKNOWN') add('RESIDENCE', 'HOUSEHOLD', `Ustal rezydencję podatkową: ${person.name}.`, person.id);
    if (person.taxResidence === 'OTHER') add('UNSUPPORTED_RESIDENCE', 'HOUSEHOLD', `Rezydencja poza Polską wymaga osobnej weryfikacji: ${person.name}.`, person.id);
    if (!data.incomes.some(row => row.personId === person.id)) add('NO_INCOME', 'INCOMES', `Brak przychodów za ${data.year}: ${person.name}. Brak wpisu nie oznacza zerowego dochodu.`, person.id);
  }
  if (data.household?.jointMode === 'COUPLE') {
    const pair = data.household.jointPersonIds ?? [];
    if (pair.length !== 2 || pair.some(id => !data.people.some(p => p.id === id && p.role !== 'CHILD'))) add('JOINT_PEOPLE', 'HOUSEHOLD', 'Wybierz ponownie dwie dorosłe osoby do porównania wspólnego PIT — skład gospodarstwa mógł się zmienić.');
    if (!data.household.marriageDate) add('MARRIAGE', 'HOUSEHOLD', 'Do wybranego porównania wspólnego PIT podaj datę ślubu i okres wspólności.');
    else if (!data.household.communityFrom) add('COMMUNITY', 'HOUSEHOLD', 'Uzupełnij początek wspólności majątkowej.');
  }
  for (const account of data.accounts) {
    if (!account.ownerId || !account.ownershipConfirmed) add('OWNER', 'ACCOUNTS', `Przypisz właściciela rachunku: ${account.name}.`, account.id);
    if (account.taxTreatment === 'UNKNOWN') add('TREATMENT', 'ACCOUNTS', `Potwierdź sposób opodatkowania rachunku: ${account.name}.`, account.id);
    if (['IKE', 'IKZE'].includes(account.taxTreatment)) {
      if (!account.openingDate) add('OPENING_DATE', 'ACCOUNTS', `Uzupełnij datę otwarcia: ${account.name}.`, account.id);
      add('PENSION_HISTORY', 'ACCOUNTS', `${account.name}: sama historia brokera nie potwierdza pełnej historii wpłat, transferów i zwrotów. Kalkulacja podatku pozostaje niedostępna.`, account.id);
    }
  }
  if (data.incomes.some(row => row.evidence === 'ESTIMATE')) add('ESTIMATES', 'INCOMES', 'Część przychodów jest prognozą, nie potwierdzoną wypłatą.');
  if (data.incomes.some(row => row.sourceType === 'OTHER')) add('OTHER_INCOME', 'INCOMES', 'Inne źródła przychodów wymagają osobnej kwalifikacji podatkowej.');
  return issues;
}
