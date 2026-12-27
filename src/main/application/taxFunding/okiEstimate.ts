// Szacunek podatku od wartości aktywów na OKI jednej osoby (ustawa Dz.U. 2026 poz. 1098, art. 23–26).
import type { PrismaClient } from '@main/infrastructure/persistence/generated';
import { OKI_RULES, okiAssetTax, okiAverageValue } from '@shared/accountTaxRules';
import {
  OKI_ASSET_GROUPS_KEY, OKI_EXEMPTION_INDEXED_FROM, OKI_YEAR_PARAMS_KEY, defaultOkiGroup, emptyOkiAmounts, isSavingsAccount, okiAssetGroups, okiCashGroup, okiCashKey,
  okiRateForYear, okiSameDayDeposits, okiYearParamsMap, splitByGroups, type OkiAssetGroups, type OkiGroup, type OkiGroupAmounts, type OkiYearParams
} from '@shared/okiRules';
import type { InstrumentTypeDto, MoneyDto } from '@shared/types/dto';
import { isInstitutionTransfer, plain, warsawDay } from './brokerOperationText';
import { recordOkiDailyAssets, recordOkiDailyValues, type OkiAssetSeries, type OkiSeries } from './okiDailyValues';

const max0 = (n: bigint) => (n > 0n ? n : 0n);
const zl = (minor: bigint) => (Number(minor) / 100).toLocaleString('pl-PL');
const today = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Warsaw' });

type SettingsDb = Pick<PrismaClient, 'appSetting'>;
type OkiDb = SettingsDb & Pick<PrismaClient, 'instrument' | 'xtbCashOperation'>;
type Account = { id: string; name: string; type: string; ownerId: string | null; isActive: boolean; taxTreatment: string; openingDate: string | null; closedOn: string | null };
type Position = { accountId: string; status: string; instrumentId: string; name: string; ticker: string; instrumentType?: InstrumentTypeDto; value: MoneyDto };
export type OkiAssetRow = { key: string; name: string; valueMinor: string; group: OkiGroup; source: 'USER' | 'AUTO'; editable: boolean };
type OkiAccount = { accountId: string; name: string; type: string; valueMinor: string | null; closedOn: string | null };

export async function readOkiSettings(db: SettingsDb): Promise<{ groups: OkiAssetGroups; years: Record<string, OkiYearParams>; corrupted: boolean }> {
  const read = async (key: string): Promise<unknown> => { const row = await db.appSetting.findUnique({ where: { key } }); return row ? JSON.parse(row.value) : {}; };
  try { return { groups: okiAssetGroups.parse(await read(OKI_ASSET_GROUPS_KEY)), years: okiYearParamsMap.parse(await read(OKI_YEAR_PARAMS_KEY)), corrupted: false }; }
  catch { return { groups: {}, years: {}, corrupted: true }; }
}

type Input = {
  prisma: OkiDb; year: number; personId: string; accounts: Account[]; rows: Array<{ accountId: string; name: string; type: string; valueMinor: string | null }>;
  positions: Position[]; xtbAccounts: Array<{ accountId?: string; cashBalance: MoneyDto }>; toPln: (minor: bigint, currency: string) => bigint | null;
};

/** Skład każdego konta w złotych. Null dla konta, którego części nie umiemy przeliczyć. */
function currentAssets(input: Input, accountId: string): OkiSeries | null {
  const out: Record<string, bigint> = {};
  const add = (key: string, amount: MoneyDto): boolean => {
    const value = input.toPln(BigInt(amount.amountMinor), amount.currency);
    if (value === null) return false;
    out[key] = (out[key] ?? 0n) + max0(value);
    return true;
  };
  const known = input.positions.filter(p => p.status === 'OPEN' && p.accountId === accountId).every(p => add(p.instrumentId, p.value));
  const cash = input.xtbAccounts.find(x => x.accountId === accountId)?.cashBalance;
  if (!known || (cash && !add(okiCashKey(cash.currency), cash))) return null;
  return Object.fromEntries(Object.entries(out).map(([k, v]) => [k, String(v)]));
}

/** Skład z danego dnia: ostatni wcześniejszy zapis, a gdy go nie ma, najbliższy późniejszy. */
function assetsOn(series: OkiAssetSeries, day: string): OkiSeries | null {
  const dates = Object.keys(series).sort();
  const found = dates.filter(d => d <= day).at(-1) ?? dates[0];
  return found ? series[found]! : null;
}

