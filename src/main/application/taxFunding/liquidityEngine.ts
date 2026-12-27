import { fundingPlanInput, type FundingPlanInput, type FundingSource } from '@shared/taxPlanning';

/** Planning only. No repository writes or real orders. All sale/withdrawal taxes are explicit assumptions. */
export function projectLiquidity(raw: FundingPlanInput, sources: FundingSource[]) {
  const input = fundingPlanInput.parse(raw);
  const byId = new Map(sources.map(s => [s.id, s]));
  let initial = 0n;
  for (const id of input.initialCashSourceIds) {
    const source = byId.get(id);
    if (!source || source.kind !== 'CASH' || source.valueMinor === null) throw new Error('Wybrane źródło początkowej gotówki jest niedostępne. Odśwież listę rachunków.');
    initial += BigInt(source.valueMinor);
  }
  const used = new Map<string, bigint>();
  const warnings = new Set<string>(['Plan używa dzisiejszych wycen i ręcznych założeń. Nie jest prognozą kursów ani dyspozycją wypłaty.', 'Podatki i opłaty operacji są kwotami zadeklarowanymi przez użytkownika, nie automatycznym rozliczeniem PIT-38 ani IKE.']);
  warnings.add('Przy zdarzeniach tego samego dnia ostrożnie zakładamy płatności przed nowymi wpływami — nie znamy godzin rozliczenia.');
  type Event = { date: string; label: string; amount: bigint; taxReserve: bigint; rank: number };
  const events: Event[] = [];
  let fees = 0n, withheld = 0n, laterTaxes = 0n, gross = 0n, expenses = 0n;
  for (const event of input.events) {
    const amount = BigInt(event.amountMinor);
    if (event.kind === 'SOURCE') {
      if (!event.assumptionsConfirmed) throw new Error(`Potwierdź kwoty netto, opłaty i podatki operacji „${event.label}”.`);
      const source = byId.get(event.sourceId!);
      if (!source || source.kind === 'CASH' || source.valueMinor === null) throw new Error(`Źródło operacji „${event.label}” jest niedostępne albo już stanowi początkową gotówkę.`);
      const total = (used.get(source.id) ?? 0n) + amount;
      if (total > BigInt(source.valueMinor)) throw new Error(`Operacje przekraczają bieżącą wartość źródła „${source.label}”. Nie można wielokrotnie wykorzystać tych samych środków.`);
      used.set(source.id, total);
      source.warnings.forEach(w => warnings.add(w));
      const fee = BigInt(event.feesMinor), tax = BigInt(event.withheldTaxMinor), future = BigInt(event.taxLaterMinor);
      fees += fee; withheld += tax; laterTaxes += future; gross += amount;
      events.push({ date: event.date, label: event.label, amount: amount - fee - tax, taxReserve: future, rank: 2 });
      if (future > 0n) events.push({ date: event.taxDueOn!, label: `Podatek: ${event.label}`, amount: -future, taxReserve: -future, rank: 0 });
    } else if (event.kind === 'EXPENSE') {
      expenses += amount; events.push({ date: event.date, label: event.label, amount: -amount, taxReserve: 0n, rank: 1 });
    } else events.push({ date: event.date, label: event.label, amount, taxReserve: 0n, rank: 2 });
  }
  const cursor = new Date(`${input.from.slice(0, 7)}-01T00:00:00Z`);
  while (cursor.toISOString().slice(0, 10) <= input.to) {
    const date = `${cursor.toISOString().slice(0, 7)}-${String(input.surplusDay).padStart(2, '0')}`;
    if (date >= input.from && date <= input.to && BigInt(input.monthlySurplusMinor) > 0n) events.push({ date, label: 'Zakładana miesięczna nadwyżka', amount: BigInt(input.monthlySurplusMinor), taxReserve: 0n, rank: 2 });
    cursor.setUTCMonth(cursor.getUTCMonth() + 1);
  }
  // Conservative same-day ordering: payments can precede incoming money.
  events.sort((a, b) => a.date.localeCompare(b.date) || a.rank - b.rank || a.label.localeCompare(b.label));
  const reserve = BigInt(input.reserveMinor);
  let cash = initial, taxReserve = 0n, minAvailable = initial - reserve;
  const timeline = [{ date: input.from, label: 'Gotówka początkowa', cashMinor: String(cash), taxReserveMinor: '0', availableMinor: String(cash - reserve) }];
  const deficitDates = new Set<string>();
  if (minAvailable < 0n) deficitDates.add(input.from);
  for (const event of events.filter(e => e.date <= input.to)) {
    cash += event.amount; taxReserve += event.taxReserve;
    const available = cash - reserve - taxReserve;
    if (available < minAvailable) minAvailable = available;
    if (available < 0n) deficitDates.add(event.date);
    timeline.push({ date: event.date, label: event.label, cashMinor: String(cash), taxReserveMinor: String(taxReserve), availableMinor: String(available) });
  }
  if (events.some(e => e.date > input.to)) warnings.add('Część podatku przypada po końcu planu; nadal jest zarezerwowana i nie stanowi gotówki do wydania.');
  return {
    status: 'ESTIMATE' as const, engineVersion: 'liquidity-v1', initialCashMinor: String(initial),
    endingCashMinor: String(cash), endingAvailableMinor: String(cash - reserve - taxReserve), taxOutstandingMinor: String(taxReserve),
    minAvailableMinor: String(minAvailable), deficitDays: deficitDates.size, feesMinor: String(fees), taxTotalMinor: String(withheld + laterTaxes),
    grossReceiptsMinor: String(gross), expensesMinor: String(expenses), remainingSourceValueMinor: String(sources.filter(s => s.kind !== 'CASH' && s.valueMinor !== null).reduce((n, s) => n + BigInt(s.valueMinor!) - (used.get(s.id) ?? 0n), 0n)),
    warnings: [...warnings], timeline
  };
}
