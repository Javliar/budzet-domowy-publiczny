import type { AdvancedTaxState } from '@shared/taxAdvanced';
import { hasTaxRules, taxRuleYearsText } from '@shared/taxYears';

export const quantityScale = 100000000n;
export const max0 = (a: bigint) => a > 0n ? a : 0n;
export const min = (a: bigint, b: bigint) => a < b ? a : b;
export const roundPln = (v: bigint) => (max0(v) + 50n) / 100n * 100n;
export function decimalUnits(value: string): bigint {
  if (!/^\d{1,20}(\.\d{1,8})?$/.test(value)) throw new Error('Ilość lub kurs wymaga dodatniej liczby z najwyżej 8 miejscami po przecinku.');
  const [a, b = ''] = value.split('.'); return BigInt(a!) * quantityScale + BigInt(b.padEnd(8, '0'));
}
const converted = (minor: bigint, rate: string) => (minor * decimalUnits(rate) + quantityScale / 2n) / quantityScale;
export type CapitalTrade = { id: string; accountId: string; instrumentId: string; label: string; type: string; side: string; quantity: string; priceMinor: string; commissionMinor: string; taxMinor: string; currency: string; executedOn: string; fingerprint?: string };
export type CapitalAccount = { id: string; name: string; ownerId: string | null; taxTreatment: string };
type Lot = { tradeId: string; accountId: string; instrumentId: string; quantity: bigint; cost: bigint; date: string };

