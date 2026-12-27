import type { AnnualTaxInput } from '@shared/taxPlanning';
import type { HouseholdInput } from '@shared/taxFunding';
import { internetReliefNeedsContinuation, taxRuleYearsText } from '@shared/taxYears';
import { PIT_2026, pitRules, pitRulesWithChecksum, type PitRules } from './taxRules';

const max0 = (n: bigint) => n > 0n ? n : 0n;
const min = (a: bigint, b: bigint) => a < b ? a : b;
const roundZloty = (minor: bigint) => (minor + 50n) / 100n * 100n;
export function scaleTaxMinor(baseMinor: bigint, rules: PitRules = PIT_2026): bigint {
  const base = roundZloty(max0(baseMinor));
  const threshold = BigInt(rules.thresholdMinor);
  const beforeReduction = min(base, threshold) * BigInt(rules.lowerRateBps) / 10000n + max0(base - threshold) * BigInt(rules.upperRateBps) / 10000n;
  return max0(beforeReduction - BigInt(rules.reductionMinor));
}
type Person = { id: string; name: string; birthDate: string | null; taxResidence: string; role?: string };
type Income = { id: string; personId: string; sourceType: string; receivedOn: string; revenueMinor: string; costsMinor: string; socialMinor: string; advancesMinor: string; evidence: string };
export function calculateIndividualPIT(person: Person, rows: Income[], settings: AnnualTaxInput | undefined, year: number) {
  const errors: string[] = [], warnings: string[] = [];
  const yearRules = pitRules(year);
  if (!yearRules) errors.push(`Brak zatwierdzonego zestawu reguł dla roku ${year} (są za ${taxRuleYearsText}). Nie stosujemy automatycznie przepisów z innego roku.`);
  // Bez pakietu podatek pozostaje null; te reguły służą tylko do pośrednich sum widocznych przy porządkowaniu danych.
  const rules = yearRules ?? PIT_2026;
  if (person.taxResidence !== 'PL') errors.push('Ten kalkulator obsługuje wyłącznie potwierdzoną polską rezydencję.');
  if (!person.birthDate) errors.push('Uzupełnij datę urodzenia.');
  if (!settings?.incomeComplete || !settings.scopeConfirmed) errors.push('Potwierdź kompletność rocznych danych i obsługiwany zakres opodatkowania.');
  if (!rows.length && !settings?.noIncome) errors.push('Brak wpisów nie oznacza zerowego dochodu. Potwierdź brak przychodów.');
  if (rows.length && settings?.noIncome) errors.push('Zapisane przychody są sprzeczne z deklaracją braku przychodów.');
  if (rows.some(r => !['EMPLOYMENT', 'MANDATE', 'DOMESTIC_SCALE', 'IKZE_RETURN'].includes(r.sourceType))) errors.push('Działalność gospodarcza, zagranica i niezakwalifikowane inne źródła wymagają odrębnej weryfikacji PIT-36. Nie obliczono pełnego zeznania.');
  const needs36 = rows.some(r => r.sourceType === 'DOMESTIC_SCALE');
  const hasAdditionalScale = rows.some(r => ['DOMESTIC_SCALE', 'IKZE_RETURN'].includes(r.sourceType));
  const form = settings?.returnForm === 'PIT36' || needs36 ? 'PIT-36' : 'PIT-37';
  if (needs36 && settings?.returnForm === 'PIT37') errors.push('Przychód według skali bez pośrednictwa płatnika wymaga PIT-36, nie PIT-37.');
  if (hasAdditionalScale && (!settings?.domesticScaleConfirmed || !settings.exclusionsConfirmed)) errors.push('Potwierdź kwalifikację dodatkowych dochodów krajowych oraz brak wyłączeń i przypadków wymagających dodatkowych obliczeń.');
  if (rows.some(r => r.sourceType === 'IKZE_RETURN' && (r.costsMinor !== '0' || r.socialMinor !== '0'))) errors.push('Zwrot z IKZE wpisz w pełnej kwocie przychodu, bez kosztów wpłat i składek społecznych.');
  if (rows.some(r => r.sourceType === 'DOMESTIC_SCALE' && r.socialMinor !== '0')) errors.push('Składki dla dodatkowego źródła krajowego wymagają osobnej kwalifikacji. W tej wersji wpisz je tylko przy etacie lub zleceniu.');
  if (rows.some(r => r.sourceType === 'MANDATE') && !settings?.qualifiedMandateConfirmed) errors.push('Potwierdź, że zlecenia są rozliczane według skali i spełniają zakres kalkulatora.');
  if (rows.some(r => r.evidence === 'ESTIMATE')) warnings.push('Roczne dane zawierają prognozy.');
  let revenue = 0n, exemption = 0n, advances = 0n, enteredCosts = 0n, enteredSocial = 0n, autoSocial = 0n, healthBase = 0n;
  let remainingYouth = BigInt(rules.youthLimitMinor);
  const perSource = new Map<string, { taxable: bigint; costs: bigint }>();
  let birthday26: string | null = null;
  if (person.birthDate) {
    const [y, m, d] = person.birthDate.split('-').map(Number);
    const lastDay = new Date(Date.UTC(y! + 26, m!, 0)).getUTCDate();
    birthday26 = `${y! + 26}-${String(m).padStart(2, '0')}-${String(Math.min(d!, lastDay)).padStart(2, '0')}`;
  }
  const lines = [...rows].sort((a, b) => a.receivedOn.localeCompare(b.receivedOn) || a.id.localeCompare(b.id)).map(row => {
    const gross = BigInt(row.revenueMinor);
    const eligible = settings?.youthMode === 'AUTO' && birthday26 && row.receivedOn <= birthday26 && ['EMPLOYMENT', 'MANDATE'].includes(row.sourceType);
    const exempt = eligible ? min(gross, remainingYouth) : 0n;
    remainingYouth -= exempt; revenue += gross; exemption += exempt;
    const rowCosts = BigInt(row.costsMinor), rowSocial = BigInt(row.socialMinor), taxablePart = gross - exempt;
    advances += BigInt(row.advancesMinor); enteredCosts += rowCosts; enteredSocial += rowSocial;
    // Koszty i składki przypadające na przychód zwolniony nie podlegają odliczeniu — proporcjonalnie do części opodatkowanej wpisu.
    const share = (amount: bigint) => gross <= 0n || exempt === 0n ? amount : amount * taxablePart / gross;
    autoSocial += share(rowSocial);
    if (['EMPLOYMENT', 'MANDATE'].includes(row.sourceType)) healthBase += max0(gross - rowSocial);
    const source = perSource.get(row.sourceType) ?? { taxable: 0n, costs: 0n };
    source.taxable += taxablePart; source.costs += share(rowCosts); perSource.set(row.sourceType, source);
    return { id: row.id, date: row.receivedOn, revenueMinor: String(gross), youthExemptMinor: String(exempt), taxableRevenueMinor: String(gross - exempt) };
  });
  const taxableRevenue = revenue - exemption;
  if (exemption > 0n && taxableRevenue > 0n && (settings?.eligibleCostsMinor == null || settings?.deductibleSocialMinor == null)) warnings.push('Ulga dla młodych obejmuje część przychodu: koszty i składki części zwolnionej wyłączyliśmy proporcjonalnie. Porównaj z PIT-11.');
  if (perSource.size > 1 && exemption > 0n && settings?.eligibleCostsMinor != null) errors.push('Częściowe zwolnienie przy różnych źródłach wymaga rozdzielenia kosztów według źródła. Ten przypadek wymaga osobnej weryfikacji.');
  if (perSource.size > 1 && exemption === 0n && settings?.eligibleCostsMinor != null) errors.push('Przy różnych źródłach wpisz koszty w poszczególnych przychodach, bez łącznego nadpisania kosztów rocznych. Nie przenosimy straty jednego źródła na inne źródło.');
  const sourceCosts = [...perSource.values()].reduce((n, source) => n + min(source.taxable, source.costs), 0n);
  const costs = taxableRevenue === 0n ? 0n : settings?.eligibleCostsMinor != null ? min(taxableRevenue, BigInt(settings.eligibleCostsMinor)) : sourceCosts;
  if (exemption === 0n && [...perSource.values()].some(source => source.costs > source.taxable)) warnings.push('Koszty przekraczają przychód z jednego źródła. Nie kompensujemy tej straty z dochodem z innego źródła i nie prowadzimy jej odliczenia w kolejnych latach.');
  const social = taxableRevenue === 0n ? 0n : settings?.deductibleSocialMinor != null ? BigInt(settings.deductibleSocialMinor) : autoSocial;
  if (social > taxableRevenue) errors.push('Sprawdź składki do odliczenia — przekraczają przychód opodatkowany.');
  const ikzePaid = BigInt(settings?.ikzeMinor ?? '0');
  if (ikzePaid > 0n && !settings?.ikzeConfirmed) errors.push('Potwierdź własne wpłaty na IKZE i dokumentację.');
  const ikzeLimit = BigInt(rules.ikzeStandardLimitMinor);
  if (ikzePaid > ikzeLimit) warnings.push('Odliczenie IKZE ograniczono do limitu dla osoby nieprowadzącej działalności.');
  const income = max0(taxableRevenue - costs - social);
  if (income > BigInt(rules.solidarityReviewThresholdMinor)) errors.push('Dochód przekracza próg wymagający sprawdzenia daniny solidarnościowej. Nie obliczamy pełnego rozliczenia takiego przypadku.');
  const ikze = min(income, min(ikzePaid, ikzeLimit));
  if (ikzePaid > ikze) warnings.push('Nie całą wpłatę na IKZE można odliczyć od wykazanego dochodu.');
  // Odliczenia od dochodu: internet (limit roczny), darowizny (do 6% dochodu), inne — kolejno, nie poniżej zera.
  const internetPaid = BigInt(settings?.internetMinor ?? '0'), donationsPaid = BigInt(settings?.donationsMinor ?? '0'), otherPaid = BigInt(settings?.otherDeductionsMinor ?? '0');
  if (internetPaid + donationsPaid + otherPaid > 0n && !settings?.deductionsConfirmed) errors.push('Potwierdź odliczenia od dochodu (internet, darowizny, inne) i posiadane dokumenty.');
  let left = max0(income - ikze);
  const internetAllowed = !internetReliefNeedsContinuation(year) || settings?.internetContinuation === true;
  if (internetPaid > 0n && !internetAllowed) warnings.push('Ulgi internetowej nie odliczyliśmy. Od 2027 jest zniesiona; za 2027 mogą z niej skorzystać tylko osoby, które pierwszy raz odliczyły ją za 2026. Jeśli to Twój przypadek, zaznacz to w odliczeniach.');
  const internet = internetAllowed ? min(left, min(internetPaid, BigInt(rules.internetLimitMinor))) : 0n; left -= internet;
  if (internetAllowed && internetPaid > BigInt(rules.internetLimitMinor)) warnings.push('Ulgę internetową ograniczono do 760 zł w roku (przysługuje w dwóch kolejnych latach).');
  const donationsCap = income * BigInt(rules.donationsLimitBps) / 10000n;
  const donations = min(left, min(donationsPaid, donationsCap)); left -= donations;
  if (donationsPaid > donationsCap) warnings.push('Darowizny ograniczono do 6% dochodu.');
  const other = min(left, otherPaid); left -= other;
  const base = left;
  const tax = roundZloty(scaleTaxMinor(base, rules));
  const beforeIkzeTax = roundZloty(scaleTaxMinor(income, rules));
  return {
    personId: person.id, name: person.name, form, status: errors.length ? 'INCOMPLETE' as const : 'ESTIMATE' as const,
    errors, warnings, revenueMinor: String(revenue), exemptionMinor: String(exemption), costsMinor: String(costs),
    socialMinor: String(social), incomeMinor: String(income), ikzeDeductionMinor: String(ikze), otherDeductionsMinor: String(internet + donations + other), internetDeductionMinor: String(internet), donationsDeductionMinor: String(donations), baseMinor: String(roundZloty(base)),
    unroundedBaseMinor: String(base), taxMinor: errors.length ? null : String(tax), advancesMinor: String(advances),
    refundMinor: errors.length ? null : String(advances - tax),
    /** Do podsumowania brutto/netto: wszystkie zapłacone składki społeczne i szacunek składki zdrowotnej (9%). */
    paidSocialMinor: String(enteredSocial), healthEstimateMinor: String((healthBase * 900n + 5000n) / 10000n),
    netMinor: errors.length ? null : String(revenue - enteredSocial - (healthBase * 900n + 5000n) / 10000n - tax),
    ikzeBenefitMinor: errors.length ? null : String(beforeIkzeTax - tax), lines
  };
}
export function calculateHouseholdPIT(input: { year: number; people: Person[]; incomes: Income[]; household: HouseholdInput | null; settings: AnnualTaxInput[]; childrenCount?: number }) {
  const taxpayers = input.people.filter(person => person.role !== 'CHILD');
  const basePeople = taxpayers.map(person => calculateIndividualPIT(person, input.incomes.filter(r => r.personId === person.id), input.settings.find(s => s.personId === person.id && s.taxYear === input.year), input.year));
  const end = `${input.year}-12-31`, start = `${input.year}-01-01`;
  const h = input.household;
  // Legacy two-person households retain their previous comparison until explicitly reconfigured.
  const pairIds = h?.jointMode === 'COUPLE' ? h.jointPersonIds ?? [] : h?.jointMode === 'INDIVIDUAL' ? [] : h?.marriageDate && taxpayers.length === 2 ? taxpayers.map(p => p.id) : [];
  const pairBase = basePeople.filter(p => pairIds.includes(p.personId));
  const jointErrors: string[] = [];
  if (pairBase.length !== 2 || new Set(pairIds).size !== 2) jointErrors.push(h?.jointMode === 'INDIVIDUAL' ? 'Wybrano rozliczenia indywidualne — nie porównujemy wspólnego PIT.' : 'Wskaż dwie dorosłe osoby do porównania wspólnego PIT w kroku Gospodarstwo.');
  if (!h?.marriageDate || h.marriageDate > end || !h.communityFrom || h.communityFrom > (h.marriageDate > start ? h.marriageDate : start) || (h.communityTo && h.communityTo < end)) jointErrors.push('Daty małżeństwa i wspólności nie potwierdzają warunków rozliczenia za ten rok.');
  if (h?.marriageDate && h.communityFrom && h.communityFrom < h.marriageDate) jointErrors.push('Początek wspólności małżeńskiej nie może poprzedzać ślubu.');
  if (pairBase.some(person => !input.settings.find(s => s.personId === person.personId && s.taxYear === input.year)?.jointConditionsConfirmed)) jointErrors.push('Obie wybrane osoby muszą potwierdzić warunki wspólnego rozliczenia i brak wyłączeń.');
  if (pairBase.some(p => p.status === 'INCOMPLETE')) jointErrors.push('Uzupełnij dane wybranych osób potrzebne do obliczenia indywidualnych podatków.');
  const totalBase = pairBase.reduce((n, p) => n + BigInt(p.unroundedBaseMinor), 0n);
  const halfBase = (totalBase + 100n) / 200n * 100n;
  const jointTaxBefore = jointErrors.length ? null : roundZloty(scaleTaxMinor(halfBase, pitRules(input.year) ?? PIT_2026) * 2n);
  const advances = pairBase.reduce((n, p) => n + BigInt(p.advancesMinor), 0n);
  // Ulga na dzieci: odliczana od podatku; niewykorzystana część wraca do wysokości zapłaconych składek (ZUS + zdrowotna).
  const parents = pairBase.length === 2 ? pairBase : basePeople;
  // Limit przy jednym dziecku jest łączny tylko dla małżonków przez cały rok, także rozliczających się osobno.
  const spouses = pairBase.length === 2 ? pairBase : h?.marriageDate && basePeople.length === 2 ? basePeople : [];
  const limitPair = h?.marriageDate && h.marriageDate > start ? [] : spouses;
  const children = childRelief({ count: input.childrenCount ?? 0, year: input.year, people: parents, pair: limitPair });
  // Ile dochodu brakuje do utraty ulgi na jedno dziecko; ujemna kwota = już przekroczony, null = limit nie dotyczy.
  const limitRoom = (p: { incomeMinor: string }) => {
    if (children.count !== 1) return null;
    const rules = pitRules(input.year) ?? PIT_2026;
    return String(limitPair.length === 2 ? BigInt(rules.oneChildIncomeLimitCoupleMinor) - limitPair.reduce((n, x) => n + BigInt(x.incomeMinor), 0n) : BigInt(rules.oneChildIncomeLimitSingleMinor) - BigInt(p.incomeMinor));
  };
  const contributions = (p: { paidSocialMinor: string; healthEstimateMinor: string }) => BigInt(p.paidSocialMinor) + BigInt(p.healthEstimateMinor);
  let leftIndividual = children.creditMinor;
  const recipients = parents.filter(p => p.taxMinor !== null && BigInt(limitRoom(p) ?? '0') >= 0n).sort((a, b) => Number(BigInt(b.taxMinor!) - BigInt(a.taxMinor!)));
  const applied = new Map<string, bigint>();
  for (const r of recipients) { const take = min(BigInt(r.taxMinor!), leftIndividual); applied.set(r.personId, take); leftIndividual -= take; }
  const refundableIndividual = recipients.length ? min(leftIndividual, recipients.reduce((n, r) => n + contributions(r), 0n)) : 0n;
  const people = basePeople.map(p => {
    if (p.taxMinor === null || children.creditMinor === 0n || !recipients.includes(p)) return { ...p, taxBeforeChildMinor: p.taxMinor, childCreditMinor: '0', childRefundMinor: '0', childReliefEligible: false, childLimitRoomMinor: limitRoom(p) };
    const take = applied.get(p.personId) ?? 0n, extra = recipients[0] === p ? refundableIndividual : 0n;
    const tax = BigInt(p.taxMinor) - take;
    return { ...p, taxBeforeChildMinor: p.taxMinor, taxMinor: String(tax), childCreditMinor: String(take + extra), childRefundMinor: String(extra), childReliefEligible: true, childLimitRoomMinor: limitRoom(p), refundMinor: String(BigInt(p.advancesMinor) - tax + extra) };
  });
  const pair = people.filter(p => pairIds.includes(p.personId));
  const individualTotal = people.length && people.every(p => p.taxMinor !== null) ? people.reduce((n, p) => n + BigInt(p.taxMinor!), 0n) : null;
  const pairIndividualRefund = pair.length === 2 && pair.every(p => p.refundMinor !== null) ? pair.reduce((n, p) => n + BigInt(p.refundMinor!), 0n) : null;
  const jointApplied = jointTaxBefore === null ? 0n : min(jointTaxBefore, children.creditMinor);
  const jointExtra = jointTaxBefore === null ? 0n : min(children.creditMinor - jointApplied, pair.reduce((n, p) => n + contributions(p), 0n));
  const jointTax = jointTaxBefore === null ? null : jointTaxBefore - jointApplied;
  const jointRefund = jointTax === null ? null : advances - jointTax + jointExtra;
  return {
    year: input.year, rules: pitRulesWithChecksum(input.year),
    people, individualTotalMinor: individualTotal === null ? null : String(individualTotal),
    excludedDependents: input.people.filter(p => p.role === 'CHILD').map(p => ({ id: p.id, name: p.name })),
    children: { ...children, creditMinor: String(children.creditMinor), limitShared: children.count === 1 && limitPair.length === 2 },
    joint: { requested: h?.jointMode === 'COUPLE' || (h?.jointMode === undefined && pair.length === 2), personIds: pair.map(p => p.personId), form: pair.some(p => p.form === 'PIT-36') ? 'PIT-36' : 'PIT-37', status: jointErrors.length ? 'INCOMPLETE' as const : 'ESTIMATE' as const, errors: jointErrors, taxMinor: jointTax === null ? null : String(jointTax), taxBeforeChildMinor: jointTaxBefore === null ? null : String(jointTaxBefore), childCreditMinor: String(jointApplied + jointExtra), refundMinor: jointRefund === null ? null : String(jointRefund), benefitMinor: jointRefund === null || pairIndividualRefund === null ? null : String(jointRefund - pairIndividualRefund), halfBaseMinor: String(halfBase) }
  };
}