export async function okiEstimate(input: Input) {
  const { prisma, year, personId, rows } = input;
  const okiYear = Math.max(year, OKI_RULES.firstYear);
  const mine = input.accounts.filter(a => a.ownerId === personId && a.taxTreatment === 'OKI' && ['INVESTMENT', 'SAVINGS', 'BOND'].includes(a.type));
  // Konta OKI zamknięte w tym roku nie mają wiersza na liście, ale wchodzą do średniej do dnia zamknięcia.
  const closed = mine.filter(a => !a.isActive && !!a.closedOn && a.closedOn >= `${okiYear}-01-01`
    // Konto otwarte po roku podatkowym w nim nie istniało (data z przyszłości to literówka — nie odrzucamy).
    && !(a.openingDate && a.openingDate <= today() && a.openingDate > `${okiYear}-12-31`));
  const all: OkiAccount[] = [...rows.map(r => ({ accountId: r.accountId, name: r.name, type: r.type, valueMinor: r.valueMinor, closedOn: null })), ...closed.map(a => ({ accountId: a.id, name: a.name, type: a.type, valueMinor: null, closedOn: a.closedOn }))];
  if (!all.length) return null;

  const current = new Map(rows.map(r => [r.accountId, currentAssets(input, r.accountId)]));
  const settings = await readOkiSettings(prisma);
  // Zamknięte konto ma valueMinor = null, więc tylko czytamy jego wyceny, niczego nie dopisujemy.
  const daily = await recordOkiDailyValues(prisma, all);
  const composition = await recordOkiDailyAssets(prisma, all.map(r => ({ accountId: r.accountId, assets: current.get(r.accountId) ?? null })));
  const classify = await classifier(input, settings.groups, composition);

  // Datę z przyszłości (literówka, data planowana) pomijamy — inaczej średnia i podatek po cichu spadłyby do zera.
  const opened = new Map(mine.map(a => [a.id, a.openingDate && a.openingDate <= today() ? a.openingDate : null]));
  const sameDay = await sameDayDeposits(input, all.map(r => r.accountId), okiYear);
  const averages = all.map(r => accountAverage(r, { year: okiYear, values: daily.series[r.accountId] ?? {}, composition: composition[r.accountId] ?? {}, classify, openedOn: opened.get(r.accountId) ?? null, sameDayMinor: sameDay.get(r.accountId) ?? 0n }));
  const groups = averages.reduce((sum, a) => { for (const g of Object.keys(sum) as OkiGroup[]) sum[g] += a.groups[g]; return sum; }, emptyOkiAmounts());

  // Bez żadnej wyceny nie wiemy, ile było na zamkniętym koncie — wtedy nie podajemy średniej ani podatku.
  const closedNoData = closed.filter(a => !Object.keys(daily.series[a.id] ?? {}).some(d => d <= `${okiYear}-12-31`)).map(a => a.name);
  const known = rows.every(r => r.valueMinor !== null) && !closedNoData.length;
  const params = settings.years[String(okiYear)] ?? null;
  const rate = okiRateForYear(okiYear, params);
  const exemptionMinor = params?.exemptionMinor ? BigInt(params.exemptionMinor) : OKI_RULES.exemptionMinor;
  const savingsExemptionMinor = params?.savingsExemptionMinor ? BigInt(params.savingsExemptionMinor) : OKI_RULES.savingsExemptionCapMinor;
  const tax = (unknownQualifies: boolean) => okiAssetTax({ year: okiYear, averageInvestMinor: groups.QUALIFIED + (unknownQualifies ? groups.UNKNOWN : 0n), averageSavingsMinor: groups.SAVINGS, averageExcludedMinor: groups.EXCLUDED + (unknownQualifies ? 0n : groups.UNKNOWN), rateBps: rate.rateBps, exemptionMinor, savingsExemptionMinor });
  // Podstawowy szacunek jest ostrożny: aktywa bez ustalonej grupy liczymy jak bez kwoty wolnej.
  const high = known ? tax(false) : null, low = known ? tax(true) : null;
  const valuations = Math.max(0, ...averages.map(a => a.valuationsInYear));
  const undated = all.filter(r => !opened.get(r.accountId)).map(r => r.name);
  const futureDate = mine.filter(a => a.openingDate && a.openingDate > today() && all.some(r => r.accountId === a.id)).map(a => a.name);
  const sameDayTotal = [...sameDay.values()].reduce((n, v) => n + v, 0n);
  const warnings = [
    ...(rate.warning && okiYear >= OKI_RULES.firstYear ? [rate.warning] : []),
    ...(okiYear >= OKI_EXEMPTION_INDEXED_FROM && !params?.exemptionMinor ? [`Od ${OKI_EXEMPTION_INDEXED_FROM} r. kwoty wolne rosną ze wskaźnikiem cen. Liczymy dotychczasowymi (${zl(exemptionMinor)} zł i ${zl(savingsExemptionMinor)} zł), więc podatek może wyjść za wysoki. Wpisz kwoty z Monitora Polskiego.`] : []),
    ...(groups.UNKNOWN > 0n ? ['Części aktywów nie umiemy przypisać. Wskaż poniżej, czy mają kwotę wolną: przy ETF-ach i funduszach decyduje, czy polityka inwestycyjna przewiduje co najmniej 70% polskich akcji, obligacji lub gotówki w złotych.'] : []),
    ...(settings.corrupted ? ['Zapisane ustawienia OKI są uszkodzone. Nie nadpisaliśmy ich; liczymy bez nich.'] : [])
  ];
  return {
    year: okiYear, valueMinor: known ? String(rows.reduce((n, r) => n + BigInt(r.valueMinor!), 0n)) : null,
    averageMinor: known ? String(averages.reduce((n, a) => n + a.averageMinor, 0n)) : null, valuationsInYear: valuations,
    groups: known ? { savingsMinor: String(groups.SAVINGS), qualifiedMinor: String(groups.QUALIFIED), excludedMinor: String(groups.EXCLUDED), unknownMinor: String(groups.UNKNOWN) } : null,
    estimate: high, lowEstimate: high && low && low.taxableMinor !== high.taxableMinor ? low : null,
    exemption: { totalMinor: String(exemptionMinor), savingsMinor: String(savingsExemptionMinor) },
    rate: { source: rate.source, params }, assets: assetRows(input, rows, current, classify, settings.groups), warnings,
    note: [
      'Podstawą jest średnia wartość aktywów w roku z wycen dziennych.',
      valuations > 0 ? `Aplikacja ma ${valuations} ${valuations === 1 ? 'wycenę' : 'wycen'} z roku ${okiYear} (zapisywane raz dziennie przy otwarciu tego ekranu; dzień bez wyceny = ostatnia znana).` : `Wycen z roku ${okiYear} jeszcze nie ma — zapisujemy je przy każdym otwarciu tego ekranu.`,
      'Pozostałe dni liczymy obecną wartością, więc to szacunek.',
      undated.length < all.length ? 'Konto z datą otwarcia liczymy tylko od tego dnia.' : '',
      undated.length ? `Bez daty otwarcia liczymy cały rok: ${undated.join(', ')}. Uzupełnisz ją w „Dane szczegółowe” → „Rachunki i właściciele” (Edytuj).` : '',
      futureDate.length ? `Data otwarcia z przyszłości — sprawdź ją: ${futureDate.join(', ')}.` : '',
      closed.length ? `Konta zamknięte w ${okiYear} r. lub później liczymy do dnia dezaktywacji (dla kont zamkniętych przed tą wersją to data ostatniej zmiany konta): ${closed.map(a => `${a.name} (${a.closedOn})`).join(', ')}.` : '',
      closedNoData.length ? `Brak wycen zamkniętego konta: ${closedNoData.join(', ')}. Nie policzymy średniej ani podatku — weź je z informacji od instytucji.` : '',
      sameDayTotal > 0n ? `Doliczyliśmy ${zl(sameDayTotal)} zł wpłat wypłaconych tego samego dnia (tak każe ustawa).` : '',
      daily.corrupted.length ? 'Zapis wycen części kont jest uszkodzony — nie nadpisaliśmy go; średnia tych kont to obecna wartość.' : ''
    ].filter(Boolean).join(' '),
    sources: OKI_RULES.sources
  };
}