/** Read-only tax ledger. Cash transfers, average prices and position P/L never enter this engine. */
export function calculateCapital(year: number, personId: string, accounts: CapitalAccount[], trades: CapitalTrade[], state: AdvancedTaxState) {
  const errors: string[] = [], warnings: string[] = [];
  if (!hasTaxRules(year) || state.year !== year) errors.push('Brak pakietu PIT-38 dla wybranego roku.');
  const confirmed = state.capitalConfirmations.find(c => c.personId === personId);
  if (!confirmed?.complete || !confirmed.noOther) errors.push('Potwierdź pełny rok, wszystkie rachunki tej osoby i brak nieobsługiwanych przychodów kapitałowych.');
  // Blokuje tylko rachunek z transakcjami, któremu brakuje właściciela lub rodzaju — nieużywane rachunki nie mają znaczenia.
  const undetermined = accounts.filter(a => (a.taxTreatment === 'UNKNOWN' || !a.ownerId) && trades.some(t => t.accountId === a.id));
  if (undetermined.length) errors.push(`Przypisz właściciela i rodzaj podatkowy rachunków z transakcjami: ${undetermined.map(a => a.name).join(', ')}.`);
  const relevant = new Map(accounts.filter(a => a.ownerId === personId && a.taxTreatment === 'STANDARD').map(a => [a.id, a]));
  // Rachunki z kwotami roku wpisanymi ręcznie (PIT-8C): bez wyliczenia z transakcji i bez wymogu pełnej historii.
  const overrides = (state.accountYearOverrides ?? []).filter(o => o.year === year && relevant.has(o.accountId));
  const overridden = new Set(overrides.map(o => o.accountId));
  for (const a of relevant.values()) {
    if (overridden.has(a.id)) continue;
    const e = state.accounts.find(s => s.accountId === a.id);
    if (!e?.complete || !e.fifoConfirmed || !e.noCorporateActions || !e.supportedInstruments) errors.push(`${a.name}: potwierdź pełną historię, zasadność FIFO, zakres instrumentów oraz brak transferów papierów, splitów i innych zdarzeń wymagających korekty.`);
  }
  const evidence = new Map(state.trades.map(e => [e.tradeId, e]));
  // Instrumenty wyłączone przez użytkownika (rozlicza je osobno) nie wchodzą do wyliczenia — z ostrzeżeniem.
  const excluded = (state.excludedInstruments ?? []).filter(x => relevant.has(x.accountId));
  for (const x of excluded) warnings.push(`${x.label || x.instrumentId}: wyłączono z wyliczenia PIT-38 — rozlicz tę sprzedaż osobno (np. z PIT-8C), inaczej podatek będzie zaniżony.`);
  const selected = trades.filter(t => relevant.has(t.accountId) && !overridden.has(t.accountId) && t.executedOn <= `${year}-12-31` && !excluded.some(x => x.accountId === t.accountId && x.instrumentId === t.instrumentId));
  const lots = new Map<string, Lot[]>();
  const sales: Array<{ id: string; accountId: string; date: string; label: string; revenueMinor: string; costMinor: string; gainMinor: string; matches: Array<{ tradeId: string; quantityUnits: string; costMinor: string }> }> = [];
  const sameOrder = new Set<string>();
  let revenue = 0n, costs = 0n;
  // Wynik sprzedaży w każdym roku historii (do wyliczenia strat z lat ubiegłych).
  const yearly = new Map<number, { revenue: bigint; costs: bigint; sales: number }>();
  for (const t of [...selected].sort((a, b) => (evidence.get(a.id)?.taxDate ?? a.executedOn).localeCompare(evidence.get(b.id)?.taxDate ?? b.executedOn) || (evidence.get(a.id)?.sequence ?? 0) - (evidence.get(b.id)?.sequence ?? 0) || a.id.localeCompare(b.id))) {
    const e = evidence.get(t.id);
    if (!e?.confirmed) { errors.push(`${t.label} (${t.executedOn}): potwierdź datę podatkową, kolejność, prowizję i kursy z dokumentów.`); continue; }
    if (e.taxDate > new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Warsaw' }) || e.feeDate > new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Warsaw' })) { errors.push(`${t.label}: przyszła operacja nie może być potwierdzoną historią.`); continue; }
    if (e.taxDate > `${year}-12-31`) continue;
    const orderKey = `${t.accountId}:${t.instrumentId}:${e.taxDate}:${e.sequence}`;
    if (sameOrder.has(orderKey)) errors.push(`${t.label}: niejednoznaczna kolejność operacji tego samego dnia.`); sameOrder.add(orderKey);
    if (!['STOCK', 'ETF'].includes(t.type) || !['BUY', 'SELL'].includes(t.side) || BigInt(t.taxMinor) !== 0n) { errors.push(`${t.label}: instrument lub potrącony podatek wymaga osobnej kwalifikacji.`); continue; }
    if (e.taxDate < t.executedOn || e.feeDate > `${year}-12-31`) { errors.push(`${t.label}: daty rozliczenia wymagają weryfikacji.`); continue; }
    if (t.currency === 'PLN' ? e.rate !== '1' || e.feeRate !== '1' : e.rateDate >= e.taxDate || e.feeRateDate >= e.feeDate || (Date.parse(e.taxDate) - Date.parse(e.rateDate)) / 86400000 > 10 || (Date.parse(e.feeDate) - Date.parse(e.feeRateDate)) / 86400000 > 10) { errors.push(`${t.label}: kurs musi pochodzić z ostatniego wcześniejszego dnia notowania NBP (dla PLN: 1).`); continue; }
    let q: bigint;
    try { q = decimalUnits(t.quantity); } catch { errors.push(`${t.label}: nieobsługiwana precyzja ilości.`); continue; }
    if (q <= 0n || BigInt(t.priceMinor) < 0n || BigInt(t.commissionMinor) < 0n) { errors.push(`${t.label}: nieprawidłowa ilość, cena lub prowizja.`); continue; }
    const gross = converted(BigInt(e.grossMinor), e.rate);
    const fee = converted(BigInt(t.commissionMinor), e.feeRate);
    const key = `${t.accountId}:${t.instrumentId}`;
    const queue = lots.get(key) ?? []; lots.set(key, queue);
    if (t.side === 'BUY') { queue.push({ tradeId: t.id, accountId: t.accountId, instrumentId: t.instrumentId, quantity: q, cost: gross + fee, date: e.taxDate }); continue; }
    const matched: typeof sales[number]['matches'] = [];
    let left = q, purchase = 0n;
    while (left > 0n && queue.length) {
      const lot = queue[0]!, take = min(left, lot.quantity);
      const cost = take === lot.quantity ? lot.cost : lot.cost * take / lot.quantity;
      matched.push({ tradeId: lot.tradeId, quantityUnits: String(take), costMinor: String(cost) });
      purchase += cost; lot.cost -= cost; lot.quantity -= take; left -= take;
      if (!lot.quantity) queue.shift();
    }
    if (left) errors.push(`${t.label}: sprzedaż przewyższa udokumentowane zakupy. Brakujące partie blokują rozliczenie.`);
    { const y = Number(e.taxDate.slice(0, 4)), row = yearly.get(y) ?? { revenue: 0n, costs: 0n, sales: 0 }; row.revenue += gross; row.costs += purchase + fee; row.sales += 1; yearly.set(y, row); }
    if (e.taxDate.slice(0, 4) === String(year)) {
      revenue += gross; costs += purchase + fee;
      sales.push({ id: t.id, accountId: t.accountId, date: e.taxDate, label: t.label, revenueMinor: String(gross), costMinor: String(purchase + fee), gainMinor: String(gross - purchase - fee), matches: matched });
    }
  }
  for (const o of overrides) {
    revenue += BigInt(o.revenueMinor); costs += BigInt(o.costsMinor);
    sales.push({ id: `override:${o.accountId}`, accountId: o.accountId, date: `${year}-12-31`, label: `${relevant.get(o.accountId)?.name ?? o.accountId}: kwoty roku wpisane ręcznie${o.note ? ` (${o.note})` : ''}`, revenueMinor: o.revenueMinor, costMinor: o.costsMinor, gainMinor: String(BigInt(o.revenueMinor) - BigInt(o.costsMinor)), matches: [] });
    warnings.push(`${relevant.get(o.accountId)?.name ?? o.accountId}: użyto kwot wpisanych ręcznie (np. z PIT-8C) zamiast wyliczenia z transakcji.`);
  }
  const gain = revenue - costs;
  let deduction = 0n;
  const lossUses = state.losses.filter(l => l.personId === personId).sort((a, b) => a.year - b.year || a.id.localeCompare(b.id)).map(l => {
    const original = BigInt(l.originalMinor), used = BigInt(l.usedBeforeMinor), requested = BigInt(l.requestedMinor);
    const cap = l.method === 'ONCE' && !l.onceUsed ? min(500000000n, original - used) : min(original / 2n, original - used);
    if (!l.confirmed || l.year >= year || l.year < year - 5 || (l.method === 'ONCE' && l.onceUsed) || requested > cap) errors.push(`Strata ${l.year}: sprawdź dokument, pięcioletni termin, wcześniejsze odliczenia i limit metody.`);
    const applied = min(min(requested, max0(cap)), max0(gain - deduction)); deduction += applied;
    return { id: l.id, year: l.year, appliedMinor: String(applied), remainingMinor: String(max0(original - used - applied)) };
  });
  const base = roundPln(max0(gain - deduction));
  warnings.push('Szacunek sprzedaży akcji i ETF, nie pełny formularz PIT-38. Dywidendy zagraniczne z raportów XTB liczone są osobno; krypto, pochodne, fundusze i inne przychody kapitałowe wymagają odrębnego rozliczenia.');
  warnings.push('Odliczenia strat są symulacją dla tego roku. Zapis scenariusza nie zużywa straty ani nie składa zeznania. Po rozliczeniu zaktualizuj wcześniejsze wykorzystanie.');
  if (max0(gain) > 100000000n) warnings.push('Dochód kapitałowy przekracza próg wymagający sprawdzenia daniny solidarnościowej. Nie jest ona uwzględniona w tej kwocie PIT-38; sprawdź także inne dochody.');
  return { engineVersion: `capital-${year}-v1`, personId, year, status: errors.length ? 'INCOMPLETE' as const : 'ESTIMATE' as const, errors: [...new Set(errors)], warnings,
    yearlyGains: [...yearly.entries()].sort((a, b) => a[0] - b[0]).map(([y, v]) => ({ year: y, gainMinor: String(v.revenue - v.costs), sales: v.sales })),
    revenueMinor: String(revenue), costsMinor: String(costs), gainMinor: String(gain), deductionMinor: String(deduction), baseMinor: String(base),
    taxMinor: errors.length ? null : String(roundPln(base * 19n / 100n)), lossUses, sales,
    openLots: [...lots.values()].flat().map(l => ({ ...l, quantity: String(l.quantity), cost: String(l.cost) })) };
}

