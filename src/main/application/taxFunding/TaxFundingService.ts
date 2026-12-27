import { readClosedOn, rememberClosedOn } from '../finance/accountClosedOn';
import type { PrismaClient } from '@main/infrastructure/persistence/generated';
import { ledgerPensionDeposits, polishYearRange, type LedgerDepositDb } from './pensionLedgerDeposits';
import { assessTaxFundingData, householdInput, personInput, accountTaxInput, incomeInput, taxYearInput } from '@shared/taxFunding';
import type { HouseholdInput, TaxPersonInput, AccountTaxInput, TaxIncomeInput } from '@shared/taxFunding';
import { annualTaxInput, fundingPlanInput, type AnnualTaxInput, type FundingPlanInput, type FundingSource } from '@shared/taxPlanning';
import { calculateHouseholdPIT } from './pitEngine';
import { projectLiquidity } from './liquidityEngine';
import { FinanceService } from '../finance/FinanceService';
import { convertBetweenRates } from '@shared/moneyConversion';
import { createHash, randomUUID } from 'node:crypto';
import { checkJourney, emptyJourney, journeyState, journeyUpdate, journeySteps, goalsForForms, type JourneyUpdate, type JourneyState, type JourneyStep } from '@shared/taxJourney';
import type { FxStatusDto } from '@shared/types/dto';
import { AdvancedTaxService } from './AdvancedTaxService';
import type { AutomaticFundingInput } from '@shared/taxAdvanced';
import { TaxSetupService, readTaxSetup } from './TaxSetupService';
import { accountTaxBreakdown, isInstitutionTransfer } from './accountTaxBreakdown';
import { okiRateBps } from '@shared/accountTaxRules';
import { OKI_ASSET_GROUPS_KEY, OKI_YEAR_PARAMS_KEY, okiAssetGroups, okiYearParamsMap, type OkiAssetGroup, type OkiYearParams } from '@shared/okiRules';
import { forecastFromSalary, salaryForecastSave, type SalaryForecastSave, type StoredSalaryForecast } from '@shared/salaryForecast';
import { annualDefaults } from '@shared/taxPlanning';
import { shiftToWorkday } from '@shared/workdays';
import type { ZodType } from 'zod';

const HOUSEHOLD = 'household';
/** Termin zapłaty rocznego PIT: 30 kwietnia następnego roku, z przesunięciem na dzień roboczy. */
const annualTaxDueOn = (year: number) => shiftToWorkday(`${year + 1}-04-30`);
const jsonOrNull = (raw: string): unknown => { try { return JSON.parse(raw); } catch { return null; } };

export class TaxFundingService {
  get setup() { return new TaxSetupService(this.prisma, this); }
  get advanced() { return new AdvancedTaxService(this.prisma, this); }
  async previewAutomatic(input: AutomaticFundingInput, variantIndex: number) {
    const auto = await this.advanced.automatic(input), variant = auto.variants[variantIndex];
    if (!variant?.enough || variant.taxLaterMinor === null) throw new Error('Wariant nie pokrywa celu i rezerwy lub ma niepełne dane. Nie można zapisać go jako gotowego planu.');
    let taxAssigned = false;
    const plan = fundingPlanInput.parse({ name: variant.name, taxYear: input.year,
      from: new Date(auto.capturedAt).toLocaleDateString('sv-SE', { timeZone: 'Europe/Warsaw' }), to: input.neededOn,
      initialCashSourceIds: variant.sources.filter(s => s.kind === 'CASH').map(s => s.id), reserveMinor: input.reserveMinor,
      monthlySurplusMinor: '0', surplusDay: 1,
      events: [...variant.sources.filter(s => s.kind !== 'CASH').map(s => {
        const later = taxAssigned ? '0' : variant.taxLaterMinor!; taxAssigned = true;
        return { id: randomUUID(), label: s.label.slice(0, 120), date: s.availableOn, kind: 'SOURCE', sourceId: s.id,
          amountMinor: s.grossMinor, feesMinor: s.feesMinor, withheldTaxMinor: s.withheldTaxMinor,
          taxLaterMinor: later, taxDueOn: BigInt(later) > 0n ? annualTaxDueOn(input.year) : null, assumptionsConfirmed: true };
      }), { id: randomUUID(), label: 'Finansowany wydatek', date: input.neededOn, kind: 'EXPENSE', sourceId: null, amountMinor: input.targetMinor, feesMinor: '0', withheldTaxMinor: '0', taxLaterMinor: '0', taxDueOn: null, assumptionsConfirmed: true }]
    });
    const result = projectLiquidity(plan, auto.sourceSnapshot.sources);
    if (BigInt(result.minAvailableMinor) < 0n) throw new Error('Oś czasu wariantu narusza rezerwę. Przesuń termin wydatku lub zmień źródła.');
    result.warnings.push(...auto.warnings, ...variant.warnings);
    const snapshot = { previewId: randomUUID(), input: plan, sourceSnapshot: auto.sourceSnapshot, taxSnapshot: auto.baseline.pit, result, capturedAt: auto.capturedAt,
      automaticEvidence: { input: auto.input, variant, capital: auto.baseline.capital, taxEvidence: auto.taxEvidence } };
    const json = JSON.stringify(snapshot);
    if (json.length > 2 * 1024 * 1024) throw new Error('Migawka wariantu jest zbyt duża. Ogranicz zakres.');
    for (const [id, item] of this.previews) if (item.expires < Date.now()) this.previews.delete(id);
    if (this.previews.size >= 25) this.previews.delete(this.previews.keys().next().value!);
    this.previews.set(snapshot.previewId, { expires: Date.now() + 15 * 60000, json });
    return snapshot;
  }
  private readonly previews = new Map<string, { expires: number; json: string; storedId?: string }>();
  constructor(private readonly prisma: PrismaClient, private readonly finance = new FinanceService(prisma)) {}

