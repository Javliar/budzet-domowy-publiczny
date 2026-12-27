import type { PrismaClient } from '@main/infrastructure/persistence/generated';
import { advancedTaxState, corporateAcquisitionInput, emptyAdvanced, PENSION_STATEMENTS_KEY, pensionStatements, type AdvancedTaxState, type AutomaticFundingInput, type CorporateAcquisitionInput } from '@shared/taxAdvanced';
import type { TaxFundingService } from './TaxFundingService';
import { calculateCapital, decimalUnits, groupCapitalErrors, max0, roundPln, suggestLossCarryforward, type CapitalTrade } from './capitalEngine';
import { pensionWithdrawal, bondWithdrawal, rankFundingVariants, ageOn, type FundingCandidate } from './withdrawalEngine';
import { ForeignExchange } from '../finance/ForeignExchange';
import { calculateHouseholdPIT, separateRefundMinor } from './pitEngine';
import { annualDefaults } from '@shared/taxPlanning';
import { createHash, randomUUID } from 'node:crypto';
import { displayTaxQuantity, simulateTaxSales, type TaxSaleOption } from './portfolioTaxPreview';
import { calculateDividends, warsawDay, type DividendRate } from './dividendEngine';
import { readPensionStatements } from './accountTaxBreakdown';
import { isXtbCommission, xtbCashKind } from '@domowy-portfel/core/src/xtbReport';
import { FinanceService } from '../finance/FinanceService';
import { hasTaxRules, taxRuleYearsText } from '@shared/taxYears';

