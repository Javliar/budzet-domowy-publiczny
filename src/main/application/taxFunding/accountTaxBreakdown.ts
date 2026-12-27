// Podatek według kont i optymalizacja na koniec roku (szacunek). Łączy: ewidencję PIT-38 (zrealizowane sprzedaże,
// dywidendy), bieżące pozycje portfela (wynik niezrealizowany), wpłaty na IKE/IKZE z raportów brokera i kalkulator PIT.
import type { PrismaClient } from '@main/infrastructure/persistence/generated';
import { accountTaxRules, ACCOUNT_TAX_RULES_2026, ikeEarlyReturn, ikzeExit, remainingLimit, type ExitResult, type Treatment } from '@shared/accountTaxRules';
import { isYearClosed } from '@shared/taxDeadlines';
import { annualDefaults } from '@shared/taxPlanning';
import { calculateHouseholdPIT, separateRefundMinor } from './pitEngine';
import { PIT_2026, pitRules } from './taxRules';
import { isPensionReturnText } from '@shared/pensionReturn';
import { ledgerPensionDeposits, polishYearRange, type LedgerDepositDb } from './pensionLedgerDeposits';
import { ageOn } from './withdrawalEngine';
import { okiEstimate } from './okiEstimate';
import { isInstitutionTransfer, plain, TRANSFER_WORDS, warsawDay } from './brokerOperationText';
import type { TaxFundingService } from './TaxFundingService';
import type { FinanceService } from '../finance/FinanceService';
import { convertBetweenRates } from '@shared/moneyConversion';
import { PENSION_STATEMENTS_KEY, pensionStatements, type PensionStatement } from '@shared/taxAdvanced';

const R = ACCOUNT_TAX_RULES_2026;
const max0 = (n: bigint) => (n > 0n ? n : 0n);
const min = (a: bigint, b: bigint) => (a < b ? a : b);
/** Kwota limitu z groszami, jeśli je ma (IKZE 2027: 12 039,60 zł). */
const zl = (minor: bigint) => `${(Number(minor) / 100).toLocaleString('pl-PL', { minimumFractionDigits: minor % 100n === 0n ? 0 : 2 })} zł`;
const roundPln = (minor: bigint) => (max0(minor) + 50n) / 100n * 100n;
const today = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Warsaw' });

export type AccountTaxRow = {
  accountId: string; name: string; treatment: Treatment; type: string;
  valueMinor: string | null; unrealizedGainMinor: string | null; realizedGainMinor: string; dividendTaxMinor: string;
  contributionsMinor: string | null; contributionsThisYearMinor: string; contributionsSource: 'BROKER_REPORT' | 'STATEMENT' | 'CONFIRMED' | 'NONE';
  /** Powody, dla których suma wpłat może być błędna (przeniesienie, wcześniejsza wypłata, brak kursu). Puste, gdy suma pochodzi z zestawienia lub ewidencji. */
  contributionsWarnings: string[];
  insideTaxNote: string; exit: ExitResult & { label: string; /** Wariant przy wspólnym rozliczeniu małżonków (tylko IKZE przed 65 r.ż.). */ jointTaxMinor?: string | null };
  losingPositions: Array<{ label: string; lossMinor: string }>;
};