/**
 * Straty z lat ubiegłych wyliczone z historii transakcji (PIT-38, akcje i ETF).
 * Strata roku Y może pomniejszać dochód w 5 kolejnych latach, najwyżej o 50% pierwotnej kwoty rocznie.
 * Zakładamy, że w latach pośrednich odliczono tyle, ile się dało (najwyżej 50% straty i nie więcej niż dochód roku),
 * starsze straty najpierw. Wynik to propozycja do sprawdzenia z własnymi zeznaniami.
 */
export function suggestLossCarryforward(yearlyGains: Array<{ year: number; gainMinor: string }>, year: number) {
  const gainOf = new Map(yearlyGains.map(g => [g.year, BigInt(g.gainMinor)]));
  // Symulujemy całą historię: strata starsza niż 5 lat już wygasła, ale wcześniej mogła zająć dochód lat pośrednich.
  const all = yearlyGains.filter(g => g.year < year && BigInt(g.gainMinor) < 0n).sort((a, b) => a.year - b.year).map(g => ({ year: g.year, original: -BigInt(g.gainMinor), used: 0n }));
  const losses = all.filter(l => l.year >= year - 5);
  const first = Math.min(year, ...yearlyGains.map(g => g.year));
  for (let z = first; z < year; z++) {
    let room = max0(gainOf.get(z) ?? 0n);
    for (const l of all) {
      if (l.year >= z || z > l.year + 5 || room <= 0n) continue;
      const take = min(room, min(l.original / 2n, l.original - l.used));
      l.used += take; room -= take;
    }
  }
  return losses.map(l => ({ year: l.year, originalMinor: String(l.original), usedBeforeMinor: String(l.used), requestedMinor: String(min(l.original / 2n, max0(l.original - l.used))) }))
    .filter(l => BigInt(l.requestedMinor) > 0n);
}