const previousDay = (day: string) => new Date(Date.parse(day) - 86400000).toISOString().slice(0, 10);
const today = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Warsaw' });
/** Warianty liczymy tylko dla operacji od dziś do końca roku podatkowego, dla którego są sprawdzone reguły. */
function assertOperationInYear(year: number, on: string): void {
  const now = today(), currentYear = Number(now.slice(0, 4)), dateYear = Number(on.slice(0, 4));
  if (!hasTaxRules(year) || dateYear > currentYear && !hasTaxRules(dateYear)) throw new Error(`Nie policzymy podatku za ${hasTaxRules(year) ? dateYear : year}: aplikacja ma sprawdzone reguły za ${taxRuleYearsText}. Brak reguł nie oznacza zerowego podatku.`);
  if (year !== currentYear) throw new Error(`Warianty liczymy z dzisiejszych wycen, więc tylko za bieżący rok podatkowy (${currentYear}). Wybierz rok ${currentYear}.`);
  if (on < now) throw new Error('Wybierz datę od dziś, nie wcześniejszą.');
  if (dateYear !== year) throw new Error(`Data ${on} należy do innego roku podatkowego. Za ${year} wybierz dzień do 31 grudnia ${year}; operację z ${dateYear} policzysz od 1 stycznia ${dateYear}, po wybraniu roku ${dateYear}.`);
}
export class AdvancedTaxService {
  constructor(private readonly db: PrismaClient, private readonly parent: Pick<TaxFundingService, 'overview' | 'fundingSources' | 'taxReport'>) {}
  async load(year: number) {
    const row = await this.db.appSetting.findUnique({ where: { key: `tax_advanced_v1_${year}` } });
    if (!row) return emptyAdvanced(year);
    if (row.value.length > 4 * 1024 * 1024) throw new Error('Dane podatkowe przekraczają bezpieczny rozmiar. Zachowaj kopię i skontaktuj się z pomocą.');
    let state: AdvancedTaxState;
    try { state = advancedTaxState.parse(JSON.parse(row.value)); }
    catch { throw new Error('Zapisana ewidencja podatkowa jest niezgodna z tą wersją. Dane nie zostały nadpisane. Zachowaj kopię i skontaktuj się z pomocą.'); }
    if (state.year !== year) throw new Error('Niezgodny rok zapisanych danych.');
    return state;
  }
  async save(raw: AdvancedTaxState) {
    const state = advancedTaxState.parse(raw), data = await this.parent.overview(state.year);
    if (state.trades.some(t => t.confirmed && (t.taxDate > today() || t.feeDate > today()))) throw new Error('Przyszłe operacje nie mogą być potwierdzoną historią podatkową. Użyj scenariusza.');
    const prior = await this.load(state.year);
    if (state.capitalConfirmations.some(c => !data.people.some(p => p.id === c.personId))) throw new Error('Potwierdzenie dotyczy osoby spoza bieżącego gospodarstwa.');
    if (state.accounts.some(a => !data.accounts.some(b => b.id === a.accountId) && !prior.accounts.some(p => JSON.stringify(p) === JSON.stringify(a))) || state.losses.some(l => !data.people.some(p => p.id === l.personId))) throw new Error('Wybierz konta i osoby bieżącego profilu.');
    const ids = await this.db.trade.findMany({ where: { id: { in: state.trades.map(t => t.tradeId) }, account: { deletedAt: null } }, select: { id: true } });
    const validIds = new Set(ids.map(i => i.id));
    if (state.trades.some(t => !validIds.has(t.tradeId) && !prior.trades.some(p => JSON.stringify(p) === JSON.stringify(t)))) throw new Error('Część transakcji nie istnieje lub pochodzi z usuniętego konta. Odśwież dane.');
    const value = JSON.stringify(state);
    if (value.length > 4 * 1024 * 1024) throw new Error('Za dużo danych podatkowych.');
    await this.db.appSetting.upsert({ where: { key: `tax_advanced_v1_${state.year}` }, create: { key: `tax_advanced_v1_${state.year}`, value }, update: { value } });
    return { saved: true };
  }
  /**
   * Suma wpłat na IKE/IKZE/PPK z zestawienia instytucji (np. po przeniesieniu z innej instytucji), na dzisiaj; null usuwa wpis.
   * Osobny klucz, wspólny dla lat: nie zmienia oświadczeń ewidencji (pensionHistoryConfirmed/pensionBasisMinor).
   */
  async savePensionContributions(year: number, accountId: string, contributionsMinor: string | null) {
    const data = await this.parent.overview(year);
    const account = data.accounts.find(a => a.id === accountId);
    if (!account || !['IKE', 'IKZE', 'PPK'].includes(account.taxTreatment)) throw new Error('Wybierz rachunek IKE, IKZE lub PPK.');
    return this.db.$transaction(async db => {
      const statements = await readPensionStatements(db as unknown as PrismaClient);
      if (contributionsMinor === null) delete statements[accountId];
      else statements[accountId] = { contributionsMinor, asOf: today() };
      const value = JSON.stringify(pensionStatements.parse(statements));
      await db.appSetting.upsert({ where: { key: PENSION_STATEMENTS_KEY }, create: { key: PENSION_STATEMENTS_KEY, value }, update: { value } });
      return { saved: true };
    });
  }
  async context(year: number) {
    const [data, state, rows] = await Promise.all([this.parent.overview(year), this.load(year), this.db.trade.findMany({ where: { account: { deletedAt: null }, executedAt: { lt: new Date(`${year + 1}-01-01T00:00:00Z`) } }, include: { instrument: true }, orderBy: [{ executedAt: 'asc' }, { id: 'asc' }], take: 10001 })]);
    if (rows.length > 10000) throw new Error('Historia przekracza 10 000 operacji. Ten zakres wymaga osobnego przeglądu; nie obliczamy uciętej historii.');
    const trades: CapitalTrade[] = rows.map(t => {
      const value = { id: t.id, accountId: t.accountId, instrumentId: t.instrumentId, label: `${t.instrument.name} (${t.instrument.ticker})`, type: t.instrument.type, side: t.side, quantity: String(t.quantity), priceMinor: String(t.priceMinor), commissionMinor: String(t.commissionMinor), taxMinor: String(t.taxMinor), currency: t.currency, executedOn: t.executedAt.toLocaleDateString('sv-SE', { timeZone: 'Europe/Warsaw' }) };
      return { ...value, fingerprint: createHash('sha256').update(JSON.stringify({ ...value, executedAt: t.executedAt.toISOString() })).digest('hex') };
    });
    return { data, state, trades };
  }
  async prepareTrade(year: number, tradeId: string, taxDate: string, feeDate: string, sequence: number) {
    const { trades } = await this.context(year), trade = trades.find(t => t.id === tradeId);
    if (!trade || taxDate < trade.executedOn || taxDate > today() || feeDate > today()) throw new Error('Wybierz istniejącą transakcję i rzeczywiste daty z dokumentu (nie przyszłe).');
    const fx = await new ForeignExchange(this.db.appSetting).historical([{ currency: trade.currency, date: previousDay(taxDate) }, { currency: trade.currency, date: previousDay(feeDate) }]);
    const rateFor = (date: string) => {
      if (trade.currency === 'PLN') return { rate: '1', date: previousDay(date) };
      const rate = [...(fx.historical.get(trade.currency) ?? [])].reverse().find(r => r.date < date && Date.parse(date) - Date.parse(r.date) <= 10 * 86400000);
      if (!rate) throw new Error('Nie znaleziono wcześniejszego kursu NBP. Nie podstawiamy kursu bieżącego.');
      return { rate: String(rate.rate), date: rate.date };
    };
    const a = rateFor(taxDate), b = rateFor(feeDate);
    return { tradeId, tradeFingerprint: trade.fingerprint!, taxDate, feeDate, grossMinor: String((decimalUnits(trade.quantity) * BigInt(trade.priceMinor) + 50000000n) / 100000000n), rate: a.rate, rateDate: a.date, feeRate: b.rate, feeRateDate: b.date, sequence, confirmed: false };
  }
  /**
   * Przygotowuje ewidencję PIT-38 ze wszystkich zaimportowanych transakcji zwykłych rachunków osoby (do końca roku):
   * data przychodu/kosztu = data operacji z historii brokera, kurs NBP z ostatniego wcześniejszego notowania,
   * kolejność według godziny operacji. Nie nadpisuje transakcji potwierdzonych wcześniej ręcznie (ten sam odcisk).
   * Data rozliczenia u brokera (T+1/T+2) może się różnić — użytkownik może poprawić pojedynczą transakcję.
   */
  async prepareImportedTrades(year: number, personId: string) {
    const built = await this.buildImportedEvidence(year, personId);
    await this.save(built.state);
    return { prepared: built.prepared, kept: built.kept, skipped: built.skipped, total: built.total };
  }

