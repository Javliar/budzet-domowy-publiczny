import type { AccountTaxEvidence } from '@shared/taxAdvanced';
import { max0, roundPln } from './capitalEngine';

export function ageOn(birth: string, day: string) {
  return Number(day.slice(0, 4)) - Number(birth.slice(0, 4)) - (day.slice(5) < birth.slice(5) ? 1 : 0);
}
/** Basis is the statutory remaining basis confirmed against the institution's records, not net deposits from the portfolio. */
export function pensionWithdrawal(input: { treatment: string; mode: 'RETURN' | 'PARTIAL' | 'RETIREMENT' | 'TRANSFER'; valueMinor: string; amountMinor: string; on: string; birthDate: string | null; evidence: AccountTaxEvidence }) {
  const e = input.evidence, errors: string[] = [];
  const value = BigInt(input.valueMinor), amount = BigInt(input.amountMinor), fee = BigInt(e.feesMinor);
  if (!e.pensionHistoryConfirmed || !e.institutionTermsConfirmed || !e.noPpeTransfers) errors.push('Potwierdź pełną historię wpłat, wcześniejszych zwrotów i transferów, pozostałą podstawę oraz brak transferów z PPE. Warunki instytucji muszą być sprawdzone.');
  if (!['IKE', 'IKZE'].includes(input.treatment) || amount <= 0n || amount > value || fee > amount) errors.push('Nieprawidłowy rachunek, kwota lub opłata.');
  if (input.treatment === 'IKZE' && input.mode === 'PARTIAL') errors.push('IKZE nie obsługuje częściowego wcześniejszego zwrotu.');
  if (input.mode === 'RETURN' && amount !== value) errors.push('Pełny zwrot wymaga całej wartości rachunku.');
  if (!e.availableOn || e.availableOn < input.on) errors.push('Potwierdź datę faktycznej dostępności środków nie wcześniejszą od operacji.');
  if (input.mode === 'RETIREMENT') {
    if (!input.birthDate) errors.push('Uzupełnij datę urodzenia.');
    const age = input.birthDate ? ageOn(input.birthDate, input.on) : -1;
    const years = new Set(e.contributionYears.filter(y => y <= Number(input.on.slice(0, 4))));
    if (input.treatment === 'IKZE' ? age < 65 || years.size < 5 : !((age >= 60 || age >= 55 && e.pensionRightsConfirmed) && (years.size >= 5 || e.halfContributionsFiveYears))) errors.push('Nie potwierdzono wieku i historii wpłat wymaganych do wypłaty emerytalnej. Dla starszych roczników i szczególnych uprawnień potrzebna jest osobna weryfikacja.');
  }
  let tax = 0n, scaleIncome = 0n;
  if (input.mode !== 'TRANSFER') {
    if (input.treatment === 'IKZE') { if (input.mode === 'RETIREMENT') tax = roundPln(amount / 10n); else scaleIncome = amount; }
    else if (input.mode !== 'RETIREMENT') {
      const basis = BigInt(e.pensionBasisMinor), gain = max0(value - basis);
      tax = value ? (gain * amount * 19n + value * 5000n) / (value * 10000n) * 100n : 0n;
    }
  }
  return { status: errors.length ? 'INCOMPLETE' as const : 'ESTIMATE' as const, errors,
    grossMinor: String(amount), feesMinor: String(fee), withheldTaxMinor: errors.length ? null : String(tax),
    scaleIncomeMinor: errors.length ? null : String(scaleIncome), availableOn: e.availableOn,
    cashMinor: errors.length ? null : String(input.mode === 'TRANSFER' ? 0n : max0(amount - fee - tax)),
    warnings: ['Transfer między instytucjami nie finansuje wydatku. Kwota zwrotu IKZE powiększa dochód według skali, nie PIT-38. Ostateczne potrącenia i uprawnienia potwierdza instytucja.'] };
}

export function bondWithdrawal(input: { grossMinor: string; principalMinor: string; feeMinor: string; taxableInterestMinor: string; availableOn: string; confirmed: boolean; document: string }, valueLimit: string) {
  const gross = BigInt(input.grossMinor), principal = BigInt(input.principalMinor), fee = BigInt(input.feeMinor), interest = BigInt(input.taxableInterestMinor);
  const errors: string[] = [];
  if (!input.confirmed || !input.document.trim()) errors.push('Potwierdź list emisyjny / tabelę i kwoty na dzień wykupu.');
  if (gross > BigInt(valueLimit) || fee > gross || principal > gross || interest > max0(gross - principal)) errors.push('Kwoty wykupu są niespójne z wyceną lub kapitałem.');
  // Art. 30a(1)(2): securities interest; round the tax up to a full grosz.
  const tax = (interest * 19n + 99n) / 100n;
  if (tax + fee > gross) errors.push('Podatek i opłata przekraczają wypłatę.');
  return { errors, netMinor: errors.length ? null : String(gross - fee - tax), taxMinor: errors.length ? null : String(tax), feesMinor: String(fee), availableOn: input.availableOn,
    warnings: ['Odsetki do opodatkowania muszą uwzględniać zasady potrącenia opłaty konkretnej emisji oraz odsetki wypłacone wcześniej. Nie stosujemy jednego wzoru do wszystkich emisji.'] };
}