type Classify = (accountType: string, key: string) => OkiGroup;

async function classifier(input: Input, chosen: OkiAssetGroups, composition: Record<string, OkiAssetSeries>): Promise<Classify> {
  const positions = new Map(input.positions.map(p => [p.instrumentId, p]));
  // Sprzedane w ciągu roku instrumenty też wchodzą do średniej, a nie ma ich już w portfelu.
  const ids = [...new Set(Object.values(composition).flatMap(series => Object.values(series)).flatMap(day => Object.keys(day)))].filter(k => !k.startsWith('cash:'));
  const instruments = new Map((ids.length ? await input.prisma.instrument.findMany({ where: { id: { in: ids } }, select: { id: true, isin: true, ticker: true, type: true } }) : []).map(i => [i.id, i]));
  return (accountType, key) => {
    if (key.startsWith('cash:')) return okiCashGroup(key.slice(5), accountType);
    if (chosen[key]) return chosen[key]!;
    const p = positions.get(key), i = instruments.get(key);
    return defaultOkiGroup({ type: p?.instrumentType ?? (i?.type as InstrumentTypeDto | undefined), ticker: p?.ticker ?? i?.ticker ?? '', isin: i?.isin ?? null, accountType });
  };
}

type AverageContext = { year: number; values: OkiSeries; composition: OkiAssetSeries; classify: Classify; openedOn: string | null; sameDayMinor: bigint };

