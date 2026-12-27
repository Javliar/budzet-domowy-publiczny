// Model doradcy podatkowego: wynik roku (PIT-37 osobno/wspólnie, PIT-38, bilans), dokumenty do zebrania
// i efekty decyzji „co jeśli” (dopłata/wypłata IKZE, wypłata IKE, sprzedaż na zwykłym rachunku, sprzedaż ze stratą).
import { ikeEarlyReturn } from '@shared/accountTaxRules';
import { jointScaleTax, scaleTax } from '@shared/pitScale';

const big = (v: string | null | undefined): bigint | null => (v === null || v === undefined ? null : BigInt(v));
const max0 = (n: bigint) => (n > 0n ? n : 0n);
const roundPln = (n: bigint) => (max0(n) + 50n) / 100n * 100n;

type ReportPerson = { personId: string; name: string; taxMinor: string | null; refundMinor: string | null; advancesMinor: string; errors: string[] };
type Report = { people: ReportPerson[]; joint: { requested: boolean; personIds: string[]; taxMinor: string | null; refundMinor: string | null; benefitMinor: string | null; errors: string[] } };

/** PIT-37/36: zwrot (dodatni) lub dopłata (ujemna) gospodarstwa — wspólnie, gdy para tak się rozlicza i wynik jest policzony. */
export function pit37Result(report: Report) {
  const separate = report.people.length && report.people.every((p) => p.refundMinor !== null) ? report.people.reduce((n, p) => n + BigInt(p.refundMinor!), 0n) : null;
  const jointOk = report.joint.requested && report.joint.refundMinor !== null;
  const others = report.people.filter((p) => !report.joint.personIds.includes(p.personId));
  const othersRefund = others.every((p) => p.refundMinor !== null) ? others.reduce((n, p) => n + BigInt(p.refundMinor!), 0n) : null;
  const joint = jointOk && othersRefund !== null ? BigInt(report.joint.refundMinor!) + othersRefund : null;
  return { mode: jointOk ? 'JOINT' as const : 'INDIVIDUAL' as const, refundMinor: jointOk ? joint : separate, separateMinor: separate, jointMinor: joint, benefitMinor: big(report.joint.benefitMinor) };
}

/** Suma PIT-38 osób; null, gdy któraś osoba z inwestycjami nie ma jeszcze wyliczenia. */
export function pit38Total(breakdowns: Array<{ pit38: { totalMinor: string | null; blockers: unknown[] }; rows: Array<{ treatment: string }> } | undefined>) {
  let total = 0n, missing = false;
  for (const b of breakdowns) {
    if (!b) { missing = true; continue; }
    const hasStandard = b.rows.some((r) => r.treatment === 'STANDARD');
    if (b.pit38.totalMinor === null) { if (hasStandard) missing = true; continue; }
    total += BigInt(b.pit38.totalMinor);
  }
  return { totalMinor: missing ? null : total, missing };
}

export function yearBalance(refundMinor: bigint | null, pit38Minor: bigint | null) {
  return refundMinor === null || pit38Minor === null ? null : refundMinor - pit38Minor;
}

/** Dokumenty do zebrania przed złożeniem zeznań — z tego, co jest wpisane w aplikacji. */
export function documentsChecklist(input: { incomes: Array<{ personId: string; note: string | null; evidence: string; sourceType: string }>; people: Array<{ id: string; name: string }>; settings: Array<{ personId: string; ikzeMinor: string; internetMinor?: string; donationsMinor?: string }>; hasStandardAccounts: Record<string, boolean>; childrenCount: number }) {
  const out: Array<{ id: string; label: string; ready: boolean }> = [];
  const nameOf = (id: string) => input.people.find((p) => p.id === id)?.name ?? '';
  const seen = new Set<string>();
  for (const i of input.incomes) {
    if (!['EMPLOYMENT', 'MANDATE'].includes(i.sourceType)) continue;
    const payer = (i.note ?? '').replace(/^(PIT-11|Prognoza z pensji):?\s*/, '').replace(/\s*·.*$/, '') || 'płatnik';
    const key = `${i.personId}:${payer}`;
    if (seen.has(key)) continue; seen.add(key);
    out.push({ id: `pit11:${key}`, label: `PIT-11 — ${nameOf(i.personId)}, ${payer}${i.evidence === 'ESTIMATE' ? ' (zastąpi prognozę)' : ''}`, ready: i.evidence !== 'ESTIMATE' });
  }
  for (const p of input.people) if (input.hasStandardAccounts[p.id]) out.push({ id: `pit8c:${p.id}`, label: `PIT-8C od brokera — ${p.name}`, ready: false });
  for (const s of input.settings) {
    if (BigInt(s.ikzeMinor) > 0n) out.push({ id: `ikze:${s.personId}`, label: `Zaświadczenie o wpłatach na IKZE — ${nameOf(s.personId)}`, ready: false });
    if (BigInt(s.internetMinor ?? '0') > 0n || BigInt(s.donationsMinor ?? '0') > 0n) out.push({ id: `deduct:${s.personId}`, label: `Faktury za internet i potwierdzenia darowizn — ${nameOf(s.personId)}`, ready: false });
  }
  if (input.childrenCount > 0) out.push({ id: 'children', label: 'Dane dzieci do ulgi (PESEL, okres opieki) — do PIT/O', ready: false });
  return out;
}

