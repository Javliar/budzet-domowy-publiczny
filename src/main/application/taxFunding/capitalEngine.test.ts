import { describe, it, expect } from 'vitest';
import { calculateCapital, decimalUnits, type CapitalTrade, suggestLossCarryforward, groupCapitalErrors } from './capitalEngine';
import { advancedTaxState, emptyAdvanced, defaultAccountEvidence, type AdvancedTaxState } from '@shared/taxAdvanced';
const p = '11111111-1111-4111-8111-111111111111';
const accounts = [{ id: 'a', name: 'Broker', ownerId: p, taxTreatment: 'STANDARD' }];
const trade = (id: string, side: string, quantity: string, executedOn: string): CapitalTrade => ({ id, side, quantity, executedOn, accountId: 'a', instrumentId: 'i', label: 'Akcja', type: 'STOCK', priceMinor: '10000', commissionMinor: '0', taxMinor: '0', currency: 'PLN' });
const rows = [trade('buy', 'BUY', '10', '2025-01-02'), trade('sell', 'SELL', '4', '2026-02-02')];
const state = (): AdvancedTaxState => ({ ...emptyAdvanced(2026), annualCapitalComplete: true, noOtherCapitalIncome: true, capitalConfirmations: [{ personId: p, complete: true, noOther: true }],
  accounts: [{ ...defaultAccountEvidence('a'), complete: true, fifoConfirmed: true, noCorporateActions: true, supportedInstruments: true }],
  trades: rows.map((t, i) => ({ tradeId: t.id, tradeFingerprint: null, taxDate: t.executedOn, feeDate: t.executedOn, grossMinor: i ? '60000' : '100000', rate: '1', rateDate: '2025-01-01', feeRate: '1', feeRateDate: '2025-01-01', sequence: i, confirmed: true })) });
const calc = (s = state(), ts = rows) => calculateCapital(2026, p, accounts, ts, s);

