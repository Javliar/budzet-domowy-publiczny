import type { Prisma, PrismaClient } from '@main/infrastructure/persistence/generated';
import { createHash, randomUUID } from 'node:crypto';
import { householdInput } from '@shared/taxFunding';
import { emptyJourney, goalsForForms, journeyState } from '@shared/taxJourney';
import { emptyTaxSetup, taxSetupState, saveTaxBasicsInput, saveTaxSetupInput, taxBankQuery, sumTaxBankCurrencies, type SaveTaxBasicsInput, type SaveTaxSetupInput, type TaxBankQuery, type TaxSetupState } from '@shared/taxSetup';
import type { TaxFundingService } from './TaxFundingService';

type SettingsDb = Pick<PrismaClient, 'appSetting'>;
const key = (year: number) => `tax_setup_v1_${year}`;
export async function readTaxSetup(db: SettingsDb, year: number): Promise<TaxSetupState> {
  const row = await db.appSetting.findUnique({ where: { key: key(year) } });
  if (!row) return emptyTaxSetup();
  if (row.value.length > 2 * 1024 * 1024) throw new Error('Zapis przygotowania PIT jest zbyt duży. Nie nadpisano danych.');
  try { return taxSetupState.parse(JSON.parse(row.value)); }
  catch { throw new Error('Nie można odczytać przygotowania PIT. Zachowaj kopię danych i skontaktuj się z pomocą.'); }
}
function candidates(year: number, accountIds: string[]): Prisma.TransactionWhereInput {
  return { accountId: { in: accountIds }, account: { deletedAt: null }, deletedAt: null,
    operationDate: { gte: new Date(`${year}-01-01T00:00:00Z`), lt: new Date(`${year + 1}-01-01T00:00:00Z`) },
    amountMinor: { gt: 0n }, isInternalTransfer: false, counterAccountId: null, type: { notIn: ['TRANSFER', 'CORRECTION'] } };
}
export class TaxSetupService {
  constructor(private readonly db: PrismaClient, private readonly parent: Pick<TaxFundingService, 'overview'>) {}
  private async selected(db: Pick<PrismaClient, 'transaction'>, year: number, state: TaxSetupState) {
    return db.transaction.findMany({ where: { ...candidates(year, state.bankAccountIds), id: { in: state.transactionIds } },
      select: { id: true, accountId: true, operationDate: true, amountMinor: true, currency: true, description: true, counterpartyName: true, transactionTitle: true }, orderBy: { id: 'asc' } });
  }
  private async fingerprint(db: Pick<PrismaClient, 'taxIncomeEntry'>, year: number, state: TaxSetupState, rows: Awaited<ReturnType<TaxSetupService['selected']>>) {
    const incomes = await db.taxIncomeEntry.findMany({ where: { taxYear: year, person: { householdId: 'household' } }, orderBy: { id: 'asc' },
      select: { id: true, personId: true, sourceType: true, receivedOn: true, revenueMinor: true, costsMinor: true, socialMinor: true, advancesMinor: true, evidence: true, note: true } });
    return createHash('sha256').update(JSON.stringify([state.bankMode, [...state.bankAccountIds].sort(), [...state.transactionIds].sort(), rows, incomes], (_, v) => typeof v === 'bigint' ? String(v) : v)).digest('hex');
  }
  async context(year: number) {
    const [state, data] = await Promise.all([readTaxSetup(this.db, year), this.parent.overview(year)]);
    const rows = await this.selected(this.db, year, state);
    const fingerprint = await this.fingerprint(this.db, year, state, rows);
    return { state, data, selectedCount: rows.length, invalidSelectedCount: state.transactionIds.length - rows.length,
      totals: sumTaxBankCurrencies(rows), fingerprint, reviewCurrent: state.reviewFingerprint === fingerprint };
  }
  async bankTransactions(raw: TaxBankQuery) {
    const input = taxBankQuery.parse(raw);
    const where: Prisma.TransactionWhereInput = { ...candidates(input.year, input.accountIds), ...(input.search ? { OR: [
      { counterpartyName: { contains: input.search } }, { transactionTitle: { contains: input.search } }, { description: { contains: input.search } }
    ] } : {}) };
    const [count, rows] = await Promise.all([this.db.transaction.count({ where }), this.db.transaction.findMany({ where,
      select: { id: true, accountId: true, operationDate: true, counterpartyName: true, transactionTitle: true, description: true, currency: true, amountMinor: true },
      orderBy: [{ operationDate: 'desc' }, { id: 'asc' }], skip: input.page * input.size, take: input.size })]);
    return { count, items: rows.map(r => ({ ...r, operationDate: r.operationDate.toISOString().slice(0, 10), amountMinor: String(r.amountMinor) })) };
  }
  private async write(db: SettingsDb, year: number, state: TaxSetupState) {
    const value = JSON.stringify(taxSetupState.parse({ ...state, revision: state.revision + 1 }));
    await db.appSetting.upsert({ where: { key: key(year) }, create: { key: key(year), value }, update: { value } });
  }
  private checkRevision(state: TaxSetupState, revision: number) {
    if (state.revision !== revision) throw new Error('Dane zmieniły się w innym oknie. Odśwież ekran i sprawdź swój wybór.');
  }
  async saveBasics(raw: SaveTaxBasicsInput) {
    const input = saveTaxBasicsInput.parse(raw);
    const household = householdInput.parse({ marriageDate: input.marriageDate, communityFrom: input.communityFrom, communityTo: input.communityTo });
    return this.db.$transaction(async db => {
      const state = await readTaxSetup(db, input.year); this.checkRevision(state, input.revision);
      await db.taxHousehold.upsert({ where: { id: 'household' }, create: { id: 'household' }, update: {} });
      const save = async (person: SaveTaxBasicsInput['self']) => {
        const { id: existingId, ...values } = person;
        const id = existingId ?? randomUUID();
        if (existingId && !await db.taxPerson.findFirst({ where: { id, householdId: 'household' } })) throw new Error('Wybrana osoba już nie istnieje. Odśwież ekran.');
        const role = await db.appSetting.findUnique({ where: { key: `tax_person_role_v1_${id}` } });
        if (role?.value === 'CHILD') throw new Error('Wybierz dorosłą osobę do rozliczenia.');
        if (!existingId && await db.taxPerson.count({ where: { householdId: 'household' } }) >= 100) throw new Error('Osiągnięto limit osób w profilu.');
        await db.taxPerson.upsert({ where: { id }, create: { id, householdId: 'household', ...values }, update: values });
        await db.appSetting.upsert({ where: { key: `tax_person_role_v1_${id}` }, create: { key: `tax_person_role_v1_${id}`, value: 'ADULT' }, update: { value: 'ADULT' } });
        return id;
      };
      state.primaryPersonId = await save(input.self);
      state.spouseId = input.spouse ? await save(input.spouse) : null;
      state.childrenCount = input.childrenCount; state.basicSaved = true; state.step = 'FORMS';
      state.reviewFingerprint = null;
      const context = { ...household, jointMode: input.spouse ? 'COUPLE' : 'INDIVIDUAL', jointPersonIds: input.spouse ? [state.primaryPersonId, state.spouseId] : [] };
      await db.taxHousehold.update({ where: { id: 'household' }, data: household });
      await db.appSetting.upsert({ where: { key: 'tax_household_context_v1' }, create: { key: 'tax_household_context_v1', value: JSON.stringify(context) }, update: { value: JSON.stringify(context) } });
      await this.write(db, input.year, state);
      return { saved: true };
    });
  }
  async save(raw: SaveTaxSetupInput) {
    const input = saveTaxSetupInput.parse(raw);
    return this.db.$transaction(async db => {
      const state = await readTaxSetup(db, input.year); this.checkRevision(state, input.revision);
      if (!state.basicSaved && input.step !== 'BASIC') throw new Error('Najpierw zapisz sposób rozliczenia i dane osoby.');
      if (input.bankMode !== undefined) state.bankMode = input.bankMode;
      if (input.bankAccountIds) {
        const count = await db.account.count({ where: { id: { in: input.bankAccountIds }, deletedAt: null, type: { not: 'INVESTMENT' } } });
        if (count !== input.bankAccountIds.length) throw new Error('Wybierz istniejące konta bankowe z tego profilu.');
        state.bankAccountIds = input.bankAccountIds;
      }
      if (input.transactionIds) state.transactionIds = input.transactionIds;
      if (state.bankMode !== 'BANK') { state.bankAccountIds = []; state.transactionIds = []; }
      if (input.transactionIds || input.bankAccountIds) {
        const rows = await this.selected(db, input.year, state);
        if (rows.length !== state.transactionIds.length) throw new Error('Część wpływów zmieniła się, pochodzi z innego roku lub jest transferem. Odśwież listę i wybierz je ponownie.');
      }
      if (input.investmentAccountIds) {
        const count = await db.account.count({ where: { id: { in: input.investmentAccountIds }, deletedAt: null, type: { in: ['INVESTMENT', 'SAVINGS', 'BOND'] } } });
        if (count !== input.investmentAccountIds.length) throw new Error('Wybierz istniejące rachunki inwestycyjne lub oszczędnościowe.');
        state.investmentAccountIds = input.investmentAccountIds; state.investmentsSaved = true;
      }
      if (input.confirmReview) {
        const incomeCount = await db.taxIncomeEntry.count({ where: { taxYear: input.year, person: { householdId: 'household' } } });
        if (state.bankMode === 'NONE' && incomeCount > 0) throw new Error('Zapisano już przychody za ten rok. Zmień wybór źródła albo popraw wpisy, zanim potwierdzisz brak przychodów.');
        if (state.bankMode === 'DOCUMENTS' && incomeCount === 0) throw new Error('Najpierw dodaj kwoty z dokumentu albo wybierz brak przychodów.');
        const rows = await this.selected(db, input.year, state);
        if (rows.length !== state.transactionIds.length || input.confirmReview !== await this.fingerprint(db, input.year, state, rows)) throw new Error('Wpływy lub dokumenty zmieniły się od otwarcia podsumowania. Sprawdź je jeszcze raz.');
        state.reviewFingerprint = input.confirmReview;
      }
      if (input.forms) {
        state.reviewFingerprint = null;
        const journeyKey = `tax_journey_v1_${input.year}`;
        const row = await db.appSetting.findUnique({ where: { key: journeyKey } });
        const journey = row ? journeyState.parse(JSON.parse(row.value)) : emptyJourney();
        journey.forms = input.forms;
        journey.goals = goalsForForms(input.forms, [...(journey.goals ?? []).filter(g => g !== 'JOINT'), ...(state.spouseId ? ['JOINT' as const] : [])]);
        const value = JSON.stringify(journey);
        await db.appSetting.upsert({ where: { key: journeyKey }, create: { key: journeyKey, value }, update: { value } });
      }
      state.step = input.step;
      await this.write(db, input.year, state);
      return { saved: true };
    });
  }
}