export type CapitalBlocker = { code: string; title: string; fix: string; step: 1 | 2; items: string[] };
/** Grupuje komunikaty silnika PIT-38 w kilka zrozumiałych przyczyn z podpowiedzią, co zrobić. */
export function groupCapitalErrors(errors: string[]): CapitalBlocker[] {
  const groups: Array<CapitalBlocker & { match: (e: string) => boolean }> = [
    { code: 'SCOPE', title: 'Nie zaznaczono zakresu PIT-38', fix: 'Zaznacz oba pola w „Zakres PIT-38” (pełna historia i brak innych przychodów kapitałowych).', step: 2, items: [], match: e => e.startsWith('Potwierdź pełny rok') },
    { code: 'OWNERS', title: 'Rachunek bez właściciela lub rodzaju', fix: 'W kroku 1 przypisz właściciela i rodzaj (zwykły, IKE, IKZE).', step: 1, items: [], match: e => e.startsWith('Przypisz właściciela') },
    { code: 'ACCOUNT', title: 'Niepotwierdzone warunki rachunku', fix: 'Kliknij „Historia i warunki” przy rachunku i zaznacz cztery pola o historii.', step: 2, items: [], match: e => e.includes('potwierdź pełną historię, zasadność FIFO') },
    { code: 'TRADES', title: 'Transakcje bez potwierdzonych dat i kursów', fix: 'Kliknij „Przygotuj transakcje z importu” — uzupełnimy daty i kursy NBP wszystkich transakcji jednym potwierdzeniem.', step: 2, items: [], match: e => e.includes('potwierdź datę podatkową') || e.includes('kurs musi pochodzić') || e.includes('daty rozliczenia wymagają') || e.includes('niejednoznaczna kolejność') },
    { code: 'INSTRUMENT', title: 'Instrument innego typu niż akcje lub ETF', fix: 'Jeśli to akcja lub ETF, zmień typ instrumentu w Portfelu. Fundusze, krypto i CFD rozlicz osobno.', step: 2, items: [], match: e => e.includes('instrument lub potrącony podatek') },
    { code: 'LOTS', title: 'Sprzedaż bez udokumentowanego zakupu', fix: 'Brakuje wcześniejszej historii zakupów — zaimportuj starsze raporty brokera (cała historia od pierwszego zakupu).', step: 2, items: [], match: e => e.includes('przewyższa udokumentowane zakupy') },
    { code: 'LOSSES', title: 'Strata z lat ubiegłych do sprawdzenia', fix: 'Otwórz stratę i sprawdź kwoty, limit oraz pięcioletni termin.', step: 2, items: [], match: e => e.startsWith('Strata ') },
    { code: 'PERSON', title: 'Dane osoby', fix: 'Uzupełnij datę urodzenia i polską rezydencję w ścieżce PIT (krok 1).', step: 1, items: [], match: e => e.includes('rezydencji i pełnoletniego') },
    { code: 'YEAR', title: 'Brak reguł dla wybranego roku', fix: `PIT-38 liczymy za ${taxRuleYearsText}.`, step: 2, items: [], match: e => e.startsWith('Brak pakietu PIT-38') }
  ];
  const other: CapitalBlocker = { code: 'OTHER', title: 'Inne', fix: 'Szczegóły w „Braki, ograniczenia i uzasadnienie”.', step: 2, items: [] };
  for (const e of new Set(errors)) {
    const g = groups.find(x => x.match(e));
    const item = e.includes(':') && !e.startsWith('Potwierdź pełny rok') && !e.startsWith('Przypisz właściciela') ? e.split(':')[0]! : e;
    (g ?? other).items.push(g?.code === 'OWNERS' ? e.replace(/^.*: /, '').replace(/\.$/, '') : item);
  }
  return [...groups, other].filter(g => g.items.length).map(({ code, title, fix, step, items }) => ({ code, title, fix, step, items: [...new Set(items)] }));
}