describe('PIT-38 — osobna księga podatkowa', () => {
  it('FIFO: koszt częściowej sprzedaży, prowizje i pozostała partia uzgadniają się do grosza', () => {
    const r = calc(state(), rows.map((t, i) => ({ ...t, commissionMinor: i ? '60' : '100' })));
    expect(r.errors).toEqual([]); expect(r.costsMinor).toBe('40100'); expect(r.gainMinor).toBe('19900'); expect(r.taxMinor).toBe('3800');
    expect(r.openLots[0]!.quantity).toBe('600000000'); expect(r.openLots[0]!.cost).toBe('60060');
  });
  it('używa dokładnej kwoty z rozliczenia, nie zaokrąglonej ceny razy ilość', () => {
    const s = state(); s.trades[0]!.grossMinor = '100003';
    expect(calc(s).costsMinor).toBe('40001');
  });
  it('oddzielne kursy kosztu i przychodu zmieniają podatkowy wynik względem wyniku w USD', () => {
    const s = state(); s.trades[0] = { ...s.trades[0]!, rate: '4', feeRate: '4', rateDate: '2025-01-01', feeRateDate: '2025-01-01' };
    s.trades[1] = { ...s.trades[1]!, rate: '3', feeRate: '3', rateDate: '2026-01-30', feeRateDate: '2026-01-30' };
    const r = calc(s, rows.map(t => ({ ...t, currency: 'USD' }))); expect(r.revenueMinor).toBe('180000'); expect(r.costsMinor).toBe('160000');
  });
  it('nie używa kursu z dnia operacji ani późniejszego', () => {
    const s = state(); s.trades[1]!.rateDate = '2026-02-02';
    expect(calc(s, rows.map(t => ({ ...t, currency: 'USD' }))).taxMinor).toBeNull();
  });
  it('brak zakupu, potwierdzenia albo pełnej historii blokuje wynik', () => {
    expect(calc(state(), [rows[1]!]).taxMinor).toBeNull();
    const s = state(); s.trades[0]!.confirmed = false; expect(calc(s).taxMinor).toBeNull();
    s.trades[0]!.confirmed = true; s.accounts[0]!.complete = false; expect(calc(s).taxMinor).toBeNull();
  });
  it('nie łączy kont, instrumentów ani IKE ze zwykłym rachunkiem', () => {
    expect(calc(state(), [rows[0]!, { ...rows[1]!, instrumentId: 'other' }]).taxMinor).toBeNull();
    const r = calculateCapital(2026, p, [{ ...accounts[0]!, taxTreatment: 'IKE' }], rows, state()); expect(r.sales).toEqual([]);
  });
  it('nieznany właściciel blokuje, brak danych nie staje się zerem', () => {
    expect(calculateCapital(2026, p, [{ ...accounts[0]!, ownerId: null }], rows, state()).taxMinor).toBeNull();
    expect(calc({ ...state(), capitalConfirmations: [] }).taxMinor).toBeNull();
    expect(calc({ ...state(), capitalConfirmations: [{ personId: '22222222-2222-4222-8222-222222222222', complete: true, noOther: true }] }).taxMinor).toBeNull();
  });
  it('niejednoznaczna kolejność, nieobsługiwany instrument i potrącony podatek blokują', () => {
    const ts = rows.map(t => ({ ...t, executedOn: '2026-02-02' }));
    const s = state(); s.trades.forEach(t => { t.taxDate = '2026-02-02'; t.sequence = 0; });
    expect(calc(s, ts).taxMinor).toBeNull();
    expect(calc(state(), rows.map(t => ({ ...t, type: 'CRYPTO' }))).taxMinor).toBeNull();
    expect(calc(state(), rows.map(t => ({ ...t, taxMinor: '1' }))).taxMinor).toBeNull();
  });
  it('odliczenie nie przekracza dochodu, 50% straty ani pozostałej kwoty', () => {
    const s = state(); s.losses = [{ id: '22222222-2222-4222-8222-222222222222', personId: p, year: 2025, originalMinor: '100000', usedBeforeMinor: '20000', requestedMinor: '50000', method: 'HALF', onceUsed: false, confirmed: true }];
    const r = calc(s); expect(r.deductionMinor).toBe('20000'); expect(r.taxMinor).toBe('0'); expect(r.lossUses[0]!.remainingMinor).toBe('60000');
    s.losses[0]!.requestedMinor = '50001'; expect(calc(s).taxMinor).toBeNull();
  });
  it('odrzuca wygasłą, ponownie jednorazową i zdublowaną stratę', () => {
    const s = state(); const l = { id: '22222222-2222-4222-8222-222222222222', personId: p, year: 2020, originalMinor: '100000', usedBeforeMinor: '0', requestedMinor: '1', method: 'ONCE' as const, onceUsed: true, confirmed: true };
    s.losses = [l]; expect(calc(s).taxMinor).toBeNull();
    s.losses = [{ ...l, year: 2025, onceUsed: false }, { ...l, id: '33333333-3333-4333-8333-333333333333', year: 2025 }];
    expect(advancedTaxState.safeParse(s).success).toBe(false);
  });
  it('odrzuca nieobsługiwany rok i nadmierną precyzję ilości', () => {
    expect(calculateCapital(2028, p, accounts, rows, { ...state(), year: 2028 }).taxMinor).toBeNull();
    expect(calculateCapital(2027, p, accounts, rows, state()).taxMinor).toBeNull();
    expect(() => decimalUnits('0.000000001')).toThrow(); expect(() => decimalUnits('-1')).toThrow();
  });
  it('jest czystym obliczeniem, bez zużywania partii i strat w wejściu', () => {
    const s = state(), before = JSON.stringify(s); expect(calc(s)).toEqual(calc(s)); expect(JSON.stringify(s)).toBe(before);
  });
});