export type DecisionInput = {
  joint: boolean; baseMinor: bigint; pairBaseMinor: bigint | null; age: number | null;
  refundMinor: bigint; pit38Minor: bigint; realizedGainMinor: bigint; deductionMinor: bigint; saleTaxMinor: bigint;
  ikzeTopUpMinor: bigint; ikzeOutMinor: bigint;
  ike: Array<{ valueMinor: bigint; contributionsMinor: bigint | null; amountMinor: bigint }>;
  /** Sprzedaż (także częściowa) wybranych pozycji na zwykłym rachunku: wynik proporcjonalny do sprzedanej części. */
  sales: Array<{ valueMinor: bigint; unrealizedMinor: bigint; amountMinor: bigint }>;
  harvestLossMinor: bigint; harvestValueMinor: bigint;
  /** Ulga na dzieci w wybranym sposobie rozliczenia, z childReliefState(); brak = decyzja jej nie zmienia. */
  children?: ChildReliefState | null;
};

/**
 * Ulga na dzieci w symulacji. capacityMinor: tyle najwyżej można odliczyć od podatku i odzyskać ze składek.
 * limitRoomMinor: dochód do limitu przy jednym dziecku; po jego przekroczeniu zostaje tylko to, co odliczy drugi rodzic (afterLimitMinor).
 */
export type ChildReliefState = { creditMinor: bigint; capacityMinor: bigint; limitRoomMinor: bigint | null; afterLimitMinor: bigint };
type ReliefPerson = { personId: string; taxBeforeChildMinor: string | null; paidSocialMinor: string; healthEstimateMinor: string; childReliefEligible: boolean; childLimitRoomMinor: string | null };
type ReliefReport = { people: ReliefPerson[]; children: { creditMinor: string; limitShared: boolean }; joint: { personIds: string[]; taxBeforeChildMinor: string | null } };

export function childReliefState(report: ReliefReport, personId: string, joint: boolean): ChildReliefState | null {
  const creditMinor = BigInt(report.children.creditMinor), person = report.people.find((p) => p.personId === personId);
  const within = report.people.filter((p) => p.childReliefEligible && (!joint || report.joint.personIds.includes(p.personId)));
  if (!person || !within.includes(person)) return null;
  const contributions = (p: ReliefPerson) => BigInt(p.paidSocialMinor) + BigInt(p.healthEstimateMinor);
  const sum = (people: ReliefPerson[]) => people.reduce((n, p) => n + BigInt(p.taxBeforeChildMinor!) + contributions(p), 0n);
  // Małżonkowie mają jeden wspólny zapas, więc po przekroczeniu tracą ulgę oboje; bez wspólnego limitu drugi rodzic liczy swój osobno.
  const others = within.filter((p) => p !== person && !report.children.limitShared);
  const pair = report.people.filter((p) => report.joint.personIds.includes(p.personId));
  if (joint) return { creditMinor, capacityMinor: BigInt(report.joint.taxBeforeChildMinor ?? '0') + pair.reduce((n, p) => n + contributions(p), 0n), limitRoomMinor: others.length ? null : big(person.childLimitRoomMinor), afterLimitMinor: 0n };
  return { creditMinor, capacityMinor: sum(within), limitRoomMinor: big(person.childLimitRoomMinor), afterLimitMinor: sum(others) };
}

