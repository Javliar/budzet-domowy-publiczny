import { describe, expect, it } from 'vitest';
import { defaultOkiGroup, emptyOkiAmounts, okiCashGroup, okiRateForYear, okiRateFromReference, okiSameDayDeposits, okiYearParams, splitByGroups } from './okiRules';
import { okiAssetTax } from './accountTaxRules';

const params = (over: object) => okiYearParams.parse(over);

describe('OKI — stawka po 2027 r. (art. 25)', () => {
  it('19% stopy NBP, w dół do 0,01%, najmniej 0,1%', () => {
    expect(okiRateFromReference(400)).toBe(76);
    expect(okiRateFromReference(425)).toBe(80); // 0,8075% → 0,80%
    expect(okiRateFromReference(10)).toBe(10);
    expect(okiRateFromReference(0)).toBe(10);
  });
  it('2027 z ustawy; późniejszy rok bez danych nie ma stawki', () => {
    expect(okiRateForYear(2027, params({ officialRateBps: 50 }))).toEqual({ rateBps: 85, source: 'ACT', warning: null });
    const unknown = okiRateForYear(2028, null);
    expect(unknown).toMatchObject({ rateBps: null, source: 'UNKNOWN' });
    expect(unknown.warning).toContain('31 października 2027');
  });
  it('stawka z Monitora ma pierwszeństwo, a niezgodność ze stopą NBP daje ostrzeżenie', () => {
    expect(okiRateForYear(2028, params({ referenceRateBps: 400 }))).toMatchObject({ rateBps: 76, source: 'REFERENCE' });
    expect(okiRateForYear(2028, params({ referenceRateBps: 400, officialRateBps: 76 }))).toEqual({ rateBps: 76, source: 'OFFICIAL', warning: null });
    expect(okiRateForYear(2028, params({ referenceRateBps: 400, officialRateBps: 80 })).warning).toContain('nie zgadza się');
  });
  it('odrzuca kwotę wolną oszczędnościową wyższą od łącznej', () => {
    expect(okiYearParams.safeParse({ exemptionMinor: '100', savingsExemptionMinor: '200' }).success).toBe(false);
  });
});

describe('OKI — kwota wolna według aktywów (art. 26)', () => {
  it('aktywa bez zwolnienia są opodatkowane od pierwszej złotówki', () => {
    const r = okiAssetTax({ year: 2027, averageInvestMinor: 3_000_000n, averageExcludedMinor: 5_000_000n });
    expect(r).toMatchObject({ exemptUsedMinor: '3000000', taxableMinor: '5000000', taxMinor: '42500' });
  });
  it('podwyższone kwoty wolne z parametru', () => {
    expect(okiAssetTax({ year: 2030, averageInvestMinor: 11_000_000n, rateBps: 80, exemptionMinor: 11_000_000n }).taxMinor).toBe('0');
  });
  it('akcje według kraju spółki, a nie giełdy', () => {
    const stock = (ticker: string, isin: string | null) => defaultOkiGroup({ type: 'STOCK', ticker, isin, accountType: 'INVESTMENT' });
    expect(stock('KGH.WA', 'PLKGHM000017')).toBe('QUALIFIED');
    expect(stock('CEZ.PL', 'CZ0005112300')).toBe('EXCLUDED');
    expect(stock('PKO.PL', null)).toBe('QUALIFIED');
    expect(stock('AAPL.US', null)).toBe('EXCLUDED');
  });
  it('ETF bez wskazania użytkownika jest nieustalony, a na koncie obligacyjnym aktywa są oszczędnościowe', () => {
    expect(defaultOkiGroup({ type: 'ETF', ticker: 'ETFBW20TR.PL', isin: 'PLBETF000001', accountType: 'INVESTMENT' })).toBe('UNKNOWN');
    expect(defaultOkiGroup({ type: 'BOND_MARKET', ticker: 'EDO', accountType: 'BOND' })).toBe('SAVINGS');
  });
  it('gotówka: złote zależnie od konta, waluta obca bez kwoty wolnej', () => {
    expect([okiCashGroup('PLN', 'INVESTMENT'), okiCashGroup('PLN', 'SAVINGS'), okiCashGroup('EUR', 'SAVINGS')]).toEqual(['QUALIFIED', 'SAVINGS', 'EXCLUDED']);
  });
  it('podział na grupy zachowuje sumę', () => {
    const out = splitByGroups(100n, { ...emptyOkiAmounts(), QUALIFIED: 1n, EXCLUDED: 1n, SAVINGS: 1n });
    expect(Object.values(out).reduce((a, b) => a + b, 0n)).toBe(100n);
    expect(splitByGroups(50n, emptyOkiAmounts()).UNKNOWN).toBe(50n);
  });
});

describe('OKI — wpłaty wypłacone tego samego dnia (art. 23 ust. 4)', () => {
  it('same wpłaty nic nie dodają; przy wypłacie dolicza się część wspólną', () => {
    expect(okiSameDayDeposits([{ day: 'a', amountMinor: 500n }])).toBe(0n);
    expect(okiSameDayDeposits([{ day: 'a', amountMinor: 500n }, { day: 'a', amountMinor: -200n }])).toBe(200n);
    expect(okiSameDayDeposits([{ day: 'a', amountMinor: 300n }, { day: 'a', amountMinor: 200n }, { day: 'a', amountMinor: -900n }, { day: 'b', amountMinor: -100n }])).toBe(500n);
  });
});