  /**
   * Wstępne wyliczenie sprzedaży roku z importu (daty z brokera, kursy NBP z dnia poprzedniego) — bez zapisu.
   * Pokazuje, ile wyniesie zysk po potwierdzeniu transakcji i dlaczego poszczególne sprzedaże się nie liczą.
   */
  async yearSalesPreview(year: number, personId: string) {
    const { data, trades } = await this.context(year);
    const built = await this.buildImportedEvidence(year, personId);
    const accounts = data.accounts.filter(a => a.type === 'INVESTMENT');
    const r = calculateCapital(year, personId, accounts, trades, built.state);
    const yearSales = trades.filter(t => t.side === 'SELL' && t.executedOn.startsWith(String(year)) && accounts.some(a => a.id === t.accountId && a.ownerId === personId && a.taxTreatment === 'STANDARD'));
    const counted = new Set(r.sales.map(s => s.id));
    const problems = yearSales.filter(t => !counted.has(t.id)).map(t => ({ tradeId: t.id, accountId: t.accountId, label: `${t.label} (${t.executedOn})`, reason: built.skipped.find(s => s.tradeId === t.id)?.reason ?? r.errors.find(e => e.startsWith(t.label + ' (' + t.executedOn + ')')) ?? r.errors.find(e => e.startsWith(t.label + ':')) ?? 'Rachunek ma kwoty wpisane ręcznie albo instrument jest wyłączony z PIT-38.' }));
    return { sales: r.sales, problems, unconfirmed: built.prepared, yearSellCount: yearSales.length };
  }

  private async buildImportedEvidence(year: number, personId: string) {
    const { data, state, trades } = await this.context(year);
    const person = data.people.find(p => p.id === personId);
    if (!person) throw new Error('Najpierw wybierz osobę gospodarstwa.');
    const accountIds = new Set(data.accounts.filter(a => a.type === 'INVESTMENT' && a.ownerId === personId && a.taxTreatment === 'STANDARD').map(a => a.id));
    if (!accountIds.size) throw new Error('Przypisz tej osobie zwykłe rachunki inwestycyjne (Rachunki i właściciele).');
    const limit = `${year}-12-31` < today() ? `${year}-12-31` : today();
    const relevant = trades.filter(t => accountIds.has(t.accountId) && t.executedOn <= limit);
    const kept = new Map(state.trades.filter(e => e.confirmed && relevant.some(t => t.id === e.tradeId && t.fingerprint === e.tradeFingerprint)).map(e => [e.tradeId, e]));
    const times = new Map((await this.db.trade.findMany({ where: { id: { in: relevant.map(t => t.id) } }, select: { id: true, executedAt: true } })).map(r => [r.id, r.executedAt.getTime()]));
    const foreign = relevant.filter(t => t.currency !== 'PLN' && !kept.has(t.id));
    const fx = await new ForeignExchange(this.db.appSetting).historical(foreign.map(t => ({ currency: t.currency, date: previousDay(t.executedOn) })));
    const sequences = new Map<string, number>();
    const skipped: Array<{ tradeId: string; label: string; reason: string }> = [];
    const prepared: AdvancedTaxState['trades'] = [];
    for (const t of [...relevant].sort((a, b) => a.executedOn.localeCompare(b.executedOn) || (times.get(a.id) ?? 0) - (times.get(b.id) ?? 0) || a.id.localeCompare(b.id))) {
      const key = `${t.accountId}:${t.instrumentId}:${t.executedOn}`;
      const sequence = sequences.get(key) ?? 0; sequences.set(key, sequence + 1);
      if (kept.has(t.id)) { prepared.push(kept.get(t.id)!); continue; }
      let rate = { rate: '1', date: previousDay(t.executedOn) };
      if (t.currency !== 'PLN') {
        const found = [...(fx.historical.get(t.currency) ?? [])].reverse().find(r => r.date < t.executedOn && Date.parse(t.executedOn) - Date.parse(r.date) <= 10 * 86400000);
        if (!found) { skipped.push({ tradeId: t.id, label: `${t.label} (${t.executedOn})`, reason: 'Brak wcześniejszego kursu NBP — uzupełnij ręcznie.' }); continue; }
        rate = { rate: String(found.rate), date: found.date };
      }
      let units: bigint;
      try { units = decimalUnits(t.quantity); } catch { skipped.push({ tradeId: t.id, label: `${t.label} (${t.executedOn})`, reason: 'Nieobsługiwana precyzja ilości.' }); continue; }
      prepared.push({ tradeId: t.id, tradeFingerprint: t.fingerprint ?? null, taxDate: t.executedOn, feeDate: t.executedOn, grossMinor: String((units * BigInt(t.priceMinor) + 50000000n) / 100000000n), rate: rate.rate, rateDate: rate.date, feeRate: rate.rate, feeRateDate: rate.date, sequence, confirmed: true });
    }
    const untouched = state.trades.filter(e => !relevant.some(t => t.id === e.tradeId));
    return { state: { ...state, trades: [...untouched, ...prepared] }, prepared: prepared.length - kept.size, kept: kept.size, skipped, total: relevant.length };
  }