/** Efekt decyzji na każdy podatek osobno: PIT-37 (skala), PIT-38 (19%), podatek pobierany przez instytucję. */
export function decisionEffects(d: DecisionInput) {
  const ikzeToScale = d.age === null || d.age < 65;
  const scaleDelta = -d.ikzeTopUpMinor + (ikzeToScale ? d.ikzeOutMinor : 0n);
  const tax = (delta: bigint) => d.joint && d.pairBaseMinor !== null ? jointScaleTax(max0(d.pairBaseMinor + delta)) : scaleTax(max0(d.baseMinor + delta));
  const scaleTaxChange = tax(scaleDelta) - tax(0n);
  const lowest = (a: bigint, b: bigint) => (a < b ? a : b);
  const c = d.children, childLimitCrossed = !!c && ikzeToScale && c.limitRoomMinor !== null && d.ikzeOutMinor > c.limitRoomMinor;
  const childBefore = c ? lowest(c.creditMinor, c.capacityMinor) : 0n;
  const childAfter = c ? lowest(c.creditMinor, childLimitCrossed ? c.afterLimitMinor : max0(c.capacityMinor + scaleTaxChange)) : 0n;
  const childLossMinor = childBefore - childAfter;
  const d37 = scaleTaxChange + childLossMinor;
  const saleGain = d.sales.reduce((n, x) => n + (x.valueMinor > 0n ? x.unrealizedMinor * x.amountMinor / x.valueMinor : 0n), 0n);
  const gainAfter = d.realizedGainMinor + saleGain - d.harvestLossMinor;
  const taxOn = (g: bigint) => roundPln(max0(g - d.deductionMinor) * 19n / 100n);
  const d38 = taxOn(gainAfter) - taxOn(d.realizedGainMinor);
  const ikeTax = d.ike.reduce((n, i) => n + (i.amountMinor > 0n ? BigInt(ikeEarlyReturn({ valueMinor: i.valueMinor, contributionsMinor: i.contributionsMinor, amountMinor: i.amountMinor, age: d.age }).taxMinor ?? '0') : 0n), 0n);
  const ikzeFlat = ikzeToScale ? 0n : roundPln(d.ikzeOutMinor / 10n);
  const inst = ikeTax + ikzeFlat;
  const gross = -d.ikzeTopUpMinor + d.ikzeOutMinor + d.ike.reduce((n, i) => n + i.amountMinor, 0n) + d.sales.reduce((n, x) => n + x.amountMinor, 0n) + d.harvestValueMinor;
  const refundAfter = d.refundMinor - d37, pit38After = max0(d.pit38Minor + d38);
  const balanceBefore = d.refundMinor - d.pit38Minor, balanceAfter = refundAfter - pit38After - inst;
  // Pieniądze: wypłacone/sprzedane brutto − dopłata do IKZE − zmiana podatków (dodatnia = płacisz więcej).
  const withdrawnMinor = d.ikzeOutMinor + d.ike.reduce((n, i) => n + i.amountMinor, 0n) + d.sales.reduce((n, x) => n + x.amountMinor, 0n) + d.harvestValueMinor;
  const taxChangeMinor = balanceBefore - balanceAfter;
  return {
    withdrawnMinor, paidInMinor: d.ikzeTopUpMinor, taxChangeMinor, netCashMinor: withdrawnMinor - d.ikzeTopUpMinor - taxChangeMinor,
    d37, d38, inst, scaleDelta, childLimitCrossed, childLossMinor,
    before: { refund: d.refundMinor, pit38: d.pit38Minor, inst: 0n, balance: balanceBefore },
    after: { refund: refundAfter, pit38: pit38After, inst, balance: balanceAfter },
    cashMinor: gross - inst - max0(d37) - max0(d38),
    baseAfterMinor: d.joint && d.pairBaseMinor !== null ? max0(d.pairBaseMinor + scaleDelta) : max0(d.baseMinor + scaleDelta)
  };
}

export type HintKind = 'INFO' | 'WARN' | 'SAVING';
export type AdvisorHint = { id: string; kind: HintKind; text: string };

/**
 * Podpowiedzi do podsumowania roku w trzech rodzajach: INFO — informacja bez oceny, WARN — uwaga (próg, dopłata,
 * prognozy), SAVING — coś, co obniża podatek. Tylko z danych, które doradca już policzył.
 */
