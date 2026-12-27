/**
 * Podatek według rodzaju rachunku (szacunek, nie porada podatkowa). Źródła i stan prawny na 2026 i 2027 r.:
 * - zwykły rachunek: zysk ze sprzedaży 19% w PIT-38 (art. 30b ustawy o PIT);
 * - IKE: zyski wewnątrz bez podatku; zwrot (także częściowy) przed spełnieniem warunków — 19% od dochodu,
 *   tj. kwoty zwrotu ponad przypadające na nią wpłaty, pobiera instytucja; wypłata po 60. r.ż. (55 z uprawnieniami
 *   emerytalnymi) i wpłatach w 5 latach (lub >50% wpłat ≥5 lat przed wnioskiem) — bez podatku;
 * - IKZE: wpłaty odliczane od dochodu (limit 2026: 11 304 zł); zwrot przed 65. r.ż. — cała kwota doliczana do dochodu
 *   według skali (PIT-36/37), tylko w całości; wypłata po 65. r.ż. (wpłaty w 5 latach) — 10% ryczałtu;
 * - PPK: zwrot przed 60. r.ż. — 30% wartości z wpłat pracodawcy do ZUS, dopłaty państwa wracają, 19% od zysku;
 *   wypłata po 60. r.ż.: 25% jednorazowo i 75% w co najmniej 120 ratach — bez podatku.
 * Limity wpłat 2026 (obwieszczenie MRPiPS z 17.11.2025): IKE 28 260 zł, IKZE 11 304 zł.
 */
import { hasTaxRules, type TaxRuleYear } from './taxYears';
import { shiftToWorkday } from './workdays';
export const ACCOUNT_TAX_RULES_2026 = {
  year: 2026, capitalRateBps: 1900n, ikzeRetirementRateBps: 1000n, ppkEmployerToZusBps: 3000n,
  ikeLimitMinor: 2826000n, ikzeLimitMinor: 1130400n,
  sources: [
    { title: 'MRPiPS — limit wpłat IKE 2026', url: 'https://www.gov.pl/web/rodzina/ike-limit-wplat' },
    { title: 'MF — ulga na IKZE', url: 'https://www.podatki.gov.pl/ulgi/ulga-na-ikze-pit' },
    { title: 'MF — rozliczenie ze sprzedaży akcji (PIT-38)', url: 'https://www.podatki.gov.pl/pit/rozliczenie-ze-sprzedazy-akcji' }
  ]
} as const;
/** Stawki jak w 2026; limity z obwieszczeń na 2027: IKE 30 099 zł, IKZE 12 039,60 zł. */
export const ACCOUNT_TAX_RULES_2027 = {
  ...ACCOUNT_TAX_RULES_2026, year: 2027, ikeLimitMinor: 3009900n, ikzeLimitMinor: 1203960n,
  sources: [
    { title: 'Limit wpłat IKE 2027 (M.P. 2026 poz. 1081)', url: 'https://monitorpolski.gov.pl/M2026000108101.pdf' },
    { title: 'Limit wpłat IKZE 2027 (M.P. 2026 poz. 1062)', url: 'https://monitorpolski.gov.pl/M2026000106201.pdf' },
    { title: 'Ustawa o PIT, tekst jednolity (Dz.U. 2026 poz. 592)', url: 'https://dziennikustaw.gov.pl/D2026000059201.pdf' }
  ]
} as const;
const BY_YEAR: Record<TaxRuleYear, typeof ACCOUNT_TAX_RULES_2026 | typeof ACCOUNT_TAX_RULES_2027> = { 2026: ACCOUNT_TAX_RULES_2026, 2027: ACCOUNT_TAX_RULES_2027 };
/** Limity i źródła dla roku; null = limitów nie ma w aplikacji. */
export const accountTaxRules = (year: number) => hasTaxRules(year) ? BY_YEAR[year] : null;

// Stawki zwrotów i wypłat są takie same w obu latach (pilnuje test).
const R = ACCOUNT_TAX_RULES_2026;
const max0 = (n: bigint) => (n > 0n ? n : 0n);
const pct = (amount: bigint, bps: bigint) => (amount * bps + 5000n) / 10000n;
const roundPln = (minor: bigint) => (max0(minor) + 50n) / 100n * 100n;