export async function accountTaxBreakdown(deps: { prisma: PrismaClient; parent: TaxFundingService; finance: FinanceService }, year: number, personId: string) {
  const { prisma, parent, finance } = deps;
  const [capital, overview, portfolio, report] = await Promise.all([parent.advanced.report(year, personId), parent.overview(year), finance.portfolioSummary(), parent.taxReport(year)]);
  const person = overview.people.find(p => p.id === personId);
  if (!person) throw new Error('Najpierw wybierz osobę gospodarstwa.');
  const age = person.birthDate ? ageOn(person.birthDate, today()) : null;
  const accounts = overview.accounts.filter(a => a.ownerId === personId && a.isActive && ['INVESTMENT', 'SAVINGS', 'BOND'].includes(a.type) && (a.type === 'INVESTMENT' || a.taxTreatment !== 'STANDARD'));
  // Zamknięte IKE/IKZE nie mają wiersza na liście, ale ich wpłaty z tego roku nadal zajmują limit.
  const closedPension = overview.accounts.filter(a => a.ownerId === personId && !a.isActive && ['INVESTMENT', 'SAVINGS', 'BOND'].includes(a.type) && ['IKE', 'IKZE'].includes(a.taxTreatment));
  const limitAccounts = [...accounts, ...closedPension];
  const ratePln = (currency: string) => currency === 'PLN' ? 1 : portfolio.fxRatesPln?.find(r => r.currency === currency)?.rate ?? null;
  const toPln = (minor: bigint, currency: string): bigint | null => { const r = ratePln(currency); return r === null ? null : convertBetweenRates(minor, r, 1); };
  const tradeAccount = new Map(capital.trades.map(t => [t.id, t.accountId]));
  const statements = await readPensionStatements(prisma);
  const allOps = limitAccounts.length ? await prisma.xtbCashOperation.findMany({ where: { accountId: { in: limitAccounts.map(a => a.id) }, type: { in: ['DEPOSIT', 'IKE_DEPOSIT', 'IKZE_DEPOSIT', 'WITHDRAWAL', 'OTHER'] as never } }, select: { accountId: true, type: true, rawType: true, comment: true, amountMinor: true, time: true, currency: true } }) : [];
  // Starsze importy zapisały zwrot z IKE/IKZE (np. „IKE return partial”) jako OTHER — traktujemy go jako wypłatę.
  const knownOps = allOps.map(o => String(o.type) === 'OTHER' && isPensionReturnText(`${o.rawType ?? ''} ${o.comment ?? ''}`) ? { ...o, type: 'WITHDRAWAL' as typeof o.type } : o);
  const ops = knownOps.filter(o => String(o.type) !== 'OTHER');
  // IKE/IKZE bez raportu brokera (np. obligacje skarbowe): wpłaty roku z przelewów lub zakupów obligacji.
  const brokerAccountIds = new Set(allOps.map(o => o.accountId));
  const yearRange = polishYearRange(year);
  const ledgerYear = await ledgerPensionDeposits(prisma as unknown as LedgerDepositDb, limitAccounts.filter(a => ['IKE', 'IKZE'].includes(a.taxTreatment) && !brokerAccountIds.has(a.id)).map(a => a.id), yearRange.from, yearRange.to, new Set(limitAccounts.filter(a => ['IKE', 'IKZE'].includes(a.taxTreatment)).map(a => a.id)));
  const settings = report.settings.find(s => s.personId === personId) ?? annualDefaults(personId, year);
  const evidence = capital.state.accounts;

  // Kalkulator skali: ile dodatkowego podatku da zwrot IKZE oraz ile odda dopłata do limitu IKZE.
  // Dwa niezależne warianty: indywidualny (próg 120 000 zł dla tej osoby) i wspólny z małżonkiem (próg liczony od
  // połowy łącznego dochodu pary — podatek = 2 × podatek od połowy). Warianty nie są mieszane.
  const pitCalc = (extraIncome: bigint, ikzeMinor: bigint) => {
    const incomes = extraIncome > 0n ? [...overview.incomes, { id: 'sym-ikze', personId, taxYear: year, sourceType: 'IKZE_RETURN', receivedOn: `${year}-12-31`, revenueMinor: String(extraIncome), costsMinor: '0', socialMinor: '0', advancesMinor: '0', evidence: 'ESTIMATE', note: null }] : overview.incomes;
    const s = report.settings.map(x => x.personId === personId ? { ...x, ikzeMinor: String(ikzeMinor), ikzeConfirmed: true, domesticScaleConfirmed: true, exclusionsConfirmed: true } : x);
    if (!s.some(x => x.personId === personId)) s.push({ ...settings, ikzeMinor: String(ikzeMinor), ikzeConfirmed: true, domesticScaleConfirmed: true, exclusionsConfirmed: true });
    const household = calculateHouseholdPIT({ year, people: overview.people, incomes, household: overview.household, settings: s, childrenCount: (report as { children?: { count: number } }).children?.count ?? 0 });
    const result = household.people.find(p => p.personId === personId);
    const inPair = household.joint.personIds.includes(personId);
    const pairBase = inPair ? household.people.filter(p => household.joint.personIds.includes(p.personId)).reduce((n, p) => n + BigInt(p.unroundedBaseMinor), 0n) : null;
    return { exemptMinor: result ? BigInt(result.exemptionMinor) : 0n, baseMinor: result ? BigInt(result.unroundedBaseMinor) : null, pairBaseMinor: pairBase, individual: result?.taxMinor == null ? null : BigInt(result.taxMinor), joint: inPair && household.joint.taxMinor != null ? BigInt(household.joint.taxMinor) : null,
      // Ujemny zwrot, czyli ile gospodarstwo dopłaca: tylko tak widać ulgę na dzieci zwracaną ponad podatek i utratę ulgi po przekroczeniu limitu.
      individualDue: result?.taxMinor == null ? null : -separateRefundMinor(household.people), jointDue: inPair && household.joint.refundMinor != null ? -BigInt(household.joint.refundMinor) : null, inPair, requested: household.joint.requested, errors: household.joint.errors, partnerId: household.joint.personIds.find(id => id !== personId) ?? null };
  };
  const pitFor = (extraIncome: bigint, ikzeMinor: bigint): bigint | null => pitCalc(extraIncome, ikzeMinor).individualDue;
  const jointFor = (extraIncome: bigint, ikzeMinor: bigint): bigint | null => pitCalc(extraIncome, ikzeMinor).jointDue;
  const baseline = pitCalc(0n, BigInt(settings.ikzeMinor));
  const baselinePit = baseline.individual;
  const baselineJoint = baseline.joint;

  const toPlnOp = (o: { amountMinor: unknown; currency: string }) => { const amt = BigInt(o.amountMinor as bigint); return toPln(amt < 0n ? -amt : amt, o.currency); };
  const depositsThisYear = (accountId: string): bigint => {
    const list = ops.filter(o => o.accountId === accountId);
    return !list.length && ledgerYear.has(accountId) ? ledgerYear.get(accountId)!.amountMinor : list.filter(o => warsawDay(o.time).startsWith(`${year}-`) && String(o.type) !== 'WITHDRAWAL' && !isInstitutionTransfer(o)).reduce((n, o) => { const raw = BigInt(o.amountMinor as unknown as bigint); return n + (toPlnOp(o) ?? (raw < 0n ? -raw : raw)); }, 0n);
  };

  const rows: AccountTaxRow[] = accounts.map(a => {
    const treatment = (['STANDARD', 'IKE', 'IKZE', 'PPK', 'OKI'].includes(a.taxTreatment) ? a.taxTreatment : 'UNKNOWN') as Treatment;
    const positions = portfolio.positions.filter(p => p.status === 'OPEN' && p.accountId === a.id);
    const cash = portfolio.xtbAccounts.find(x => x.accountId === a.id)?.cashBalance;
    let value: bigint | null = 0n, unrealized: bigint | null = 0n;
    const losing: AccountTaxRow['losingPositions'] = [];
    for (const p of positions) {
      const v = toPln(BigInt(p.value.amountMinor), p.value.currency), g = toPln(BigInt(p.pnl.amountMinor), p.pnl.currency);
      value = value === null || v === null ? null : value + v;
      unrealized = unrealized === null || g === null ? null : unrealized + g;
      if (g !== null && g < 0n) losing.push({ label: `${p.name} (${p.ticker})`, lossMinor: String(-g) });
    }
    if (cash && value !== null) { const c = toPln(BigInt(cash.amountMinor), cash.currency); value = c === null ? null : value + max0(c); }
    if (!positions.length && !cash) value = null; // np. PPK/IKE w TFI prowadzone jako konto oszczędnościowe — wartość podaje użytkownik
    const realized = capital.report.sales.filter(s => tradeAccount.get(s.id) === a.id || s.id === `override:${a.id}`).reduce((n, s) => n + BigInt(s.gainMinor), 0n);
    const override = (capital.state.accountYearOverrides ?? []).find((o: { accountId: string; year: number }) => o.accountId === a.id && o.year === year) ?? null;
    const dividendTax = capital.dividends.lines.filter(l => l.accountId === a.id).reduce((n, l) => n + BigInt(l.taxDueMinor), 0n);
    const accountOps = ops.filter(o => o.accountId === a.id);
    // Kwoty w innej walucie niż PLN przeliczane po bieżącym kursie (przybliżenie); bez kursu sumy nie podajemy.
    const opPln = toPlnOp;
    const netFlow = (list: typeof accountOps) => list.reduce<bigint | null>((n, o) => { const amt = opPln(o); return n === null || amt === null ? null : String(o.type) === 'WITHDRAWAL' ? n - amt : n + amt; }, 0n);
    const depositsYear = depositsThisYear(a.id);
    const statement: PensionStatement | null = statements[a.id] ?? null;
    // Suma z zestawienia instytucji jest na dzień asOf — późniejsze wpłaty i wypłaty z raportów brokera doliczamy.
    const flowOps = statement ? accountOps.filter(o => warsawDay(o.time) > statement.asOf) : accountOps;
    const flow = netFlow(flowOps);
    const ev = evidence.find(e => e.accountId === a.id);
    const confirmed = ev?.pensionHistoryConfirmed ? BigInt(ev.pensionBasisMinor) : null;
    let contributions: bigint | null, contributionsSource: AccountTaxRow['contributionsSource'];
    if (statement) { contributions = flow === null ? null : max0(BigInt(statement.contributionsMinor) + flow); contributionsSource = 'STATEMENT'; }
    else if (confirmed !== null) { contributions = confirmed; contributionsSource = 'CONFIRMED'; }
    else if (accountOps.length && flow !== null) { contributions = max0(flow); contributionsSource = 'BROKER_REPORT'; }
    else { contributions = null; contributionsSource = 'NONE'; }
    const missingFx = contributionsSource === 'CONFIRMED' ? [] : [...new Set(flowOps.filter(o => opPln(o) === null).map(o => o.currency))];
    const contributionsWarnings = !['IKE', 'IKZE', 'PPK'].includes(treatment) ? [] : [
      ...(contributionsSource === 'BROKER_REPORT' || contributionsSource === 'NONE' ? pensionContributionWarnings(knownOps.filter(o => o.accountId === a.id)) : []),
      ...(missingFx.length ? [`Brak kursu ${missingFx.join(', ')} — nie przeliczymy wpłat na złote. Wpisz sumę wpłat z zestawienia instytucji (krok 4).`] : [])
    ];
    let exit: AccountTaxRow['exit'];
    let insideTaxNote: string;
    if (treatment === 'STANDARD') {
      insideTaxNote = 'Sprzedaż z zyskiem: 19% w PIT-38; strata obniża zysk z innych sprzedaży w tym roku.';
      const tax = unrealized === null ? null : roundPln(max0(unrealized) * R.capitalRateBps / 10000n);
      exit = { label: 'Sprzedaż wszystkich pozycji teraz', taxMinor: tax === null ? null : String(tax), otherDeductionsMinor: '0', netMinor: tax === null || value === null ? null : String(value - tax), rule: '19% od zysku ze sprzedaży w PIT-38 (strata pomniejsza zysk z innych sprzedaży tego roku).', notes: ['Wynik niezrealizowany wg średniej ceny zakupu z portfela; w PIT-38 koszt liczony jest metodą FIFO po kursach NBP.'] };
    } else if (treatment === 'IKE') {
      insideTaxNote = 'Sprzedaże i dywidendy wewnątrz IKE — bez podatku w PIT-38.';
      exit = { label: 'Przelew z IKE na zwykłe konto (zwrot)', ...ikeEarlyReturn({ valueMinor: value ?? 0n, contributionsMinor: contributions, age }) };
      if (contributionsWarnings.length) exit = { ...exit, notes: [...contributionsWarnings, ...exit.notes] };
      if (value === null) exit = { ...exit, taxMinor: null, netMinor: null, notes: ['Podaj wartość rachunku IKE w symulacji.'] };
    } else if (treatment === 'IKZE') {
      insideTaxNote = 'Sprzedaże i dywidendy wewnątrz IKZE — bez podatku; wpłaty obniżają PIT według skali.';
      const delta = value === null || baseline.individualDue === null ? null : (() => { const w = pitFor(value!, BigInt(settings.ikzeMinor)); return w === null ? null : w - baseline.individualDue!; })();
      const jointDelta = value === null || baseline.jointDue === null ? null : (() => { const w = jointFor(value!, BigInt(settings.ikzeMinor)); return w === null ? null : w - baseline.jointDue!; })();
      exit = { label: 'Zwrot IKZE na zwykłe konto', ...ikzeExit({ valueMinor: value ?? 0n, age, scaleTaxDeltaMinor: delta }), jointTaxMinor: age !== null && age >= 65 ? null : jointDelta === null ? null : String(jointDelta) };
      if (value === null) exit = { ...exit, taxMinor: null, netMinor: null, notes: ['Podaj wartość rachunku IKZE w symulacji.'] };
    } else if (treatment === 'PPK') {
      insideTaxNote = 'Zyski wewnątrz PPK bez podatku; wpłata pracodawcy jest opodatkowanym przychodem z pracy (już w PIT-11).';
      exit = { label: 'Wcześniejszy zwrot z PPK', taxMinor: null, otherDeductionsMinor: '0', netMinor: null, rule: 'Przed 60. rokiem życia: 30% wpłat pracodawcy do ZUS, dopłaty państwa wracają, 19% od zysku.', notes: ['Policz w symulacji PPK — potrzebne są wpłaty własne, pracodawcy i państwa z zestawienia instytucji.'] };
    } else if (treatment === 'OKI') {
      insideTaxNote = 'Sprzedaże i dywidendy wewnątrz OKI — bez 19% podatku i poza PIT-38. Zamiast tego raz w roku podatek od średniej wartości aktywów (wszystkie OKI razem). Kwota wolna 100 000 zł obejmuje głównie polskie akcje i obligacje oraz gotówkę w złotych.';
      exit = { label: 'Wypłata z OKI na zwykłe konto', taxMinor: value === null ? null : '0', otherDeductionsMinor: '0', netMinor: value === null ? null : String(value), rule: 'Wypłata w dowolnym momencie, bez podatku od zysku. Podatek od wartości aktywów rozliczasz osobnym zeznaniem od 15 marca do 31 maja następnego roku.', notes: ['Dywidendy zagraniczne: ustawa o OKI nie przewiduje odliczenia podatku pobranego za granicą, więc traktuj go jako koszt.'] };
      if (value === null) exit = { ...exit, notes: ['Podaj wartość rachunku OKI (pozycje albo saldo konta).', ...exit.notes] };
    } else {
      insideTaxNote = 'Ustal rodzaj podatkowy rachunku (Ustawienia → Konta).';
      exit = { label: '—', taxMinor: null, otherDeductionsMinor: '0', netMinor: null, rule: 'Bez rodzaju podatkowego nie liczymy podatku.', notes: [] };
    }
    return { accountId: a.id, name: a.name, treatment, type: a.type, valueMinor: value === null ? null : String(value), unrealizedGainMinor: treatment === 'STANDARD' && unrealized !== null ? String(unrealized) : null, realizedGainMinor: String(treatment === 'STANDARD' ? realized : 0n), dividendTaxMinor: String(treatment === 'STANDARD' ? dividendTax : 0n), contributionsMinor: contributions === null ? null : String(contributions), contributionsThisYearMinor: String(depositsYear), contributionsSource, contributionsWarnings, insideTaxNote, exit, losingPositions: treatment === 'STANDARD' ? losing : [], yearOverride: override };
  });

  // Optymalizacja na koniec roku.
  const realizedGain = BigInt(capital.report.gainMinor);
  const harvestable = rows.filter(r => r.treatment === 'STANDARD').flatMap(r => r.losingPositions.map(p => ({ ...p, account: r.name }))).sort((a, b) => Number(BigInt(b.lossMinor) - BigInt(a.lossMinor)));
  const lossTotal = harvestable.reduce((n, p) => n + BigInt(p.lossMinor), 0n);
  const offset = min(lossTotal, max0(realizedGain - BigInt(capital.report.deductionMinor)));
  const paidFromAccounts = (treatment: 'IKE' | 'IKZE') => rows.filter(r => r.treatment === treatment).reduce((n, r) => n + BigInt(r.contributionsThisYearMinor), 0n)
    + closedPension.filter(a => a.taxTreatment === treatment).reduce((n, a) => n + depositsThisYear(a.id), 0n);
  const closedPaid = (treatment: 'IKE' | 'IKZE') => closedPension.filter(a => a.taxTreatment === treatment && depositsThisYear(a.id) > 0n).map(a => a.name);
  const ikzeFromAccount = paidFromAccounts('IKZE');
  // Wyższa z kwot: wpisana w PIT albo suma ze wszystkich rachunków IKZE.
  const ikzePaid = [BigInt(settings.ikzeMinor), ikzeFromAccount].reduce((m, v) => (v > m ? v : m), 0n);
  // Bez limitów roku nie proponujemy dopłat: limit z innego roku byłby zgadywaniem.
  const yearRules = accountTaxRules(year);
  const ikzeLeft = yearRules ? remainingLimit(yearRules.ikzeLimitMinor, ikzePaid) : 0n;
  // Oszczędność liczona względem już wpłaconej kwoty (nie odliczenia wpisanego w ustawieniach) — tylko efekt dopłaty.
  const ikzeSaving = ikzeLeft > 0n ? (() => { const before = pitFor(0n, ikzePaid), after = pitFor(0n, ikzePaid + ikzeLeft); return before === null || after === null ? null : max0(before - after); })() : null;
  const ikzeSavingJoint = ikzeLeft > 0n && baselineJoint !== null ? (() => { const before = jointFor(0n, ikzePaid), after = jointFor(0n, ikzePaid + ikzeLeft); return before === null || after === null ? null : max0(before - after); })() : null;
  const ikePaid = paidFromAccounts('IKE');
  const ikeLeft = yearRules ? remainingLimit(yearRules.ikeLimitMinor, ikePaid) : 0n;
  const okiRows = rows.filter(r => r.treatment === 'OKI');
  const oki = await okiEstimate({ prisma, year, personId, accounts: overview.accounts, rows: okiRows, positions: portfolio.positions, xtbAccounts: portfolio.xtbAccounts, toPln });
  const standardValue = rows.filter(r => r.treatment === 'STANDARD' && r.valueMinor !== null).reduce((n, r) => n + BigInt(r.valueMinor!), 0n);
  // Po 31 grudnia wpłata ani sprzedaż nie zmieni już podatku za ten rok.
  const actions = isYearClosed(year, today()) ? [] : [
    ...(offset > 0n ? [{ id: 'harvest', title: 'Sprzedaż pozycji ze stratą na zwykłym rachunku', savingMinor: String(roundPln(offset * R.capitalRateBps / 10000n)), detail: `Zrealizowany w tym roku zysk w PIT-38: ${realizedGain / 100n} zł. Pozycje ze stratą (razem ${lossTotal / 100n} zł) mogą go obniżyć o ${offset / 100n} zł.`, items: harvestable.slice(0, 10).map(p => `${p.label} · ${p.account}: strata ${BigInt(p.lossMinor) / 100n} zł`), caution: 'Polskie prawo nie ma reguły „wash sale”, ale sprzedaż i natychmiastowe odkupienie wyłącznie dla korzyści podatkowej może zostać zakwestionowane jako obejście prawa (art. 119a Ordynacji podatkowej). Uwzględnij prowizje i spread. Sprzedaż musi zostać rozliczona w tym roku — przy rozliczeniu T+2 zleć ją co najmniej 2 dni robocze przed końcem roku (sprawdź u brokera).' }] : []),
    ...(yearRules && ikzeLeft > 0n ? [{ id: 'ikze', title: `Dopłata do limitu IKZE (${ikzeLeft / 100n} zł)`, savingMinor: ikzeSaving === null ? null : String(ikzeSaving), jointSavingMinor: ikzeSavingJoint === null ? null : String(ikzeSavingJoint), detail: `Limit ${year}: ${zl(yearRules.ikzeLimitMinor)}, wpłacono ${ikzePaid / 100n} zł. Wpłata do 31 grudnia obniży PIT według skali.`, items: [], caution: 'Odliczenie wymaga potwierdzenia wpłat od instytucji; nie przysługuje przy działalności z innym limitem. Środki są zamrożone do 65. roku życia — wcześniejszy zwrot dolicza całość do dochodu.' }] : []),
    ...(yearRules && ikeLeft > 0n ? [{ id: 'ike', title: `Wykorzystanie limitu IKE (${ikeLeft / 100n} zł)`, savingMinor: null, detail: `Limit ${year}: ${zl(yearRules.ikeLimitMinor)}, wpłacono ${ikePaid / 100n} zł (wg raportów brokera). Nie obniża podatku w tym roku, ale przyszłe zyski i dywidendy w IKE są wolne od 19%.`, items: [], caution: 'Niewykorzystany limit przepada z końcem roku. Wcześniejsza wypłata z IKE oznacza 19% od zysku.' }] : []),
    ...(!okiRows.length && standardValue > 0n && year >= 2026 ? [{ id: 'oki', title: 'OKI od 2027 — konto bez podatku od zysków', savingMinor: null, detail: `Na zwykłych rachunkach masz ${standardValue / 100n} zł. Od 2027 r. na OKI zyski i dywidendy nie podlegają 19% podatkowi, a kwota wolna od podatku od wartości to 100 000 zł. Obejmuje polskie akcje, obligacje i gotówkę w złotych oraz fundusze, które co najmniej w 70% inwestują w takie aktywa. Od akcji zagranicznych podatek (0,85% w 2027 r.) płacisz od pierwszej złotówki.`, items: [], caution: 'Aktywów nie przeniesiesz na OKI bez sprzedaży — sprzedaż na zwykłym rachunku to 19% od zysku w PIT-38. Na OKI nie kupisz instrumentów pochodnych ani kryptowalut.' }] : [])
  ];
  return {
    year, personId, age, calculatedAt: new Date().toISOString(), rows, actions,
    pit38: { blockers: capital.blockers ?? [], revenueMinor: capital.report.revenueMinor ?? null, costsMinor: capital.report.costsMinor ?? null, deductionMinor: capital.report.deductionMinor ?? null, baseMinor: capital.report.baseMinor ?? null, saleTaxMinor: capital.report.taxMinor, dividendTaxMinor: capital.dividends.totals.taxDueMinor, totalMinor: capital.pit38TotalMinor, realizedGainMinor: capital.report.gainMinor },
    pitScale: {
      taxMinor: baselinePit === null ? null : String(baselinePit),
      /** Podstawa opodatkowania tej osoby (po kosztach, składkach i odliczeniu IKZE) — do paska progów. */
      baseMinor: baseline.baseMinor === null || baselinePit === null ? null : String(baseline.baseMinor),
      /** Ulga dla młodych: przychód zwolniony (poza skalą) i dzień 26. urodzin. */
      youth: { exemptMinor: String(baseline.exemptMinor), limitMinor: (pitRules(year) ?? PIT_2026).youthLimitMinor, birthday26: person.birthDate ? birthday26Of(person.birthDate) : null },
      joint: { available: baselineJoint !== null, requested: baseline.requested, taxMinor: baselineJoint === null ? null : String(baselineJoint), partnerName: overview.people.find(p => p.id === baseline.partnerId)?.name ?? null, pairBaseMinor: baselineJoint === null || baseline.pairBaseMinor === null ? null : String(baseline.pairBaseMinor), errors: baseline.inPair ? baseline.errors : [] }
    },
    limits: { ikeMinor: yearRules ? String(yearRules.ikeLimitMinor) : null, ikzeMinor: yearRules ? String(yearRules.ikzeLimitMinor) : null, ikePaidMinor: String(ikePaid), ikzePaidMinor: String(ikzePaid), ikzeFromAccountMinor: String(ikzeFromAccount), ikzeDeclaredMinor: String(settings.ikzeMinor), ikeClosedNames: closedPaid('IKE'), ikzeClosedNames: closedPaid('IKZE') },
    oki,
    sources: (yearRules ?? R).sources,
    disclaimer: 'Symulacja podatkowa na podstawie danych w aplikacji, nie porada podatkowa ani rekomendacja transakcji.'
  };
}