  private async readJourney(year: number): Promise<JourneyState> {
    const row = await this.prisma.appSetting.findUnique({ where: { key: `tax_journey_v1_${year}` } });
    if (!row) return emptyJourney();
    if (row.value.length > 2 * 1024 * 1024) throw new Error('Zapis postępu jest zbyt duży. Zachowaj kopię danych i skontaktuj się z pomocą.');
    try { return journeyState.parse(JSON.parse(row.value)); } catch { throw new Error('Nie można odczytać postępu przygotowania danych. Przywróć kopię lub skontaktuj się z pomocą.'); }
  }

  async journey(year: number) {
    taxYearInput.parse(year);
    const [data, report, state, advanced, plans] = await Promise.all([this.overview(year), this.taxReport(year), this.readJourney(year), this.prisma.appSetting.findUnique({ where: { key: `tax_advanced_v1_${year}` } }), this.prisma.fundingScenario.findMany({ where: { inputJson: { contains: `"taxYear":${year},` } }, select: { id: true }, orderBy: { id: 'asc' } })]);
    const goals = state.goals ?? ['PIT', 'JOINT', 'INVEST', 'FUNDING'] as const;
    const activeSteps = journeySteps([...goals]);
    const checks = checkJourney(data.incomes, state.reconciliations, report.settings, year);
    if (state.goals?.includes('JOINT') && !report.joint.requested) checks.push({ code: 'JOINT_GOAL', step: 'HOUSEHOLD', message: 'Wybrano cel porównania wspólnego PIT, ale nie wskazano pary do porównania. Ustaw sposób porównania w kroku Gospodarstwo albo zmień cel wywiadu.' });
    const documents: Array<{ id: string; personId?: string; step: JourneyStep; title: string; source: string }> = [];
    for (const p of data.people) {
      documents.push({ id: `person:${p.id}`, personId: p.id, step: 'HOUSEHOLD', title: `${p.name} — dane osoby`, source: 'Sprawdź datę urodzenia, rezydencję i rolę. Nie zapisuj numeru PESEL ani skanów dokumentów.' });
      if (p.role !== 'CHILD' && activeSteps.includes('INCOMES')) documents.push({ id: `income:${p.id}`, personId: p.id, step: 'INCOMES', title: `${p.name} — dokumenty przychodów za ${year}`, source: 'Zestawienie wypłat z datami otrzymania; PIT-11 do kontroli sum. Potrzebne są kwoty brutto, koszty, składki społeczne i zaliczki. Przy braku przychodów sprawdź i potwierdź to w ustawieniach rocznych.' });
      if (report.settings.some(s => s.personId === p.id && BigInt(s.ikzeMinor) > 0n)) documents.push({ id: `ikze:${p.id}`, personId: p.id, step: 'TAX', title: `${p.name} — wpłaty IKZE`, source: 'Potwierdzenie własnych wpłat z instytucji prowadzącej IKZE za wybrany rok. Samo saldo konta nie jest kwotą wpłat do odliczenia.' });
    }
    if (activeSteps.includes('ACCOUNTS')) for (const a of data.accounts.filter(a => a.isActive)) documents.push({ id: `account:${a.id}`, personId: a.ownerId ?? undefined, step: 'ACCOUNTS', title: `${a.name} — umowa i właściciel`, source: `Panel lub umowa instytucji: właściciel, rodzaj rachunku i data otwarcia.${['IKE', 'IKZE'].includes(a.taxTreatment) ? ' Przy wypłacie przygotuj również historię wpłat, transferów, zwrotów i warunki instytucji.' : ''}` });
    if (activeSteps.includes('ADVANCED')) documents.push({ id: 'broker-history', step: 'ADVANCED', title: 'Pełna historia inwestycji — jeśli dotyczy', source: 'Wyciągi i historia brokera od pierwszych zakupów, prowizje, daty rozliczeń i dokumenty zmian instrumentów. PIT-8C pomaga porównać wynik. Nie wpisuj do skali przychodu ze sprzedaży akcji.' });
    if (activeSteps.includes('SCENARIOS')) documents.push({ id: 'funding-terms', step: 'SCENARIOS', title: 'Cel i warunki dostępności środków', source: 'Kwota i termin wydatku, własna rezerwa, aktualne wyceny oraz potwierdzone opłaty i terminy wypłat. Brak dokumentu nie oznacza opłaty 0 zł.' });
    const fingerprints = {} as Record<JourneyStep, string>;
    const inputs = { HOUSEHOLD: [data.people, data.household], ACCOUNTS: data.accounts, INCOMES: [data.incomes, state.reconciliations], TAX: [data.people, data.household, data.incomes, report.settings, report.rules?.checksum ?? null], ADVANCED: [data.accounts, advanced?.value ?? null], SCENARIOS: [data.accounts, data.incomes, report.settings, plans] };
    const statuses = {} as Record<JourneyStep, string>;
    for (const step of Object.keys(inputs) as JourneyStep[]) {
      fingerprints[step] = createHash('sha256').update(JSON.stringify([inputs[step], state.goals, state.documents.filter(d => documents.some(doc => doc.id === d.id && doc.step === step))])).digest('hex');
      const blocked = documents.some(d => d.step === step && !state.documents.some(s => s.id === d.id && s.ready)) || checks.some(c => c.step === step && c.code !== 'FORECAST') || (step === 'TAX' && (!report.people.length || report.people.some(p => p.taxMinor === null))) || (step === 'SCENARIOS' && !plans.length) || data.issues.some(i => i.section === step && !['ESTIMATES', 'PENSION_HISTORY'].includes(i.code) && !(i.code === 'NO_INCOME' && report.settings.some(s => s.personId === i.entityId && s.noIncome)));
      statuses[step] = !state.visited.includes(step) && !state.reviewed[step] ? 'Nie rozpoczęto' : state.reviewed[step] && (state.reviewed[step]!.fingerprint !== fingerprints[step] || blocked) ? 'Do sprawdzenia' : state.reviewed[step] ? 'Uzupełniono' : 'W trakcie';
    }
    return { state, activeSteps, checks, documents, fingerprints, statuses, calculatedAt: new Date().toISOString(), forecastCount: data.incomes.filter(i => i.evidence === 'ESTIMATE').length, documentCount: data.incomes.filter(i => i.evidence === 'DOCUMENT').length, manualCount: data.incomes.filter(i => i.evidence === 'MANUAL').length };
  }