describe('straty z lat ubiegłych z historii', () => {
  it('strata 2023 (10 000 zł): 2024 dochód 3 000 zł → wykorzystano 3 000, 2026 można odliczyć do 5 000 zł', () => {
    const s = suggestLossCarryforward([{ year: 2023, gainMinor: '-1000000' }, { year: 2024, gainMinor: '300000' }, { year: 2025, gainMinor: '-200000' }], 2026);
    expect(s).toEqual([
      { year: 2023, originalMinor: '1000000', usedBeforeMinor: '300000', requestedMinor: '500000' },
      { year: 2025, originalMinor: '200000', usedBeforeMinor: '0', requestedMinor: '100000' }
    ]);
  });
  it('strata starsza niż 5 lat nie jest proponowana, ale wcześniej zajmuje dochód lat pośrednich', () => {
    // Dochód 2023 i 2024 pomniejszyła strata 2020 (starsza najpierw), więc strata 2022 jest nietknięta.
    expect(suggestLossCarryforward([{ year: 2020, gainMinor: '-100000' }, { year: 2022, gainMinor: '-100000' }, { year: 2023, gainMinor: '50000' }, { year: 2024, gainMinor: '50000' }], 2026)).toEqual([
      { year: 2022, originalMinor: '100000', usedBeforeMinor: '0', requestedMinor: '50000' }
    ]);
  });
  it('w pełni wykorzystana strata nie jest proponowana', () => {
    expect(suggestLossCarryforward([{ year: 2022, gainMinor: '-100000' }, { year: 2023, gainMinor: '50000' }, { year: 2024, gainMinor: '50000' }], 2026)).toEqual([]);
  });
});

describe('przyczyny braku wyliczenia PIT-38', () => {
  it('grupuje komunikaty w zrozumiałe przyczyny z liczbą pozycji', () => {
    const g = groupCapitalErrors(['Potwierdź pełny rok, wszystkie rachunki tej osoby i brak nieobsługiwanych przychodów kapitałowych.', 'KGHM (KGH) (2026-01-02): potwierdź datę podatkową, kolejność, prowizję i kursy z dokumentów.', 'CDR (CDR) (2026-02-02): potwierdź datę podatkową, kolejność, prowizję i kursy z dokumentów.', 'Przypisz właściciela i rodzaj podatkowy rachunków z transakcjami: Stare konto.']);
    expect(g.map(x => x.code)).toEqual(['SCOPE', 'OWNERS', 'TRADES']);
    expect(g.find(x => x.code === 'TRADES')!.items).toHaveLength(2);
    expect(g.find(x => x.code === 'OWNERS')!.items).toEqual(['Stare konto']);
  });
});

describe('akcje bez zakupu w historii (bonus, podział)', () => {
  it('przydział z kosztem 0 zł domyka sprzedaż — cały przychód to dochód', () => {
    const s = state();
    const bonus = { ...trade('bonus', 'BUY', '4', '2025-06-01'), priceMinor: '0' };
    s.trades = [{ ...s.trades[1]!, sequence: 1 }, { tradeId: 'bonus', tradeFingerprint: null, taxDate: '2025-06-01', feeDate: '2025-06-01', grossMinor: '0', rate: '1', rateDate: '2025-05-30', feeRate: '1', feeRateDate: '2025-05-30', sequence: 0, confirmed: true }];
    const r = calc(s, [bonus, rows[1]!]);
    expect(r.errors).toEqual([]); expect(r.costsMinor).toBe('0'); expect(r.gainMinor).toBe('60000'); expect(r.taxMinor).toBe('11400');
  });
  it('wykluczenie instrumentu usuwa blokadę i dodaje ostrzeżenie', () => {
    const s = { ...state(), excludedInstruments: [{ accountId: 'a', instrumentId: 'i', label: 'Akcja', reason: '' }] };
    const r = calc(s, [rows[1]!]);
    expect(r.errors).toEqual([]); expect(r.sales).toEqual([]);
    expect(r.warnings.join(' ')).toContain('wyłączono z wyliczenia PIT-38');
  });
});

describe('kwoty roku wpisane ręcznie (PIT-8C)', () => {
  it('zastępują wyliczenie z transakcji rachunku i nie wymagają pełnej historii', () => {
    const s = { ...state(), accounts: [], trades: [], accountYearOverrides: [{ accountId: 'a', year: 2026, revenueMinor: '500000', costsMinor: '300000', note: 'PIT-8C' }] };
    const r = calc(s, [rows[1]!]);
    expect(r.errors).toEqual([]); expect(r.gainMinor).toBe('200000'); expect(r.taxMinor).toBe('38000');
    expect(r.sales[0]!.id).toBe('override:a');
  });
});