export type Treatment = 'STANDARD' | 'IKE' | 'IKZE' | 'PPK' | 'OKI' | 'UNKNOWN';
export type ExitResult = { taxMinor: string | null; otherDeductionsMinor: string; netMinor: string | null; rule: string; notes: string[] };

/** Zwrot (całkowity lub częściowy) z IKE: 19% od dochodu przypadającego proporcjonalnie na wypłacaną kwotę. */
export function ikeEarlyReturn(input: { valueMinor: bigint; contributionsMinor: bigint | null; amountMinor?: bigint; age: number | null }): ExitResult {
  const amount = input.amountMinor ?? input.valueMinor;
  if (amount <= 0n || amount > input.valueMinor) return { taxMinor: null, otherDeductionsMinor: '0', netMinor: null, rule: 'Kwota zwrotu musi być dodatnia i nie większa od wartości rachunku.', notes: [] };
  if (input.age !== null && input.age >= 60) return { taxMinor: '0', otherDeductionsMinor: '0', netMinor: String(amount), rule: 'Wypłata po 60. roku życia — bez podatku, jeśli wpłaty były dokonywane w co najmniej 5 latach kalendarzowych (albo ponad połowa wpłat co najmniej 5 lat przed wnioskiem).', notes: ['Warunki wypłaty potwierdza instytucja; bez nich wypłata jest zwrotem z 19% podatku.'] };
  if (input.contributionsMinor === null) return { taxMinor: null, otherDeductionsMinor: '0', netMinor: null, rule: 'Zwrot przed 60. rokiem życia: 19% od dochodu (wypłata ponad wpłaty).', notes: ['Podaj sumę swoich wpłat na IKE (z zestawienia instytucji), aby policzyć dochód.'] };
  const gain = max0(input.valueMinor - input.contributionsMinor);
  const gainOnAmount = input.valueMinor === 0n ? 0n : gain * amount / input.valueMinor;
  const tax = roundPln(pct(gainOnAmount, R.capitalRateBps));
  return { taxMinor: String(tax), otherDeductionsMinor: '0', netMinor: String(amount - tax), rule: 'Zwrot przed 60. rokiem życia: 19% od dochodu przypadającego na wypłacaną kwotę; podatek pobiera instytucja (nie wpisujesz go do PIT-38).', notes: amount < input.valueMinor ? ['Zwrot częściowy: dochód liczony proporcjonalnie do wypłacanej części; instytucja może stosować własną metodę przypisania wpłat.'] : [] };
}

/** IKZE: zwrot przed 65 — cała kwota do skali (podatek liczy kalkulator PIT); po 65 — 10% ryczałtu. */
export function ikzeExit(input: { valueMinor: bigint; age: number | null; scaleTaxDeltaMinor: bigint | null }): ExitResult {
  if (input.age !== null && input.age >= 65) {
    const tax = roundPln(pct(input.valueMinor, R.ikzeRetirementRateBps));
    return { taxMinor: String(tax), otherDeductionsMinor: '0', netMinor: String(input.valueMinor - tax), rule: 'Wypłata po 65. roku życia (wpłaty w co najmniej 5 latach): 10% zryczałtowanego podatku od całej kwoty.', notes: [] };
  }
  if (input.scaleTaxDeltaMinor === null) return { taxMinor: null, otherDeductionsMinor: '0', netMinor: null, rule: 'Zwrot przed 65. rokiem życia: cała kwota doliczana do dochodu według skali (12% / 32%).', notes: ['Uzupełnij rozliczenie PIT według skali za ten rok, aby policzyć dodatkowy podatek.'] };
  return { taxMinor: String(input.scaleTaxDeltaMinor), otherDeductionsMinor: '0', netMinor: String(input.valueMinor - input.scaleTaxDeltaMinor), rule: 'Zwrot przed 65. rokiem życia: cała kwota doliczana do dochodu według skali w PIT-36/37 (wraz z „oddaniem” wcześniejszych odliczeń). Zwrot dotyczy całego rachunku.', notes: [] };
}