/**
 * Wynik osobnych rozliczeń całego gospodarstwa: zwrot (+) lub dopłata (−). Porównania „przed i po” liczymy na nim, a nie na
 * samym podatku: ulga na dzieci przechodzi między rodzicami, wraca ponad podatek i może przepaść po przekroczeniu limitu.
 */
export const separateRefundMinor = (people: Array<{ refundMinor: string | null }>): bigint => people.reduce((n, p) => n + BigInt(p.refundMinor ?? '0'), 0n);

const plainZl = (minor: bigint) => `${String(minor / 100n).replace(/\B(?=(\d{3})+$)/g, ' ')} zł`;

/** Ulga na dzieci (art. 27f): kwoty na kolejne dzieci, przy jednym dziecku limit dochodu rodziców (po składkach). */
export function childRelief(input: { count: number; year: number; people: Array<{ incomeMinor: string; taxMinor: string | null }>; pair: Array<{ incomeMinor: string }> }) {
  const count = Math.max(0, Math.min(20, Math.floor(input.count)));
  const rules = pitRules(input.year);
  if (!count || !rules || !input.people.length) return { count, creditMinor: 0n, eligible: count === 0, reason: count ? 'Brak reguł dla tego roku.' : null as string | null };
  const amounts = rules.childCreditMinor;
  const credit = Array.from({ length: count }, (_, i) => BigInt(amounts[Math.min(i, amounts.length - 1)]!)).reduce((n, v) => n + v, 0n);
  if (count === 1) {
    const couple = input.pair.length === 2;
    const limit = BigInt(couple ? rules.oneChildIncomeLimitCoupleMinor : rules.oneChildIncomeLimitSingleMinor);
    const within = couple ? input.pair.reduce((n, p) => n + BigInt(p.incomeMinor), 0n) <= limit : input.people.some(p => BigInt(p.incomeMinor) <= limit);
    if (!within) return { count, creditMinor: 0n, eligible: false, reason: couple
      ? `Przy jednym dziecku ulga przysługuje, gdy łączny dochód małżonków nie przekracza ${plainZl(limit)}.`
      : `Przy jednym dziecku ulga przysługuje, gdy dochód rodzica nie przekracza ${plainZl(limit)}. Samotny rodzic ma wyższy limit, ale program tego nie rozpoznaje.` };
  }
  return { count, creditMinor: credit, eligible: true, reason: null as string | null };
}