  private journeyWrites: Promise<unknown> = Promise.resolve();
  updateJourney(input: JourneyUpdate) {
    const result = this.journeyWrites.then(() => this.persistJourney(input));
    this.journeyWrites = result.catch(() => undefined);
    return result;
  }
  private async persistJourney(input: JourneyUpdate) {
    const update = journeyUpdate.parse(input), current = await this.journey(update.year), state = current.state;
    if (update.goals) state.goals = state.forms.length ? goalsForForms(state.forms, update.goals) : update.goals;
    if (update.forms) { state.forms = update.forms; state.goals = goalsForForms(update.forms, state.goals ?? []); }
    if (update.visit) { state.lastStep = update.visit; state.visited = [...new Set([...state.visited, update.visit])]; }
    if (update.review) { state.reviewed[update.review] = { fingerprint: current.fingerprints[update.review], at: new Date().toISOString() }; state.visited = [...new Set([...state.visited, update.review])]; }
    if (update.document) {
      if (!current.documents.some(d => d.id === update.document!.id)) throw new Error('Lista dokumentów uległa zmianie. Odśwież moduł.');
      state.documents = [...state.documents.filter(d => d.id !== update.document!.id), update.document];
    }
    if (update.reconciliation) {
      const data = await this.overview(update.year);
      if (!data.people.some(p => p.id === update.reconciliation!.personId && p.role !== 'CHILD')) throw new Error('Wybierz dorosłą osobę z tego profilu.');
      state.reconciliations = [...state.reconciliations.filter(r => r.personId !== update.reconciliation!.personId || r.sourceType !== update.reconciliation!.sourceType), update.reconciliation];
    }
    if (update.removeReconciliation) state.reconciliations = state.reconciliations.filter(r => r.personId !== update.removeReconciliation!.personId || r.sourceType !== update.removeReconciliation!.sourceType);
    const value = JSON.stringify(journeyState.parse(state));
    await this.prisma.appSetting.upsert({ where: { key: `tax_journey_v1_${update.year}` }, create: { key: `tax_journey_v1_${update.year}`, value }, update: { value } });
    return { saved: true };
  }