/**
 * PPK — wcześniejszy zwrot (przed 60. r.ż., poza wkładem własnym i poważnym zachorowaniem).
 * Wartość dzielona proporcjonalnie do źródeł wpłat; 30% części pracodawcy trafia do ZUS, część z dopłat państwa wraca,
 * 19% od zysku z pozostałej wypłaty (pobiera instytucja). Wpłaty pracodawcy były już opodatkowane jako przychód.
 */
export function ppkEarlyReturn(input: { valueMinor: bigint; ownMinor: bigint; employerMinor: bigint; stateMinor: bigint; age: number | null }): ExitResult {
  const total = input.ownMinor + input.employerMinor + input.stateMinor;
  if (input.age !== null && input.age >= 60) return { taxMinor: '0', otherDeductionsMinor: '0', netMinor: String(input.valueMinor), rule: 'Po 60. roku życia: 25% jednorazowo i 75% w co najmniej 120 ratach — bez podatku. Krótsze raty: 19% od zysku z części 75%.', notes: [] };
  if (total <= 0n || input.valueMinor <= 0n) return { taxMinor: null, otherDeductionsMinor: '0', netMinor: null, rule: 'Zwrot przed 60. rokiem życia: 30% wpłat pracodawcy do ZUS, utrata dopłat państwa, 19% od zysku.', notes: ['Podaj wartość rachunku i sumy wpłat z podziałem na źródła (zestawienie instytucji PPK).'] };
  const share = (part: bigint) => input.valueMinor * part / total;
  const ownValue = share(input.ownMinor), employerValue = share(input.employerMinor), stateValue = input.valueMinor - ownValue - employerValue;
  const toZus = pct(employerValue, R.ppkEmployerToZusBps);
  const payoutGross = ownValue + employerValue - toZus;
  const cost = input.ownMinor + input.employerMinor - pct(input.employerMinor, R.ppkEmployerToZusBps);
  const tax = roundPln(pct(max0(payoutGross - cost), R.capitalRateBps));
  return { taxMinor: String(tax), otherDeductionsMinor: String(toZus + stateValue), netMinor: String(payoutGross - tax), rule: 'Zwrot przed 60. rokiem życia: 30% wartości z wpłat pracodawcy przekazywane do ZUS, dopłaty i wpłata powitalna państwa wracają, 19% od zysku z wypłacanej części (pobiera instytucja).', notes: ['Szacunek proporcjonalny — instytucja PPK rozlicza jednostki według własnej ewidencji. Wypłata na wkład własny lub w razie poważnego zachorowania ma inne zasady.'] };
}

/** Pozostały limit wpłat w roku (nie mniej niż 0). */
export const remainingLimit = (limitMinor: bigint, paidMinor: bigint) => max0(limitMinor - paidMinor);

/**
 * OKI — osobiste konto inwestycyjne (ustawa z 2026 r. o osobistych kontach inwestycyjnych, Dz.U. 2026 poz. 1098,
 * w mocy od 1.01.2027). Zamiast 19% od zysku: podatek od wartości aktywów.
 * - brak podatku od zysków i wypłat (wypłaty w dowolnym momencie), OKI nie trafia do PIT-38;
 * - podstawa: średnia wartość aktywów na wszystkich OKI podatnika w roku (art. 23) ponad kwotę wolną;
 * - kwota wolna 100 000 zł na osobę; aktywa oszczędnościowe (lokaty, oszczędnościowe obligacje skarbowe)
 *   korzystają z niej najwyżej do 25 000 zł;
 * - stawka 2027: 0,85%; w kolejnych latach ogłaszana na podstawie stopy referencyjnej NBP — aplikacja pyta o nią;
 * - instytucja przekazuje informację do końca lutego, podatnik składa zeznanie i płaci od 15 marca do 31 maja
 *   roku następnego;
 * - na OKI: akcje, obligacje, ETF-y i fundusze dopuszczone ustawą; bez instrumentów pochodnych i kryptowalut;
 *   dotychczasowych aktywów nie można przenieść — trzeba je sprzedać (z 19% podatkiem) i kupić na OKI.
 * Opodatkowanie dywidend zagranicznych na OKI nie jest jednoznaczne — pokazujemy ostrzeżenie zamiast kwoty.
 */