/** Średnia konta i jej podział na grupy (art. 23 ust. 3 i art. 26 ust. 3). */
function accountAverage(account: OkiAccount, ctx: AverageContext): { averageMinor: bigint; groups: OkiGroupAmounts; valuationsInYear: number } {
  const split = (total: bigint, day: string): OkiGroupAmounts => {
    const weights = emptyOkiAmounts();
    for (const [key, value] of Object.entries(assetsOn(ctx.composition, day) ?? {})) weights[ctx.classify(account.type, key)] += BigInt(value);
    if (Object.values(weights).every(v => v === 0n)) weights[isSavingsAccount(account.type) ? 'SAVINGS' : 'UNKNOWN'] = 1n;
    return splitByGroups(total, weights);
  };
  const points = Object.entries(ctx.values).map(([date, value]) => ({ date, valueMinor: BigInt(value) }));
  const average = (list: typeof points, currentMinor: bigint) => okiAverageValue(list, ctx.year, today(), currentMinor, ctx.openedOn, account.closedOn);
  const currentValue = BigInt(account.valueMinor ?? '0'), currentSplit = split(currentValue, today());
  const total = average(points, currentValue);
  const splitPoints = points.map(p => ({ date: p.date, groups: split(p.valueMinor, p.date) }));
  const weights = emptyOkiAmounts();
  for (const g of Object.keys(weights) as OkiGroup[]) weights[g] = average(splitPoints.map(p => ({ date: p.date, valueMinor: p.groups[g] })), currentSplit[g]).averageMinor;
  // Wpłaty z art. 23 ust. 4 dzielą się między grupy w tej samej proporcji co wyceny (art. 26 ust. 3).
  const averageMinor = total.averageMinor + (total.heldDays ? ctx.sameDayMinor / BigInt(total.heldDays) : 0n);
  return { averageMinor, groups: splitByGroups(averageMinor, weights), valuationsInYear: total.valuationsInYear };
}

async function sameDayDeposits(input: Input, accountIds: string[], year: number): Promise<Map<string, bigint>> {
  const ops = await input.prisma.xtbCashOperation.findMany({ where: { accountId: { in: accountIds }, type: { in: ['DEPOSIT', 'WITHDRAWAL'] }, time: { gte: new Date(`${year - 1}-12-31T00:00:00Z`), lt: new Date(`${year + 1}-01-02T00:00:00Z`) } }, select: { accountId: true, type: true, rawType: true, comment: true, amountMinor: true, time: true, currency: true } });
  // Przelew między własnymi subkontami i przeniesienie z innej instytucji nie są wpłatą podatnika.
  const own = ops.filter(o => accountIds.includes(o.accountId) && ['DEPOSIT', 'WITHDRAWAL'].includes(o.type) && warsawDay(o.time).startsWith(`${year}-`) && !isInstitutionTransfer(o) && !`${plain(o.rawType)} ${plain(o.comment)}`.includes('subaccount'));
  return new Map(accountIds.map(id => [id, okiSameDayDeposits(own.filter(o => o.accountId === id).map(o => {
    const raw = BigInt(o.amountMinor), abs = raw < 0n ? -raw : raw;
    const value = input.toPln(abs, o.currency) ?? 0n;
    return { day: warsawDay(o.time), amountMinor: o.type === 'WITHDRAWAL' ? -value : value };
  }))]));
}

function assetRows(input: Input, rows: Input['rows'], current: Map<string, OkiSeries | null>, classify: Classify, chosen: OkiAssetGroups): OkiAssetRow[] {
  const merged = new Map<string, OkiAssetRow>();
  for (const r of rows) for (const [key, value] of Object.entries(current.get(r.accountId) ?? {})) {
    const cash = key.startsWith('cash:'), position = input.positions.find(p => p.instrumentId === key);
    // Ta sama gotówka ma inną grupę na koncie obligacyjnym niż na maklerskim, więc nie łączymy jej między kontami.
    const id = cash ? `${key}:${r.accountId}` : key;
    const previous = merged.get(id);
    merged.set(id, {
      key: id, name: cash ? `Gotówka ${key.slice(5)} · ${r.name}` : `${position?.name ?? key}${position ? ` (${position.ticker})` : ''}`,
      valueMinor: String(BigInt(previous?.valueMinor ?? '0') + BigInt(value)), group: classify(r.type, key), source: !cash && chosen[key] ? 'USER' : 'AUTO', editable: !cash
    });
  }
  return [...merged.values()].filter(a => a.valueMinor !== '0').sort((a, b) => Number(BigInt(b.valueMinor) - BigInt(a.valueMinor)));
}