export function advisorHints(input: {
  people: Array<{ id: string; name: string; baseMinor: bigint | null; taxMinor: bigint | null }>;
  /** Podatek należny gospodarstwa z PIT-37/36 (przy rozliczeniu wspólnym — wspólny) i suma PIT-38 — do 1,5% na OPP. */
  householdTaxMinor: bigint; pit38Minor: bigint | null;
  /** Dzisiejsza data (czas polski) — podpowiedzi „wpłać przed końcem roku” tylko dla bieżącego roku. */
  today: string; paymentDeadline: string;
  mode: 'JOINT' | 'INDIVIDUAL'; separateMinor: bigint | null; jointMinor: bigint | null; refundMinor: bigint | null;
  forecasts: number; investors: number; lossDeductionMinor: bigint; ikzeDeductionMinor: bigint; year: number;
  thresholdMinor: bigint; freeAmountMinor: bigint; formatZl: (minor: bigint) => string;
}): AdvisorHint[] {
  const out: AdvisorHint[] = [];
  const zl = input.formatZl;
  const current = Number(input.today.slice(0, 4)) === input.year;
  if (input.forecasts > 0) out.push({ id: 'forecast', kind: 'WARN', text: `Wynik opiera się na prognozach (${input.forecasts}) — zmieni się po wpisaniu PIT-11.` });
  if (input.refundMinor !== null && input.refundMinor < 0n) out.push({ id: 'payment', kind: 'WARN', text: `Dopłata ${zl(-input.refundMinor)} — zapłać ją do ${new Date(`${input.paymentDeadline}T00:00:00`).toLocaleDateString('pl-PL')}, razem ze złożeniem zeznania.` });
  // Progi liczymy dla osoby; przy rozliczeniu wspólnym decyduje połowa dochodu pary, więc te podpowiedzi pomijamy.
  for (const p of input.mode === 'JOINT' ? [] : input.people) {
    if (p.baseMinor === null || p.baseMinor <= 0n) continue;
    if (p.baseMinor > input.thresholdMinor) {
      out.push({ id: `threshold:${p.id}`, kind: 'WARN', text: `${p.name}: ${zl(p.baseMinor - input.thresholdMinor)} dochodu ponad ${zl(input.thresholdMinor)} jest opodatkowane stawką 32%.` });
      if (current) out.push({ id: `ikze32:${p.id}`, kind: 'SAVING', text: `${p.name}: każde 100 zł wpłacone na IKZE przed końcem roku obniża podatek o 32 zł (w granicach limitu IKZE i dochodu w drugim progu).` });
    } else if (p.baseMinor <= input.freeAmountMinor) {
      out.push({ id: `free:${p.id}`, kind: 'INFO', text: `${p.name}: podstawa opodatkowania mieści się w kwocie wolnej (${zl(input.freeAmountMinor)}) — podatek według skali wynosi 0 zł.` });
    }
  }
  if (input.people.length > 1 && input.separateMinor !== null && input.jointMinor !== null) {
    const diff = input.jointMinor - input.separateMinor;
    // Oba wyniki są liczone tylko przy wybranym rozliczeniu wspólnym (pit37Result); dodatni = zwrot, ujemny = dopłata.
    if (diff > 0n) out.push({ id: 'joint', kind: 'SAVING', text: `Wspólne rozliczenie daje ${zl(diff)} więcej niż rozliczenie osobno.` });
    else if (diff < 0n) out.push({ id: 'joint', kind: 'WARN', text: `Rozliczenie osobno dałoby ${zl(-diff)} więcej niż wspólne — sprawdź wybór w kroku 1.` });
    else out.push({ id: 'joint', kind: 'INFO', text: 'Wspólne i osobne rozliczenie dają ten sam wynik.' });
  }
  if (input.ikzeDeductionMinor > 0n) out.push({ id: 'ikze', kind: 'SAVING', text: `Wpłaty na IKZE (${zl(input.ikzeDeductionMinor)}) obniżają dochód do opodatkowania.` });
  if (input.lossDeductionMinor > 0n) out.push({ id: 'loss', kind: 'SAVING', text: `Strata z lat ubiegłych obniża dochód z PIT-38 o ${zl(input.lossDeductionMinor)}.` });
  if (input.investors > 0) out.push({ id: 'pit8c', kind: 'INFO', text: 'Porównaj PIT-38 z informacją PIT-8C od brokera (przychodzi do końca lutego).' });
  const tax = input.householdTaxMinor + (input.pit38Minor ?? 0n);
  if (tax > 0n) out.push({ id: 'opp', kind: 'INFO', text: `W zeznaniach możesz przekazać 1,5% podatku (razem ok. ${zl(tax * 15n / 1000n)}, z PIT-37 i PIT-38) wybranej organizacji pożytku publicznego — nie zmienia to dopłaty ani zwrotu.` });
  const order: Record<HintKind, number> = { WARN: 0, SAVING: 1, INFO: 2 };
  return out.sort((a, b) => order[a.kind] - order[b.kind]);
}