export const OKI_RULES = {
  firstYear: 2027,
  exemptionMinor: 10_000_000n,
  savingsExemptionCapMinor: 2_500_000n,
  rateBpsByYear: { 2027: 85 } as Record<number, number>,
  declarationWindow: { from: '03-15', to: '05-31' },
  sources: [
    { title: 'Ustawa o osobistych kontach inwestycyjnych (Dz.U. 2026 poz. 1098)', url: 'https://isap.sejm.gov.pl/isap.nsf/DocDetails.xsp?id=WDU20260001098' },
    { title: 'Analizy.pl — podatek OKI 2027: 0,85%, limity 100 i 25 tys. zł', url: 'https://www.analizy.pl/tylko-u-nas/40517/podatek-oki-2027-0-85-limity-100-i-25-tys-zl' },
    { title: 'Bankier.pl — ile zapłacisz przy 80, 150 i 300 tys. zł', url: 'https://www.bankier.pl/wiadomosc/Podatek-od-wartosci-aktywow-na-OKI-Ile-zaplacisz-przy-80-150-i-300-tys-zl-9191778.html' }
  ]
} as const;

/** Stawka podatku OKI w punktach bazowych za dany rok; null = jeszcze nieogłoszona. */
export const okiRateBps = (year: number): number | null => OKI_RULES.rateBpsByYear[year] ?? null;

/**
 * Najbliższe okno na zeznanie i zapłatę podatku OKI (15.03–31.05 roku po roku podatkowym; pierwsze w 2028 r.).
 * `state`: OPEN — okno trwa; SOON — zaczyna się w ciągu `soonDays` dni; LATER — później.
 */
export function okiDeclarationWindow(today: string, soonDays = 45): { taxYear: number; from: string; to: string; state: 'OPEN' | 'SOON' | 'LATER'; daysLeft: number } {
  const year = Number(today.slice(0, 4));
  let windowYear = Math.max(year, OKI_RULES.firstYear + 1);
  // Koniec terminu przesunięty z weekendu lub święta na dzień roboczy (Ordynacja podatkowa).
  const end = (y: number) => shiftToWorkday(`${y}-${OKI_RULES.declarationWindow.to}`);
  if (end(windowYear) < today) windowYear += 1;
  const from = `${windowYear}-${OKI_RULES.declarationWindow.from}`, to = end(windowYear);
  const days = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
  const state = today >= from ? 'OPEN' : days(today, from) <= soonDays ? 'SOON' : 'LATER';
  return { taxYear: windowYear - 1, from, to, state, daysLeft: state === 'OPEN' ? days(today, to) : days(today, from) };
}

export type OkiAverage = { averageMinor: bigint; recordedDays: number; estimatedDays: number; daysInYear: number; heldDays: number; valuationsInYear: number };

const dayIndex = (iso: string) => Math.floor(Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10))) / 86_400_000);

/**
 * Średnia dzienna wartość rachunku w roku `year` (podstawa podatku OKI) z zapisanych wycen dziennych.
 * Dzień bez wyceny ma wartość ostatniej wcześniejszej wyceny (także z poprzedniego roku). Dni przed pierwszą
 * znaną wyceną liczymy pierwszą wyceną, a dni po `today` — wartością `currentMinor`; to część szacowana.
 * `recordedDays` — dni pokryte znaną wyceną (także przeniesioną), `valuationsInYear` — faktyczne wyceny w roku.
 * Sumujemy i dzielimy tylko przez dni, w których konto istniało (art. 23 ust. 2 ustawy o OKI): od `openedOn`,
 * a bez daty otwarcia przez cały rok (365 albo 366). Konto zamknięte liczymy do `closedOn` włącznie.
 * `heldDays` — ta liczba dni.
 * Wpłaty wypłacone tego samego dnia (art. 23 ust. 2 i 4) dolicza `okiSameDayDeposits`.
 */