  /** Sprzedaże bez udokumentowanego zakupu: ile akcji brakuje na rachunku, od kiedy — do uzupełnienia przydziałem. */
  async missingAcquisitions(year: number, personId: string) {
    const { data, trades } = await this.context(year);
    const accounts = new Map(data.accounts.filter(a => a.type === 'INVESTMENT' && a.ownerId === personId && a.taxTreatment === 'STANDARD').map(a => [a.id, a]));
    const groups = new Map<string, { accountId: string; instrumentId: string; label: string; currency: string; balance: bigint; worst: bigint; firstShortDate: string | null }>();
    for (const t of [...trades].filter(t => accounts.has(t.accountId) && t.executedOn <= `${year}-12-31`).sort((a, b) => a.executedOn.localeCompare(b.executedOn) || (a.side === 'BUY' ? -1 : 1))) {
      const key = `${t.accountId}:${t.instrumentId}`;
      const g = groups.get(key) ?? { accountId: t.accountId, instrumentId: t.instrumentId, label: t.label, currency: t.currency, balance: 0n, worst: 0n, firstShortDate: null };
      let q: bigint; try { q = decimalUnits(t.quantity); } catch { continue; }
      g.balance += t.side === 'BUY' ? q : -q;
      if (g.balance < g.worst) { g.worst = g.balance; g.firstShortDate ??= t.executedOn; }
      groups.set(key, g);
    }
    const units = (n: bigint) => { const s = String(n); const whole = n / 100000000n, frac = n % 100000000n; return frac ? `${whole}.${String(frac).padStart(8, '0').replace(/0+$/, '')}` : String(whole); };
    return [...groups.values()].filter(g => g.worst < 0n).map(g => ({ accountId: g.accountId, accountName: accounts.get(g.accountId)?.name ?? '', instrumentId: g.instrumentId, label: g.label, currency: g.currency, missingQuantity: units(-g.worst), firstSaleDate: g.firstShortDate! }));
  }

  /** Zapisuje przydział akcji (bonus, podział, darowizna, spadek) jako transakcję nabycia w portfelu, bez ruchu gotówki. */
  async addCorporateAcquisition(raw: CorporateAcquisitionInput) {
    const input = corporateAcquisitionInput.parse(raw);
    const account = (await this.parent.overview(input.year)).accounts.find(a => a.id === input.accountId);
    if (!account || account.ownerId !== input.personId) throw new Error('Wybierz zwykły rachunek tej osoby.');
    const instrument = await this.db.instrument.findUnique({ where: { id: input.instrumentId } });
    if (!instrument) throw new Error('Nie znaleziono instrumentu.');
    const quantity = decimalUnits(input.quantity);
    const priceMinor = quantity > 0n ? (BigInt(input.costMinor) * 100000000n + quantity / 2n) / quantity : 0n;
    await new FinanceService(this.db as never).createTrade({ accountId: input.accountId, ticker: instrument.ticker, instrumentName: instrument.name, instrumentType: instrument.type as never, currency: instrument.currency, side: 'BUY', quantity: input.quantity, priceMinor: String(priceMinor), executedAt: new Date(`${input.date}T09:00:00Z`).toISOString(), externalId: `CORPORATE:${input.kind}:${randomUUID()}` } as never);
    // Nowa transakcja dostaje datę podatkową i kurs NBP tak jak transakcje z importu.
    return this.prepareImportedTrades(input.year, input.personId);
  }

  /** Propozycja strat z lat ubiegłych na podstawie pełnej historii transakcji (wymaga potwierdzenia „cała historia”). */
  async lossSuggestions(year: number, personId: string) {
    const r = await this.report(year, personId);
    const full = !!r.state.capitalConfirmations.find(c => c.personId === personId)?.complete;
    const unconfirmedTrades = r.report.errors.filter(e => e.includes('potwierdź datę podatkową') || e.includes('przewyższa udokumentowane')).length;
    return { full, unconfirmedTrades, yearlyGains: r.report.yearlyGains, suggestions: suggestLossCarryforward(r.report.yearlyGains, year), existing: r.state.losses.filter(l => l.personId === personId).map(l => l.year) };
  }