export type FundingCandidate = { id: string; label: string; kind: string; availableOn: string; grossMinor: string; feesMinor: string; withheldTaxMinor: string; scaleIncomeMinor: string; capitalGainMinor: string; pension: boolean };
export function rankFundingVariants(input: { targetMinor: string; reserveMinor: string; neededOn: string; candidates: FundingCandidate[]; evaluate: (items: FundingCandidate[]) => { taxLaterMinor: string | null; errors: string[] } }) {
  const target = BigInt(input.targetMinor) + BigInt(input.reserveMinor);
  const candidates = input.candidates.filter(c => c.availableOn <= input.neededOn);
  const variants = [
    { name: 'Najpierw gotówka, potem niższe koszty', score: (a: FundingCandidate, b: FundingCandidate) => Number(a.kind !== 'CASH') - Number(b.kind !== 'CASH') || (BigInt(a.feesMinor) + BigInt(a.withheldTaxMinor) < BigInt(b.feesMinor) + BigInt(b.withheldTaxMinor) ? -1 : 1) },
    { name: 'Chroń IKE i IKZE', score: (a: FundingCandidate, b: FundingCandidate) => Number(a.pension) - Number(b.pension) || a.availableOn.localeCompare(b.availableOn) },
    { name: 'Najwcześniejsza dostępność', score: (a: FundingCandidate, b: FundingCandidate) => a.availableOn.localeCompare(b.availableOn) || a.id.localeCompare(b.id) }
  ].map((policy, policyIndex) => {
    const chosen: FundingCandidate[] = []; let net = 0n, taxLater: string | null = '0', errors: string[] = [];
    const remaining = [...candidates];
    while (remaining.length) {
      let selected = 0;
      if (policyIndex === 0) {
        // Greedy marginal all-in cost per available grosz, including incremental annual tax.
        const ranked = remaining.map((c, index) => {
          const r = input.evaluate([...chosen, c]);
          const fee = BigInt(c.feesMinor) + BigInt(c.withheldTaxMinor);
          const incremental = r.taxLaterMinor === null ? null : max0(BigInt(r.taxLaterMinor) - BigInt(taxLater ?? '0'));
          return { c, index, cost: incremental === null || r.errors.length ? null : fee + incremental,
            receipt: max0(BigInt(c.grossMinor) - fee - (incremental ?? 0n)) };
        }).sort((a, b) => {
          if (a.cost === null || !a.receipt) return b.cost === null || !b.receipt ? a.c.id.localeCompare(b.c.id) : 1;
          if (b.cost === null || !b.receipt) return -1;
          const cashFirst = Number(a.c.kind !== 'CASH') - Number(b.c.kind !== 'CASH');
          if (cashFirst) return cashFirst;
          const d = a.cost * b.receipt - b.cost * a.receipt;
          return d < 0n ? -1 : d > 0n ? 1 : a.c.id.localeCompare(b.c.id);
        });
        selected = ranked[0]!.index;
      } else {
        remaining.sort(policy.score);
      }
      const c = remaining.splice(selected, 1)[0]!;
      chosen.push(c); net += BigInt(c.grossMinor) - BigInt(c.feesMinor) - BigInt(c.withheldTaxMinor);
      const evaluation = input.evaluate(chosen); taxLater = evaluation.taxLaterMinor; errors = evaluation.errors;
      if (taxLater !== null && net - BigInt(taxLater) >= target && !errors.length) break;
    }
    const available = taxLater === null ? null : net - BigInt(taxLater);
    return { name: policy.name, sources: chosen, taxLaterMinor: taxLater, netAfterTaxReserveMinor: available === null ? null : String(available),
      enough: available !== null && available >= target && !errors.length, shortfallMinor: available === null ? null : String(max0(target - available)), errors,
      warnings: ['Warianty są heurystykami, nie gwarancją globalnie najtańszego rozwiązania. Upłynniamy całe wskazane źródła, nie składamy zleceń. Rezerwa podatku zmniejsza dostępną kwotę już dziś; wydatku nie finansujemy przyszłym zwrotem podatku.'] };
  });
  return variants;
}