  async overview(year: number) {
    taxYearInput.parse(year);
    const [household, peopleRows, accountsRows, incomeRows] = await Promise.all([
      this.prisma.taxHousehold.findUnique({ where: { id: HOUSEHOLD } }),
      this.prisma.taxPerson.findMany({ where: { householdId: HOUSEHOLD }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] }),
      this.prisma.account.findMany({ where: { deletedAt: null }, include: { taxMetadata: true }, orderBy: [{ name: 'asc' }, { id: 'asc' }] }),
      this.prisma.taxIncomeEntry.findMany({ where: { taxYear: year, person: { householdId: HOUSEHOLD } }, orderBy: [{ receivedOn: 'desc' }, { id: 'asc' }] })
    ]);
    const contextRow = await this.prisma.appSetting.findUnique({ where: { key: 'tax_household_context_v1' } });
    const roleRows = await this.prisma.appSetting.findMany({ where: { key: { startsWith: 'tax_person_role_v1_' } } });
    const roles = new Map(roleRows.map(r => [r.key.slice('tax_person_role_v1_'.length), r.value]));
    if ([...roles.values()].some(role => !['ADULT', 'CHILD', 'OTHER'].includes(role))) throw new Error('Nie można odczytać roli osoby w gospodarstwie. Przywróć poprawną kopię danych.');
    const people = peopleRows.map(p => ({ id: p.id, name: p.name, birthDate: p.birthDate, taxResidence: p.taxResidence, role: (roles.get(p.id) ?? 'ADULT') as 'ADULT' | 'CHILD' | 'OTHER' }));
    const closedOn = await readClosedOn(this.prisma, accountsRows);
    const accounts = accountsRows.map(a => ({
      id: a.id, name: a.name, type: a.type, currency: a.currency, isActive: a.isActive,
      closedOn: closedOn.get(a.id) ?? null,
      ownerId: a.taxMetadata?.ownerId ?? null, taxTreatment: a.taxMetadata?.taxTreatment ?? (a.brokerAccountKind === 'IKE' || a.brokerAccountKind === 'IKZE' ? a.brokerAccountKind : 'UNKNOWN'),
      openingDate: a.taxMetadata?.openingDate ?? null, ownershipConfirmed: !!a.taxMetadata?.ownerId,
      suggestedTreatment: a.brokerAccountKind === 'IKE' || a.brokerAccountKind === 'IKZE' ? a.brokerAccountKind : null
    }));
    const incomes = incomeRows.map(row => ({
      id: row.id, personId: row.personId, taxYear: row.taxYear, sourceType: row.sourceType, receivedOn: row.receivedOn,
      revenueMinor: String(row.revenueMinor), costsMinor: String(row.costsMinor), socialMinor: String(row.socialMinor),
      advancesMinor: String(row.advancesMinor), evidence: row.evidence, note: row.note
    }));
    let householdDto: HouseholdInput | null = household ? { marriageDate: household.marriageDate, communityFrom: household.communityFrom, communityTo: household.communityTo } : null;
    if (contextRow) { try { householdDto = householdInput.parse({ ...JSON.parse(contextRow.value), ...householdDto }); } catch { throw new Error('Nie można odczytać ustawień gospodarstwa. Przywróć kopię lub skontaktuj się z pomocą.'); } }
    return {
      year, household: householdDto, people, accounts, incomes,
      issues: assessTaxFundingData({ year, household: householdDto, people, accounts, incomes }),
      calculation: { status: 'AVAILABLE' as const, message: 'Przejdź przez kroki przygotowania danych, sprawdź szacunek PIT i wybierz plan finansowania. Zakres obliczeń jest ograniczony i wymaga potwierdzonych dokumentów.' }
    };
  }

  async saveHousehold(input: HouseholdInput) {
    const { jointMode, jointPersonIds, ...data } = householdInput.parse(input);
    await this.prisma.$transaction(async db => {
      if (jointMode === 'COUPLE') {
        const people = await db.taxPerson.findMany({ where: { id: { in: jointPersonIds! }, householdId: HOUSEHOLD } });
        if (people.length !== 2) throw new Error('Wybierz dwie osoby z bieżącego gospodarstwa.');
        const children = await db.appSetting.findMany({ where: { key: { in: jointPersonIds!.map(id => `tax_person_role_v1_${id}`) }, value: 'CHILD' } });
        if (children.length) throw new Error('Dziecko / osoba na utrzymaniu nie może być wybrane jako małżonek do tego porównania.');
      }
      await db.taxHousehold.upsert({ where: { id: HOUSEHOLD }, create: { id: HOUSEHOLD, ...data }, update: data });
      if (jointMode !== undefined) {
        const value = JSON.stringify({ ...data, jointMode, jointPersonIds: jointMode === 'COUPLE' ? jointPersonIds : [] });
        await db.appSetting.upsert({ where: { key: 'tax_household_context_v1' }, create: { key: 'tax_household_context_v1', value }, update: { value } });
      }
    });
    return { saved: true };
  }

  async savePerson(input: TaxPersonInput) {
    const { id, role, ...data } = personInput.parse(input);
    return this.prisma.$transaction(async db => {
      await db.taxHousehold.upsert({ where: { id: HOUSEHOLD }, create: { id: HOUSEHOLD }, update: {} });
      if (id) {
        if (!await db.taxPerson.findFirst({ where: { id, householdId: HOUSEHOLD } })) throw new Error('Nie znaleziono osoby w tym gospodarstwie. Odśwież dane.');
        const person = await db.taxPerson.update({ where: { id }, data });
        if (role) await db.appSetting.upsert({ where: { key: `tax_person_role_v1_${id}` }, create: { key: `tax_person_role_v1_${id}`, value: role }, update: { value: role } });
        return { id: person.id };
      }
      if (await db.taxPerson.count({ where: { householdId: HOUSEHOLD } }) >= 100) throw new Error('Osiągnięto limit 100 osób w jednym profilu.');
      const person = await db.taxPerson.create({ data: { householdId: HOUSEHOLD, ...data } });
      await db.appSetting.create({ data: { key: `tax_person_role_v1_${person.id}`, value: role ?? 'ADULT' } });
      return { id: person.id };
    });
  }

  async deletePerson(id: string, confirmation: string) {
    if (confirmation !== 'Usuń osobę') throw new Error('Potwierdź usunięcie osoby.');
    return this.prisma.$transaction(async db => {
      if (!await db.taxPerson.findFirst({ where: { id, householdId: HOUSEHOLD } })) throw new Error('Nie znaleziono osoby.');
      if (await db.taxIncomeEntry.count({ where: { personId: id } })) throw new Error('Ta osoba ma zapisane przychody. Najpierw usuń jej wpisy przychodów.');
      const evidenceRows = await db.appSetting.findMany({ where: { key: { startsWith: 'tax_advanced_v1_' } }, select: { value: true } });
      for (const row of evidenceRows) {
        let value: { losses?: Array<{ personId?: string }>; capitalConfirmations?: Array<{ personId?: string }> };
        try { value = JSON.parse(row.value); } catch { throw new Error('Najpierw wyjaśnij uszkodzony zapis ewidencji podatkowej. Nie usunięto osoby.'); }
        if (!value || typeof value !== 'object') throw new Error('Najpierw wyjaśnij uszkodzony zapis ewidencji podatkowej. Nie usunięto osoby.');
        if (Array.isArray(value.losses) && value.losses.some(l => l?.personId === id)) throw new Error('Ta osoba ma zapisane straty PIT-38. Najpierw usuń jej wpisy strat w zakładce Inwestycje i wypłaty.');
        if (Array.isArray(value.capitalConfirmations) && value.capitalConfirmations.some(c => c?.personId === id)) throw new Error('Najpierw odznacz roczne potwierdzenia tej osoby w zakresie PIT-38. Nie usunięto osoby.');
      }
      await db.taxPerson.delete({ where: { id } });
      await db.appSetting.deleteMany({ where: { key: `tax_person_role_v1_${id}` } });
      return { deleted: true };
    });
  }

  async saveAccount(input: AccountTaxInput) {
    const { accountId, ...data } = accountTaxInput.parse(input);
    await this.prisma.$transaction(async db => {
      const account = await db.account.findFirst({ where: { id: accountId, deletedAt: null } });
      if (!account) throw new Error('Rachunek został usunięty lub nie istnieje.');
      if (data.ownerId && !await db.taxPerson.findFirst({ where: { id: data.ownerId, householdId: HOUSEHOLD } })) throw new Error('Wybierz osobę z bieżącego gospodarstwa.');
      if (['IKE', 'IKZE', 'PPK', 'OKI'].includes(data.taxTreatment) && !['INVESTMENT', 'BOND', 'SAVINGS'].includes(account.type)) throw new Error('Sprawdź typ rachunku. Zwykłe konto płatnicze nie powinno być oznaczone jako IKE, IKZE, PPK ani OKI.');
      if (!account.isActive) await rememberClosedOn(db, account, false);
      await db.taxAccountMetadata.upsert({ where: { accountId }, create: { accountId, ...data }, update: data });
      if (['INVESTMENT', 'BOND', 'SAVINGS'].includes(account.type)) await db.account.update({ where: { id: accountId }, data: { brokerAccountKind: data.taxTreatment === 'IKE' || data.taxTreatment === 'IKZE' ? data.taxTreatment : data.taxTreatment === 'UNKNOWN' || data.taxTreatment === 'PPK' || data.taxTreatment === 'OKI' || account.type !== 'INVESTMENT' ? null : account.currency === 'PLN' ? 'STANDARD_PLN' : account.currency === 'USD' ? 'STANDARD_USD' : null } });
    });
    return { saved: true };
  }

  async saveIncome(input: TaxIncomeInput) {
    const { id, ...parsed } = incomeInput.parse(input);
    const data = { ...parsed, revenueMinor: BigInt(parsed.revenueMinor), costsMinor: BigInt(parsed.costsMinor), socialMinor: BigInt(parsed.socialMinor), advancesMinor: BigInt(parsed.advancesMinor), note: parsed.note || null };
    return this.prisma.$transaction(async db => {
      if (!await db.taxPerson.findFirst({ where: { id: data.personId, householdId: HOUSEHOLD } })) throw new Error('Najpierw dodaj osobę w gospodarstwie.');
      if (id) {
        if (!await db.taxIncomeEntry.findFirst({ where: { id, person: { householdId: HOUSEHOLD } } })) throw new Error('Nie znaleziono wpisu przychodu.');
        await db.taxIncomeEntry.update({ where: { id }, data });
        return { id };
      }
      const row = await db.taxIncomeEntry.create({ data });
      return { id: row.id };
    });
  }

  /** Zapisane prognozy z pensji (miesiąc po miesiącu) — do poprawiania. */
  async salaryForecasts(year: number): Promise<StoredSalaryForecast[]> {
    const row = await this.prisma.appSetting.findUnique({ where: { key: `tax_salary_forecasts_v1_${year}` } });
    if (!row?.value) return [];
    try { const list = JSON.parse(row.value); return Array.isArray(list) ? list : []; } catch { return []; }
  }

  async saveSalaryForecast(input: SalaryForecastSave) {
    const value = salaryForecastSave.parse(input);
    const person = await this.prisma.taxPerson.findFirst({ where: { id: value.personId, householdId: HOUSEHOLD } });
    if (!person) throw new Error('Najpierw dodaj osobę w gospodarstwie.');
    const settings = (await this.taxReport(value.year)).settings.find(s => s.personId === value.personId) ?? annualDefaults(value.personId, value.year);
    const bonuses = value.bonusMinor.flatMap((amount, i) => amount && amount !== '0' ? [{ amountMinor: amount, month: i + 1 }] : []);
    const result = forecastFromSalary({ year: value.year, monthlyGrossMinor: value.monthlyGrossMinor, bonuses, pit2: value.pit2, elevatedCosts: value.elevatedCosts, birthDate: person.birthDate ? String(person.birthDate).slice(0, 10) : null, youthMode: settings.youthMode === 'DISABLED' ? 'DISABLED' : 'AUTO', ppkEmployerBps: value.ppkEmployerBps, ppkEmployeeBps: value.ppkEmployeeBps, contract: value.contract, mandateSocial: value.mandateSocial });
    const list = await this.salaryForecasts(value.year);
    const previous = value.id ? list.find(f => f.id === value.id) : undefined;
    const incomeIds: string[] = [];
    for (const part of result.parts) {
      const suffix = part.part === 'BEFORE_26' ? ' · do dnia 26. urodzin' : part.part === 'AFTER_26' ? ' · po 26. urodzinach' : '';
      const saved = await this.saveIncome({ personId: value.personId, taxYear: value.year, sourceType: value.contract, receivedOn: part.date, revenueMinor: part.revenueMinor, costsMinor: part.costsMinor, socialMinor: part.socialMinor, advancesMinor: part.advancesMinor, evidence: 'ESTIMATE', note: `Prognoza z pensji: ${value.employer}${suffix}`.slice(0, 500) } as TaxIncomeInput);
      incomeIds.push(saved.id);
    }
    const remove = [...new Set([...(previous?.incomeIds ?? []), ...(value.replaceIncomeIds ?? [])])].filter(id => !incomeIds.includes(id));
    if (remove.length) await this.prisma.taxIncomeEntry.deleteMany({ where: { id: { in: remove }, person: { householdId: HOUSEHOLD } } });
    const record: StoredSalaryForecast = { id: previous?.id ?? randomUUID(), personId: value.personId, employer: value.employer, monthlyGrossMinor: value.monthlyGrossMinor, bonusMinor: value.bonusMinor, pit2: value.pit2, elevatedCosts: value.elevatedCosts, ppkEmployerBps: value.ppkEmployerBps, ppkEmployeeBps: value.ppkEmployeeBps, contract: value.contract, mandateSocial: value.mandateSocial, incomeIds, updatedAt: new Date().toISOString() };
    const next = [...list.filter(f => f.id !== record.id && !f.incomeIds.some(id => remove.includes(id))), record];
    const key = `tax_salary_forecasts_v1_${value.year}`, json = JSON.stringify(next);
    await this.prisma.appSetting.upsert({ where: { key }, create: { key, value: json }, update: { value: json } });
    return { id: record.id, incomeIds };
  }

  async deleteSalaryForecast(year: number, id: string) {
    const list = await this.salaryForecasts(year);
    const found = list.find(f => f.id === id);
    if (!found) throw new Error('Nie znaleziono prognozy.');
    await this.prisma.taxIncomeEntry.deleteMany({ where: { id: { in: found.incomeIds }, person: { householdId: HOUSEHOLD } } });
    const key = `tax_salary_forecasts_v1_${year}`, json = JSON.stringify(list.filter(f => f.id !== id));
    await this.prisma.appSetting.upsert({ where: { key }, create: { key, value: json }, update: { value: json } });
    return { deleted: true };
  }

  /**
   * Zaczyna rok podatkowy od nowa: usuwa zarobki, prognozy, ulgi i potwierdzenia, odpowiedzi kreatora i ewidencję PIT-38
   * wybranego roku. Osoby, rachunki i transakcje (księga finansowa) zostają bez zmian.
   */
  async resetYear(year: number) {
    const keys = [`tax_setup_v1_${year}`, `tax_journey_v1_${year}`, `tax_salary_forecasts_v1_${year}`, `tax_advanced_v1_${year}`];
    return this.prisma.$transaction(async db => {
      const incomes = await db.taxIncomeEntry.deleteMany({ where: { taxYear: year, person: { householdId: HOUSEHOLD } } });
      const annual = await db.taxAnnualData.deleteMany({ where: { taxYear: year, person: { householdId: HOUSEHOLD } } });
      const settings = await db.appSetting.deleteMany({ where: { key: { in: keys } } });
      return { incomes: incomes.count, annual: annual.count, settings: settings.count };
    });
  }

  async deleteIncome(id: string) {
    const result = await this.prisma.taxIncomeEntry.deleteMany({ where: { id, person: { householdId: HOUSEHOLD } } });
    if (!result.count) throw new Error('Wpis został już usunięty lub nie istnieje.');
    return { deleted: true };
  }

  async saveAnnual(input: AnnualTaxInput) {
    const value = annualTaxInput.parse(input);
    if (!await this.prisma.taxPerson.findFirst({ where: { id: value.personId, householdId: HOUSEHOLD } })) throw new Error('Nie znaleziono osoby.');
    await this.prisma.taxAnnualData.upsert({ where: { personId_taxYear: { personId: value.personId, taxYear: value.taxYear } }, create: { personId: value.personId, taxYear: value.taxYear, valueJson: JSON.stringify(value) }, update: { valueJson: JSON.stringify(value) } });
    return { saved: true };
  }

  /** Podatek według kont (zwykłe / IKE / IKZE / PPK), symulacja wypłaty i optymalizacja na koniec roku. */
  /** Wpłaty na IKZE w danym roku z raportów brokera (rachunki tej osoby oznaczone jako IKZE). */
  async ikzeDeposits(year: number, personId: string) {
    const meta = await this.prisma.taxAccountMetadata.findMany({ where: { ownerId: personId, taxTreatment: 'IKZE' }, select: { accountId: true } });
    if (!meta.length) return { accounts: 0, amountMinor: '0', operations: 0 };
    const ops = await this.prisma.xtbCashOperation.findMany({ where: { accountId: { in: meta.map(m => m.accountId) }, type: { in: ['DEPOSIT', 'IKZE_DEPOSIT'] as never }, time: { gte: polishYearRange(year).from, lt: polishYearRange(year).to } }, select: { accountId: true, amountMinor: true, rawType: true, comment: true } });
    const sum = ops.filter(o => !isInstitutionTransfer(o)).reduce((n, o) => { const v = BigInt(o.amountMinor as unknown as bigint); return n + (v < 0n ? -v : v); }, 0n);
    // Rachunki bez raportu brokera (np. IKZE w obligacjach): wpłaty z przelewów albo zakupów obligacji w księdze aplikacji.
    const brokerAccounts = new Set((await this.prisma.xtbCashOperation.findMany({ where: { accountId: { in: meta.map(m => m.accountId) } }, select: { accountId: true }, distinct: ['accountId'] })).map(o => o.accountId));
    const ledgerIds = meta.map(m => m.accountId).filter(id => !brokerAccounts.has(id));
    const { from, to } = polishYearRange(year);
    const ledger = await ledgerPensionDeposits(this.prisma as unknown as LedgerDepositDb, ledgerIds, from, to, new Set(meta.map(m => m.accountId)));
    const ledgerSum = [...ledger.values()].reduce((n, d) => n + d.amountMinor, 0n);
    const ledgerOps = [...ledger.values()].reduce((n, d) => n + d.operations, 0);
    return { accounts: meta.length, amountMinor: String(sum + ledgerSum), operations: ops.length + ledgerOps };
  }
  /** Grupa aktywa na OKI (art. 26 ust. 1): null przywraca rozpoznanie automatyczne. */
  async saveOkiAssetGroup(instrumentId: string, group: OkiAssetGroup | null) {
    return this.updateOkiSetting(OKI_ASSET_GROUPS_KEY, okiAssetGroups, current => {
      const { [instrumentId]: _removed, ...rest } = current;
      return group === null ? rest : { ...rest, [instrumentId]: group };
    });
  }

  /** Stawka i kwoty wolne roku z Monitora Polskiego albo stopa NBP. */
  async saveOkiYearParams(year: number, params: OkiYearParams) {
    if (okiRateBps(year) !== null) throw new Error(`Stawkę na ${year} r. określa ustawa. Nie trzeba jej wpisywać.`);
    return this.updateOkiSetting(OKI_YEAR_PARAMS_KEY, okiYearParamsMap, current => ({ ...current, [String(year)]: params }));
  }

  private async updateOkiSetting<T>(key: string, schema: ZodType<T>, change: (current: T) => T) {
    return this.prisma.$transaction(async db => {
      const row = await db.appSetting.findUnique({ where: { key } });
      const parsed = schema.safeParse(row ? jsonOrNull(row.value) : {});
      if (!parsed.success) throw new Error('Zapisane ustawienia OKI są uszkodzone. Nie nadpisaliśmy ich. Przywróć kopię albo skontaktuj się z pomocą.');
      const value = JSON.stringify(schema.parse(change(parsed.data)));
      await db.appSetting.upsert({ where: { key }, create: { key, value }, update: { value } });
      return { saved: true };
    });
  }

  async accountTaxBreakdown(year: number, personId: string) { return accountTaxBreakdown({ prisma: this.prisma, parent: this, finance: this.finance }, year, personId); }

  async taxReport(year: number) {
    const data = await this.overview(year);
    const rows = await this.prisma.taxAnnualData.findMany({ where: { taxYear: year, person: { householdId: HOUSEHOLD } } });
    const settings = rows.map(row => {
      try {
        const value = annualTaxInput.parse(JSON.parse(row.valueJson));
        if (value.personId !== row.personId || value.taxYear !== row.taxYear) throw new Error('Niezgodny właściciel ustawień');
        return value;
      }
      catch { throw new Error('Zapisane ustawienia roczne są niezgodne z tą wersją modułu. Nie obliczono podatku.'); }
    });
    const setupState = await readTaxSetup(this.prisma, year).catch(() => null);
    const childrenCount = Math.max(setupState?.childrenCount ?? 0, data.people.filter(p => p.role === 'CHILD').length);
    return { ...calculateHouseholdPIT({ year, people: data.people, incomes: data.incomes, household: data.household, settings, childrenCount }), settings, inputs: data.incomes, calculatedAt: new Date().toISOString() };
  }

  async fundingSources(): Promise<{ capturedAt: string; sources: FundingSource[]; fxRatesPln: Array<{ currency: string; rate: number }>; fx: FxStatusDto | null }> {
    const currentYear = Number(new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Warsaw' }).slice(0, 4));
    const [data, portfolio, bonds] = await Promise.all([this.overview(currentYear), this.finance.portfolioSummary(), this.finance.listBondValuations({ readOnly: true })]);
    const capturedAt = new Date().toISOString();
    const sources: FundingSource[] = [];
    const accounts = new Map(data.accounts.map(a => [a.id, a]));
    const isPension = (id: string | null) => id && ['IKE', 'IKZE'].includes(accounts.get(id)?.taxTreatment ?? '');
    const valuePln = (amount: { amountMinor: string; currency: string }): bigint | null => {
      if (amount.currency === 'PLN') return BigInt(amount.amountMinor);
      const rate = portfolio.fxRatesPln?.find(r => r.currency === amount.currency)?.rate;
      return rate && Number.isFinite(rate) && rate > 0 ? convertBetweenRates(BigInt(amount.amountMinor), rate, 1) : null;
    };
    const pension = new Map<string, { value: bigint; complete: boolean; warnings: string[] }>();
    const negativeCash = new Set(portfolio.xtbAccounts.filter(a => BigInt(a.cashBalance.amountMinor) < 0n).map(a => a.accountId));
    const add = (source: FundingSource) => {
      if (source.accountId && (accounts.get(source.accountId)?.taxTreatment === 'UNKNOWN' || negativeCash.has(source.accountId))) {
        sources.push({ ...source, valueMinor: null, warnings: [...source.warnings, 'Potwierdź rodzaj podatkowy konta i rozlicz ujemną gotówkę rachunku, jeśli występuje. Tego źródła nie uznajemy za dostępną kwotę netto.'] });
        return;
      }
      // PPK: wypłata przed 60. rokiem życia ma osobne zasady (zwrot 30% wpłat pracodawcy do ZUS, utrata dopłat państwa,
      // 19% od zysku). Nie liczymy jej automatycznie, więc nie podajemy kwoty netto.
      if (source.accountId && accounts.get(source.accountId)?.taxTreatment === 'PPK') {
        sources.push({ ...source, valueMinor: null, warnings: [...source.warnings, 'PPK: wcześniejsza wypłata oznacza zwrot 30% wpłat pracodawcy do ZUS, utratę dopłat państwa i 19% podatku od zysku. Aplikacja tego nie liczy — nie uznajemy kwoty za dostępną.'] });
        return;
      }
      if (source.accountId && isPension(source.accountId)) {
        const item = pension.get(source.accountId) ?? { value: 0n, complete: true, warnings: [] };
        if (source.valueMinor === null) item.complete = false; else item.value += BigInt(source.valueMinor);
        item.warnings.push(...source.warnings); pension.set(source.accountId, item);
      } else sources.push(source);
    };
    for (const position of portfolio.positions.filter(p => p.status === 'OPEN')) {
      const amount = position.currentPrice ? valuePln(position.value) : null;
      const warnings = ['Cena sprzedaży jest założeniem. Podatkowy koszt partii nie jest równy automatycznie średniej cenie zakupu.'];
      if (position.value.currency !== 'PLN') warnings.push('Wartość aktywa w PLN używa bieżącego kursu. Kursy do rozliczenia podatku mogą być inne i wymagają właściwych dat.');
      if (!position.currentPrice) warnings.push('Brak notowania — źródło zablokowane do czasu uzupełnienia ceny.');
      if (position.quoteDate && Date.now() - Date.parse(position.quoteDate) > 14 * 86400000) warnings.push('Notowanie jest starsze niż 14 dni.');
      add({ id: `position:${position.id}`, accountId: position.accountId, kind: 'POSITION', label: `${position.name} (${position.ticker}) — ${accounts.get(position.accountId)?.name ?? ''}`, valueMinor: amount === null ? null : String(amount), priceDate: position.quoteDate, source: position.quoteSource, warnings });
    }
    for (const account of portfolio.xtbAccounts) {
      const amount = valuePln(account.cashBalance);
      if (!account.accountId) continue;
      add({ id: `cash:${account.accountId}`, accountId: account.accountId, kind: 'CASH', label: `${account.accountName} — wolna gotówka`, valueMinor: amount === null ? null : String(amount > 0n ? amount : 0n), priceDate: capturedAt, source: 'Księga brokera', warnings: [] });
    }
    for (const bond of bonds.filter(b => !b.isRedeemed && !b.payout && (!b.accountId || accounts.has(b.accountId)))) {
      add({ id: `bond:${bond.id}`, accountId: bond.accountId, kind: 'BOND', label: `${bond.seriesCode} — ${bond.quantity} szt.`, valueMinor: bond.currentValue.amountMinor, priceDate: capturedAt, source: 'Wycena modułu Obligacje', warnings: ['To wartość bieżąca brutto, nie gwarantowana kwota wcześniejszego wykupu. Wpisz opłatę konkretnej emisji, podatek i rzeczywistą datę dostępności środków.'] });
    }
    for (const account of data.accounts.filter(a => ['CHECKING', 'CASH'].includes(a.type) && a.isActive)) {
      const metrics = await this.finance.accountMetrics({ accountId: account.id });
      const amount = metrics.fx?.complete === false ? null : valuePln(metrics.freeFunds);
      sources.push({ id: `cash:${account.id}`, accountId: account.id, kind: 'CASH', label: account.name, valueMinor: amount === null ? null : String(amount > 0n ? amount : 0n), priceDate: capturedAt, source: 'Księga konta', warnings: [] });
    }
    for (const [accountId, p] of pension) sources.push({ id: `pension:${accountId}`, accountId, kind: 'PENSION', label: `${accounts.get(accountId)?.name} — ${accounts.get(accountId)?.taxTreatment}`, valueMinor: p.complete ? String(p.value) : null, priceDate: capturedAt, source: 'Cały rachunek, pozycje i gotówka', warnings: [...new Set([...p.warnings, 'To wartość rachunku, nie kwota netto zwrotu. Podatek od zwrotu wymaga historii całego IKE/IKZE i potwierdzenia instytucji.'])] });
    return { capturedAt, sources, fxRatesPln: (portfolio.fxRatesPln ?? []).map(rate => ({ currency: rate.currency, rate: rate.rate })), fx: portfolio.fx ?? null };
  }

  async previewScenario(raw: FundingPlanInput) {
    const input = fundingPlanInput.parse(raw);
    const sources = await this.fundingSources();
    const asOfDay = new Date(sources.capturedAt).toLocaleDateString('sv-SE', { timeZone: 'Europe/Warsaw' });
    if (input.from < asOfDay) throw new Error('Bieżących sald nie używamy do odtwarzania przeszłości. Ustaw początek planu na dziś lub później.');
    const taxSnapshot = await this.taxReport(input.taxYear);
    const result = projectLiquidity(input, sources.sources);
    if (taxSnapshot.excludedDependents.length) result.warnings.push('Plan nie dolicza dochodów dzieci i osób na utrzymaniu ani podatku od nich. Ulga na dzieci jest w wyliczeniu PIT, a do planu trafi dopiero razem ze zwrotem lub dopłatą, które dodasz jako zdarzenie.');
    result.warnings.push('Plan nie dodaje automatycznie zwrotu ani dopłaty PIT gospodarstwa. Dodaj osobne zdarzenie według wybranego rozliczenia.');
    if (!taxSnapshot.people.length || taxSnapshot.people.some(p => p.taxMinor === null)) result.warnings.push('PIT gospodarstwa jest niepełny. Zweryfikuj, czy plan obejmuje ewentualną dopłatę podatku.');
    if (sources.sources.some(s => s.valueMinor === null)) result.warnings.push('Znana wartość pozostałych aktywów jest sumą częściową — niektóre źródła nie mają kompletnej wyceny lub klasyfikacji.');
    const snapshot = { previewId: randomUUID(), input, sourceSnapshot: sources, taxSnapshot, result, capturedAt: sources.capturedAt };
    for (const [id, item] of this.previews) if (item.expires < Date.now()) this.previews.delete(id);
    if (this.previews.size >= 25) this.previews.delete(this.previews.keys().next().value!);
    const json = JSON.stringify(snapshot);
    if (json.length > 2 * 1024 * 1024) throw new Error('Migawka zawiera zbyt wiele danych do bezpiecznego zapisu. Ogranicz zakres planu lub liczbę wpisów.');
    this.previews.set(snapshot.previewId, { expires: Date.now() + 15 * 60000, json });
    return snapshot;
  }

  async saveScenario(previewId: string) {
    const preview = this.previews.get(previewId);
    if (!preview || preview.expires < Date.now()) throw new Error('Podgląd wygasł. Przelicz scenariusz ponownie i sprawdź wyniki przed zapisem.');
    if (preview.storedId) return { id: preview.storedId };
    const snapshot = JSON.parse(preview.json) as Awaited<ReturnType<TaxFundingService['previewScenario']>>;
    const row = await this.prisma.fundingScenario.upsert({ where: { id: previewId }, create: { id: previewId, name: snapshot.input.name, inputJson: JSON.stringify(snapshot.input), snapshotJson: preview.json }, update: {} });
    preview.storedId = row.id;
    return { id: row.id };
  }

  async duplicateScenario(id: string) {
    const row = await this.prisma.fundingScenario.findUnique({ where: { id } });
    if (!row) throw new Error('Nie znaleziono scenariusza.');
    const copy = await this.prisma.fundingScenario.create({ data: { name: `${row.name} — kopia`.slice(0, 100), inputJson: row.inputJson, snapshotJson: row.snapshotJson } });
    return { id: copy.id };
  }

  async listScenarios(page = 0, size = 25) {
    if (!Number.isInteger(page) || page < 0 || !Number.isInteger(size) || size < 1 || size > 100) throw new Error('Nieprawidłowa strona scenariuszy.');
    const rows = await this.prisma.fundingScenario.findMany({ orderBy: [{ createdAt: 'desc' }, { id: 'asc' }], skip: page * size, take: size });
    return rows.map(row => {
      try {
        if (row.snapshotJson.length > 2 * 1024 * 1024) throw new Error('Za duża migawka');
        const snapshot = JSON.parse(row.snapshotJson) as Awaited<ReturnType<TaxFundingService['previewScenario']>>;
        fundingPlanInput.parse(snapshot.input);
        const keys = ['initialCashMinor', 'endingCashMinor', 'endingAvailableMinor', 'taxOutstandingMinor', 'minAvailableMinor', 'feesMinor', 'taxTotalMinor', 'grossReceiptsMinor', 'expensesMinor', 'remainingSourceValueMinor'] as const;
        if (!Number.isFinite(Date.parse(snapshot.capturedAt)) || snapshot.result?.engineVersion !== 'liquidity-v1'
          || keys.some(key => typeof snapshot.result[key] !== 'string' || !/^-?\d{1,40}$/.test(snapshot.result[key]))
          || !Array.isArray(snapshot.result.warnings) || !snapshot.result.warnings.every(w => typeof w === 'string')
          || !Array.isArray(snapshot.result.timeline) || snapshot.result.timeline.length > 1000
          || !snapshot.result.timeline.every(t => typeof t.date === 'string' && typeof t.label === 'string' && [t.cashMinor, t.taxReserveMinor, t.availableMinor].every(v => typeof v === 'string' && /^-?\d{1,40}$/.test(v)))) throw new Error('Niezgodna migawka');
        return { id: row.id, name: row.name, createdAt: row.createdAt.toISOString(), snapshot };
      } catch { throw new Error('Nie można odczytać zapisanego scenariusza. Dane nie zostały nadpisane.'); }
    });
  }

  async scenarioCount() { return this.prisma.fundingScenario.count(); }

  async deleteScenario(id: string) {
    await this.prisma.fundingScenario.delete({ where: { id } });
    return { deleted: true };
  }
}