  async report(year: number, personId: string) {
    const context = await this.context(year);
    const person = context.data.people.find(p => p.id === personId);
    if (!person) throw new Error('Najpierw wybierz osobę gospodarstwa.');
    const tradeById = new Map(context.trades.map(t => [t.id, t]));
    // Do not trust client-supplied rates: validate them against NBP in the main process.
    const points = context.state.trades.flatMap(e => {
      const t = tradeById.get(e.tradeId);
      return t && e.confirmed && e.taxDate <= today() && e.feeDate <= today() ? [{ currency: t.currency, date: previousDay(e.taxDate) }, { currency: t.currency, date: previousDay(e.feeDate) }] : [];
    });
    const fx = await new ForeignExchange(this.db.appSetting).historical(points);
    const validated = { ...context.state, accounts: context.state.accounts.map(e => {
      const a = context.data.accounts.find(a => a.id === e.accountId);
      return a && a.ownerId === e.ownerId && a.taxTreatment === e.taxTreatment ? e : { ...e, complete: false, pensionHistoryConfirmed: false };
    }), trades: context.state.trades.map(e => {
      const t = tradeById.get(e.tradeId);
      if (!t || !e.confirmed) return e;
      if (t.fingerprint !== e.tradeFingerprint) return { ...e, confirmed: false };
      if (t.currency === 'PLN') return e;
      const valid = [[e.taxDate, e.rateDate, e.rate], [e.feeDate, e.feeRateDate, e.feeRate]].every(([date, rateDate, rate]) => {
        const actual = [...(fx.historical.get(t.currency) ?? [])].reverse().find(r => r.date < date! && Date.parse(date!) - Date.parse(r.date) <= 10 * 86400000);
        return actual && actual.date === rateDate && decimalUnits(String(actual.rate)) === decimalUnits(rate!);
      });
      return valid ? e : { ...e, confirmed: false };
    }) };
    const accounts = context.data.accounts.filter(a => a.type === 'INVESTMENT');
    const report = calculateCapital(year, personId, accounts, context.trades, validated);
    if (person.taxResidence !== 'PL' || !person.birthDate || ageOn(person.birthDate, `${year}-12-31`) < 18) {
      report.errors.push('PIT-38 w tej wersji wymaga potwierdzonej polskiej rezydencji i pełnoletniego podatnika. Niepełne lub szczególne przypadki wymagają osobnej weryfikacji.');
      report.status = 'INCOMPLETE'; report.taxMinor = null;
    }
    const dividends = await this.dividends(year, personId, context.data.accounts);
    const pit38TotalMinor = report.taxMinor !== null && dividends.totals.taxDueMinor !== null ? String(BigInt(report.taxMinor) + BigInt(dividends.totals.taxDueMinor)) : null;
    return { ...context, report, dividends, pit38TotalMinor, blockers: groupCapitalErrors(report.errors), calculatedAt: new Date().toISOString() };
  }
  /** Dywidendy, podatek u źródła i odsetki z raportów XTB zwykłych rachunków osoby + liczba operacji do ponownego importu. */
  private async dividends(year: number, personId: string, accounts: Array<{ id: string; type: string; ownerId: string | null; taxTreatment: string }>) {
    const ids = accounts.filter(a => a.type === 'INVESTMENT' && a.ownerId === personId && a.taxTreatment === 'STANDARD').map(a => a.id);
    const rows = ids.length ? await this.db.xtbCashOperation.findMany({ where: { accountId: { in: ids }, time: { gte: new Date(`${year - 1}-12-31T00:00:00Z`), lt: new Date(`${year + 1}-01-02T00:00:00Z`) } }, select: { id: true, accountId: true, type: true, rawType: true, ticker: true, time: true, amountMinor: true, currency: true } }) : [];
    // Zapas dnia z obu stron: rok liczymy w czasie polskim (filtr w calculateDividends).
    const relevant = rows.filter(r => warsawDay(r.time).startsWith(String(year)) && ['DIVIDEND', 'WITHHOLDING_TAX', 'FREE_FUNDS_INTEREST', 'FREE_FUNDS_INTEREST_TAX'].includes(String(r.type)));
    const points = relevant.filter(r => r.currency !== 'PLN').map(r => ({ currency: r.currency, date: previousDay(warsawDay(r.time)) }));
    const fx = points.length ? await new ForeignExchange(this.db.appSetting).historical(points) : null;
    const rate: DividendRate = (currency, paidOn) => {
      const found = [...(fx?.historical.get(currency) ?? [])].reverse().find(r => r.date < paidOn && Date.parse(paidOn) - Date.parse(r.date) <= 10 * 86400000);
      return found ? { rate: found.rate, date: found.date } : null;
    };
    const result = calculateDividends({ year, accountIds: new Set(ids), operations: relevant.map(r => ({ id: r.id, accountId: r.accountId, type: String(r.type), ticker: r.ticker, time: r.time, amountMinor: BigInt(r.amountMinor as unknown as bigint), currency: r.currency })), rate });
    // Operacje zapisane wcześniej jako OTHER, które obecne rozpoznawanie typów XTB zaliczyłoby do sprzedaży, dywidendy, podatku lub prowizji.
    const reimportNeeded = rows.filter(r => String(r.type) === 'OTHER' && r.rawType && (xtbCashKind(r.rawType) !== 'OTHER' || isXtbCommission(r.rawType))).length;
    return { ...result, reimportNeeded };
  }
  async portfolioPreview(year: number, personId: string, accountIds: string[], selections: Array<{ id: string; quantity: string; feesMinor: string }> = []) {
    const capital = await this.report(year, personId);
    const eligible = capital.data.accounts.filter(a => a.type === 'INVESTMENT' && a.ownerId === personId && a.taxTreatment === 'STANDARD');
    if (accountIds.some(id => !eligible.some(a => a.id === id))) throw new Error('Wybierz zwykłe rachunki inwestycyjne wskazanej osoby. IKE i IKZE rozliczamy oddzielnie.');
    const selected = new Set(accountIds.length ? accountIds : eligible.map(a => a.id));
    // Rachunek sprzedaży bierzemy z samej sprzedaży: kwoty roku wpisane ręcznie (id `override:<konto>`) nie mają transakcji.
    const tradeAccount = new Map(capital.trades.map(t => [t.id, t.accountId]));
    const sales = capital.report.sales.filter(s => selected.has((s as { accountId?: string }).accountId ?? tradeAccount.get(s.id) ?? ''));
    const totals = { revenueMinor: String(sales.reduce((n, s) => n + BigInt(s.revenueMinor), 0n)), costsMinor: String(sales.reduce((n, s) => n + BigInt(s.costMinor), 0n)), gainMinor: String(sales.reduce((n, s) => n + BigInt(s.gainMinor), 0n)) };
    const options: TaxSaleOption[] = [];
    const currentYear = Number(today().slice(0, 4));
    if (year === currentYear && capital.report.taxMinor !== null) {
      const [sources, positions] = await Promise.all([this.parent.fundingSources(), this.db.position.findMany({ where: { status: 'OPEN', accountId: { in: [...selected] }, account: { deletedAt: null } }, include: { instrument: true } })]);
      const groups = new Map<string, typeof positions>();
      for (const p of positions) { const key = `${p.accountId}:${p.instrumentId}`; groups.set(key, [...(groups.get(key) ?? []), p]); }
      for (const [id, group] of groups) {
        const first = group[0]!;
        const lots = capital.report.openLots.filter(l => l.accountId === first.accountId && l.instrumentId === first.instrumentId);
        const quantity = group.reduce((n, p) => n + decimalUnits(String(p.quantity)), 0n);
        let reason: string | null = quantity <= 0n || lots.reduce((n, l) => n + BigInt(l.quantity), 0n) !== quantity ? 'Ilość pozycji nie zgadza się z potwierdzonymi partiami podatkowymi.' : null;
        let value = 0n;
        for (const p of group) {
          const source = sources.sources.find(s => s.id === `position:${p.id}` && s.kind === 'POSITION');
          const stamp = Date.parse(source?.priceDate ?? '');
          if (!source || source.valueMinor === null || !Number.isFinite(stamp) || stamp > Date.now() || Date.now() - stamp > 14 * 86400000) reason = 'Odśwież wycenę i sprawdź walutę pozycji. Brakuje świeżej, kompletnej ceny.';
          else value += BigInt(source.valueMinor);
        }
        options.push({ id, label: `${first.instrument.name} (${first.instrument.ticker}) · ${eligible.find(a => a.id === first.accountId)?.name ?? ''}`, quantityUnits: String(quantity), valueMinor: reason ? null : String(value), lots: lots.map(l => ({ quantity: l.quantity, cost: l.cost })), reason });
      }
    }
    if (selections.length && year !== currentYear) throw new Error('Sprzedaż bieżących pozycji można symulować tylko dla aktualnego roku.');
    const simulation = selections.length ? simulateTaxSales(options, selections, capital.report.gainMinor, String(capital.state.losses.filter(l => l.personId === personId).reduce((n, l) => n + BigInt(l.requestedMinor), 0n)), capital.report.taxMinor) : null;
    return { year, personId, calculatedAt: capital.calculatedAt, dividends: capital.dividends, pit38TotalMinor: capital.pit38TotalMinor, complete: capital.report.taxMinor !== null, totals, sales, annual: { gainMinor: capital.report.gainMinor, deductionMinor: capital.report.deductionMinor, taxMinor: capital.report.taxMinor }, errors: capital.report.errors, blockers: capital.blockers, warnings: capital.report.warnings, selectedAccountCount: selected.size, allAccountCount: eligible.length, options: options.map(o => ({ ...o, quantity: displayTaxQuantity(o.quantityUnits), lots: undefined })), simulation };
  }
  async automatic(input: AutomaticFundingInput) {
    assertOperationInYear(input.year, input.neededOn);
    const [capital, sources, pit] = await Promise.all([this.report(input.year, input.personId), this.parent.fundingSources(), this.parent.taxReport(input.year)]);
    const person = capital.data.people.find(p => p.id === input.personId)!;
    const candidates: FundingCandidate[] = [], blocked: Array<{ id: string; label: string; reasons: string[] }> = [];
    const positions = await this.db.position.findMany({ where: { status: 'OPEN', account: { deletedAt: null } }, include: { instrument: true } });
    for (const id of input.selectedSourceIds) {
      const source = sources.sources.find(s => s.id === id);
      if (!source) throw new Error('Wybrane źródło nie istnieje. Odśwież listę.');
      const account = capital.data.accounts.find(a => a.id === source.accountId), evidence = capital.state.accounts.find(a => a.accountId === source.accountId);
      const reasons: string[] = [];
      if (account?.ownerId !== input.personId) reasons.push('Źródło nie ma potwierdzonego wybranego właściciela.');
      if (source.kind !== 'CASH' && person.taxResidence !== 'PL') reasons.push('Niepotwierdzona polska rezydencja — możliwe inne zasady opodatkowania.');
      if (source.valueMinor === null || BigInt(source.valueMinor ?? '0') <= 0n) reasons.push('Brak pełnej dodatniej wyceny.');
      if (source.kind !== 'CASH' && (!evidence || evidence.ownerId !== account?.ownerId || evidence.taxTreatment !== account?.taxTreatment)) reasons.push('Właściciel lub rodzaj konta zmienił się od potwierdzenia warunków. Sprawdź je ponownie.');
      let c: FundingCandidate = { id, label: source.label, kind: source.kind, availableOn: today(), grossMinor: source.valueMinor ?? '0', feesMinor: '0', withheldTaxMinor: '0', scaleIncomeMinor: '0', capitalGainMinor: '0', pension: source.kind === 'PENSION' };
      if (source.kind === 'POSITION') {
        if (!evidence?.institutionTermsConfirmed || !evidence.availableOn) reasons.push('Potwierdź prowizję i rzeczywisty termin rozliczenia sprzedaży.');
        const position = positions.find(p => `position:${p.id}` === id);
        const lots = capital.report.openLots.filter(l => l.accountId === source.accountId && l.instrumentId === position?.instrumentId);
        // OKI: sprzedaż bez podatku od zysku i poza PIT-38 — partie podatkowe nie są potrzebne.
        const oki = account?.taxTreatment === 'OKI';
        if (!oki && capital.report.taxMinor === null) reasons.push(...capital.report.errors);
        if (!position || (!oki && lots.reduce((n, l) => n + BigInt(l.quantity), 0n) !== decimalUnits(String(position.quantity)))) reasons.push('Partie podatkowe nie uzgadniają się z ilością otwartej pozycji.');
        if (!source.priceDate || !Number.isFinite(Date.parse(source.priceDate)) || Date.parse(source.priceDate) > Date.parse(sources.capturedAt) || Date.now() - Date.parse(source.priceDate) > 14 * 86400000) reasons.push('Brak świeżej ceny dostępnej w chwili sporządzania scenariusza.');
        c = { ...c, feesMinor: evidence?.feesMinor ?? '0', availableOn: evidence?.availableOn ?? input.neededOn, capitalGainMinor: oki ? '0' : String(BigInt(c.grossMinor) - BigInt(evidence?.feesMinor ?? '0') - lots.reduce((n, l) => n + BigInt(l.cost), 0n)) };
      } else if (source.kind === 'PENSION') {
        if (!account?.openingDate || account.openingDate > today()) reasons.push('Potwierdź rzeczywistą datę otwarcia rachunku emerytalnego.');
        if (!evidence) reasons.push('Brak historii i warunków IKE/IKZE.');
        else {
          const w = pensionWithdrawal({ treatment: account?.taxTreatment ?? '', mode: evidence.pensionMode, valueMinor: c.grossMinor, amountMinor: c.grossMinor, on: today(), birthDate: person.birthDate, evidence });
          reasons.push(...w.errors); c = { ...c, feesMinor: w.feesMinor, withheldTaxMinor: w.withheldTaxMinor ?? '0', scaleIncomeMinor: w.scaleIncomeMinor ?? '0', availableOn: w.availableOn ?? input.neededOn };
        }
      } else if (source.kind === 'BOND') {
        const terms = evidence?.bondTerms.find(b => `bond:${b.bondId}` === id);
        if (!terms) reasons.push('Uzupełnij kwotę wykupu i warunki konkretnej emisji.');
        else { const w = bondWithdrawal(terms, c.grossMinor); reasons.push(...w.errors); c = { ...c, grossMinor: terms.grossMinor, feesMinor: terms.feeMinor, withheldTaxMinor: w.taxMinor ?? '0', availableOn: w.availableOn }; }
      }
      if (c.availableOn < today() || c.availableOn > input.neededOn || c.kind !== 'CASH' && c.availableOn === input.neededOn) reasons.push('Środki muszą być dostępne przed dniem wydatku (z zachowaniem bufora rozliczenia).');
      if (BigInt(c.feesMinor) + BigInt(c.withheldTaxMinor) > BigInt(c.grossMinor)) reasons.push('Koszty przekraczają źródło.');
      if (reasons.length) blocked.push({ id, label: source.label, reasons: [...new Set(reasons)] }); else candidates.push(c);
    }
    const evaluate = (items: FundingCandidate[]) => {
      const errors: string[] = [];
      let tax = 0n;
      const extraGain = items.reduce((n, c) => n + BigInt(c.capitalGainMinor), 0n);
      const scaleIncome = items.reduce((n, c) => n + BigInt(c.scaleIncomeMinor), 0n);
      const baseScale = pit.people.find(p => p.personId === input.personId);
      if (items.some(c => c.kind === 'POSITION') && baseScale?.taxMinor == null) errors.push('Uzupełnij bazowy PIT według skali (lub potwierdź brak dochodów). Bez tego nie sprawdzimy łącznego progu daniny solidarnościowej.');
      if (items.some(c => c.kind !== 'CASH') && max0(BigInt(capital.report.gainMinor) + extraGain) + BigInt(baseScale?.baseMinor ?? '0') + BigInt(baseScale?.ikzeDeductionMinor ?? '0') + scaleIncome > 100000000n) errors.push('Łączne dochody mogą wymagać daniny solidarnościowej. Wariant nie obejmuje jej kalkulacji i wymaga weryfikacji.');
      if (items.some(c => c.kind === 'POSITION')) {
        if (capital.report.taxMinor === null) errors.push('Bazowy PIT-38 jest niepełny.');
        else {
          const gain = BigInt(capital.report.gainMinor) + items.reduce((n, c) => n + BigInt(c.capitalGainMinor), 0n);
          const requested = capital.state.losses.filter(l => l.personId === input.personId).reduce((n, l) => n + BigInt(l.requestedMinor), 0n);
          tax += max0(roundPln(roundPln(max0(gain - requested)) * 19n / 100n) - BigInt(capital.report.taxMinor));
        }
      }
      if (scaleIncome) {
        const delta = scaleIncomeDelta({ year: input.year, personId: input.personId, extraMinor: String(scaleIncome), on: input.neededOn, data: capital.data, pit });
        const value = input.settlement === 'JOINT' ? delta.jointMinor : delta.individualMinor;
        if (value === null) errors.push(input.settlement === 'JOINT' ? (delta.jointError ?? 'Wspólne rozliczenie nie jest dostępne — sprawdź warunki w ścieżce PIT.') : (delta.error ?? 'Nie udało się policzyć PIT według skali.'));
        else tax += max0(BigInt(value));
      }
      return { taxLaterMinor: errors.length ? null : String(tax), errors };
    };
    return { capturedAt: sources.capturedAt, input, blocked, candidates, sourceSnapshot: sources,
      variants: rankFundingVariants({ ...input, candidates, evaluate }),
      baseline: { capital: capital.report, pit }, taxEvidence: capital.state,
      warnings: ['Nie prognozujemy przyszłych cen ani kursów. Hipotetyczna sprzedaż używa bieżącej wyceny w PLN, a jej podatek pozostaje szacunkiem. Ostateczny podatek zależy od ceny i właściwego kursu na dzień operacji.', 'Rezerwa obejmuje przyrost podatku wskutek wariantu, nie wszystkie istniejące zobowiązania gospodarstwa. Ustal rezerwę bezpieczeństwa również na bazową dopłatę PIT.', 'Warianty są tylko propozycjami. Nie wykonują sprzedaży, zwrotu ani wykupu.'] };
  }
  async quotePension(year: number, sourceId: string, mode: 'RETURN' | 'PARTIAL' | 'RETIREMENT' | 'TRANSFER', amountMinor: string, on: string) {
    assertOperationInYear(year, on);
    const [state, data, sources] = await Promise.all([this.load(year), this.parent.overview(year), this.parent.fundingSources()]);
    const source = sources.sources.find(s => s.id === sourceId && s.kind === 'PENSION');
    const account = data.accounts.find(a => a.id === source?.accountId), person = data.people.find(p => p.id === account?.ownerId);
    const evidence = state.accounts.find(a => a.accountId === account?.id);
    if (!source?.valueMinor || !account || !person || !evidence) throw new Error('Uzupełnij właściciela, wycenę i historię rachunku.');
    if (person.taxResidence !== 'PL') throw new Error('Wypłata przy innej lub nieznanej rezydencji wymaga odrębnej weryfikacji podatkowej.');
    if (!account.openingDate || account.openingDate > on) throw new Error('Uzupełnij rzeczywistą datę otwarcia rachunku emerytalnego.');
    if (evidence.ownerId !== account.ownerId || evidence.taxTreatment !== account.taxTreatment) throw new Error('Ponownie potwierdź historię dla aktualnego właściciela i rodzaju rachunku.');
    const w = pensionWithdrawal({ treatment: account.taxTreatment, mode, valueMinor: source.valueMinor, amountMinor, on, birthDate: person.birthDate, evidence });
    const extra = BigInt(w.scaleIncomeMinor ?? '0');
    const delta = extra > 0n ? scaleIncomeDelta({ year, personId: person.id, extraMinor: String(extra), on, data, pit: await this.parent.taxReport(year) }) : null;
    const cash = w.cashMinor === null || w.cashMinor === undefined ? null : BigInt(w.cashMinor);
    return { ...w, scale: delta, afterAllTaxMinor: cash === null ? null : String(cash - (delta?.individualMinor ? BigInt(delta.individualMinor) : 0n)), afterAllTaxJointMinor: cash === null || !delta?.jointMinor ? null : String(cash - BigInt(delta.jointMinor)) };
  }
}