function birthday26Of(birthDate: string): string {
  const [y, m, d] = birthDate.slice(0, 10).split('-').map(Number);
  const last = new Date(Date.UTC(y! + 26, m!, 0)).getUTCDate();
  return `${y! + 26}-${String(m).padStart(2, '0')}-${String(Math.min(d!, last)).padStart(2, '0')}`;
}

export { isInstitutionTransfer };

/**
 * Suma wpłat liczona z operacji brokera (wpłaty − wypłaty) jest błędna, gdy:
 * - na rachunek przeniesiono środki z innej instytucji — kwota przeniesienia to wartość, a nie suma wpłat;
 *   historię wpłat zna nowa instytucja z dokumentów poprzedniej;
 * - była już wypłata — instytucja zmniejsza wpłaty tylko o część wypłaty przypadającą na wpłaty, a nie o całą kwotę.
 */
export function pensionContributionWarnings(ops: Array<{ type: unknown; rawType?: unknown; comment?: unknown; amountMinor: unknown }>): string[] {
  const out: string[] = [];
  const transfer = ops.some(o => {
    const text = `${plain(o.rawType)} ${plain(o.comment)}`;
    if (text.includes('subaccount')) return false;
    // Tylko jednoznaczne opisy przeniesienia. Samo „transfer” bywa w opisie zwykłej wpłaty przelewem, a typ OTHER to też
    // np. zwrot prowizji — takie wpływy nie są przeniesieniem.
    return BigInt(o.amountMinor as bigint) > 0n && TRANSFER_WORDS.some(w => text.includes(w));
  });
  if (transfer) out.push('Na rachunek przeniesiono środki z innej instytucji (albo jest wpływ, którego nie rozpoznaliśmy). Kwota przeniesienia to wartość rachunku, a nie suma Twoich wpłat — dlatego zysk i podatek mogą wyjść za wysokie. Wpisz sumę wpłat z zestawienia instytucji (krok 4).');
  if (ops.some(o => String(o.type) === 'WITHDRAWAL')) out.push('Z rachunku była już wypłata. Aplikacja odejmuje od wpłat całą wypłaconą kwotę, a instytucja tylko część przypadającą na wpłaty. Wpisz sumę wpłat z zestawienia instytucji (krok 4).');
  return out;
}

/** Sumy wpłat IKE/IKZE/PPK przepisane z zestawień instytucji (klucz wspólny dla lat). */
export async function readPensionStatements(db: PrismaClient): Promise<Record<string, PensionStatement>> {
  const row = await db.appSetting.findUnique({ where: { key: PENSION_STATEMENTS_KEY } });
  if (!row) return {};
  try { return pensionStatements.parse(JSON.parse(row.value)); }
  catch { throw new Error('Zapisane sumy wpłat IKE/IKZE są niezgodne z tą wersją. Dane nie zostały nadpisane. Zachowaj kopię i skontaktuj się z pomocą.'); }
}