export function okiAverageValue(points: Array<{ date: string; valueMinor: bigint }>, year: number, today: string, currentMinor: bigint, openedOn: string | null = null, closedOn: string | null = null): OkiAverage {
  const first = dayIndex(`${year}-01-01`), last = dayIndex(`${year}-12-31`), now = dayIndex(today);
  const daysInYear = last - first + 1;
  const start = openedOn ? Math.max(first, dayIndex(openedOn)) : first;
  const end = closedOn ? Math.min(last, dayIndex(closedOn)) : last;
  const heldDays = Math.max(0, end - start + 1);
  const all = [...points].filter((p) => p.date <= `${year}-12-31`).sort((a, b) => a.date.localeCompare(b.date)).map((p) => ({ day: dayIndex(p.date), value: p.valueMinor }));
  const valuationsInYear = all.filter((p) => p.day >= start && p.day <= end).length;
  const sorted = all;
  let sum = 0n, recorded = 0, estimated = 0, i = -1;
  for (let d = start; d <= end; d++) {
    while (i + 1 < sorted.length && sorted[i + 1]!.day <= d) i++;
    if (d > now) { sum += currentMinor; estimated++; }
    else if (i >= 0) { sum += sorted[i]!.value; recorded++; }
    else { sum += sorted[0]?.value ?? currentMinor; estimated++; }
  }
  return { averageMinor: heldDays ? sum / BigInt(heldDays) : 0n, recordedDays: recorded, estimatedDays: estimated, daysInYear, heldDays, valuationsInYear };
}

export type OkiTaxResult = { taxableMinor: string; exemptUsedMinor: string; taxMinor: string | null; rateBps: number | null; dueFrom: string; dueTo: string; notes: string[] };

/**
 * Podatek od wartości aktywów na OKI za rok `year` (płatny w roku year+1). Średnie sumowane po wszystkich OKI podatnika:
 * averageSavingsMinor (art. 26 ust. 1 pkt 1), averageInvestMinor (pkt 2) i averageExcludedMinor (bez kwoty wolnej).
 * Kwotę wolną zajmują najpierw aktywa oszczędnościowe, potem inwestycyjne (art. 26 ust. 2).
 */
export function okiAssetTax(input: { year: number; averageInvestMinor: bigint; averageSavingsMinor?: bigint; averageExcludedMinor?: bigint; rateBps?: number | null; exemptionMinor?: bigint; savingsExemptionMinor?: bigint }): OkiTaxResult {
  const invest = max0(input.averageInvestMinor), savings = max0(input.averageSavingsMinor ?? 0n), excluded = max0(input.averageExcludedMinor ?? 0n);
  const total = input.exemptionMinor ?? OKI_RULES.exemptionMinor, savingsCap = input.savingsExemptionMinor ?? OKI_RULES.savingsExemptionCapMinor;
  const eligible = invest + (savings < savingsCap ? savings : savingsCap);
  const exempt = eligible < total ? eligible : total;
  const taxable = invest + savings + excluded - exempt;
  const rate = input.rateBps === undefined ? okiRateBps(input.year) : input.rateBps;
  const notes: string[] = [];
  if (input.year < OKI_RULES.firstYear) notes.push('OKI działa od 1 stycznia 2027 r. — wcześniej nie ma podatku od wartości aktywów.');
  if (rate === null) notes.push(`Stawka na ${input.year} r. nie jest jeszcze znana (zależy od stopy referencyjnej NBP). Wpisz ją, gdy zostanie ogłoszona.`);
  if (savings > savingsCap) notes.push(`Aktywa oszczędnościowe ponad ${(Number(savingsCap) / 100).toLocaleString('pl-PL')} zł nie korzystają z kwoty wolnej.`);
  const tax = input.year < OKI_RULES.firstYear ? 0n : rate === null ? null : roundPln(pct(taxable, BigInt(rate)));
  return { taxableMinor: String(taxable), exemptUsedMinor: String(exempt), taxMinor: tax === null ? null : String(tax), rateBps: rate, dueFrom: `${input.year + 1}-${OKI_RULES.declarationWindow.from}`, dueTo: `${input.year + 1}-${OKI_RULES.declarationWindow.to}`, notes };
}