/**
 * Ile wzrośnie PIT według skali po dodaniu przychodu (np. zwrotu IKZE) — liczone z danych ścieżki PIT-36/37 tej osoby.
 * Gdy ścieżka nie jest jeszcze potwierdzona, liczymy z wpisanych zarobków (basedOn = 'ENTERED') i mówimy o tym.
 * Warianty indywidualny i wspólny liczone osobno.
 */
export function scaleIncomeDelta(input: { year: number; personId: string; extraMinor: string; on: string; data: { people: any[]; household: any; incomes: any[] }; pit: { people: any[]; settings: any[]; joint: { taxMinor: string | null; personIds: string[] }; children?: { count: number } } }) {
  const confirmed = input.pit.people.find(p => p.personId === input.personId)?.taxMinor != null;
  const hasRows = input.data.incomes.some(i => i.personId === input.personId);
  const settings = input.pit.settings;
  const own = settings.find(s => s.personId === input.personId) ?? annualDefaults(input.personId, input.year);
  // Do symulacji: zarobki takie jak wpisane, warunki kalkulatora przyjęte jako spełnione.
  const assumed = { ...own, incomeComplete: true, scopeConfirmed: true, noIncome: !hasRows, domesticScaleConfirmed: true, exclusionsConfirmed: true, ikzeConfirmed: true, qualifiedMandateConfirmed: true, deductionsConfirmed: true };
  const baseSettings = [...settings.filter(s => s.personId !== input.personId), assumed];
  const childrenCount = input.pit.children?.count ?? 0;
  const base = calculateHouseholdPIT({ year: input.year, people: input.data.people, household: input.data.household, incomes: input.data.incomes, settings: baseSettings, childrenCount });
  const sim = calculateHouseholdPIT({ year: input.year, people: input.data.people, household: input.data.household, childrenCount, settings: [...settings.filter(s => s.personId !== input.personId), { ...assumed, noIncome: false }],
    incomes: [...input.data.incomes, { id: 'simulated-scale-income', personId: input.personId, sourceType: 'IKZE_RETURN', receivedOn: input.on, revenueMinor: input.extraMinor, costsMinor: '0', socialMinor: '0', advancesMinor: '0', evidence: 'ESTIMATE' }] });
  const before = base.people.find(p => p.personId === input.personId)?.taxMinor, after = sim.people.find(p => p.personId === input.personId)?.taxMinor;
  const jointBefore = base.joint.personIds.includes(input.personId) ? base.joint.refundMinor : null, jointAfter = sim.joint.personIds.includes(input.personId) ? sim.joint.refundMinor : null;
  const error = before == null || after == null ? (base.people.find(p => p.personId === input.personId)?.errors?.[0] ?? 'Uzupełnij dane w ścieżce PIT-37.') : null;
  return {
    basedOn: confirmed ? 'CONFIRMED' as const : 'ENTERED' as const,
    baseTaxMinor: before ?? null,
    individualMinor: before == null || after == null ? null : String(separateRefundMinor(base.people) - separateRefundMinor(sim.people)),
    jointMinor: jointBefore == null || jointAfter == null ? null : String(BigInt(jointBefore) - BigInt(jointAfter)),
    error, jointError: jointBefore == null ? (base.joint.errors?.[0] ?? null) : null
  };
}
