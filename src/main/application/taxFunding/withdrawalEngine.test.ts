import { describe, expect, it } from 'vitest';
import { defaultAccountEvidence } from '@shared/taxAdvanced';
import { pensionWithdrawal, bondWithdrawal, rankFundingVariants, type FundingCandidate } from './withdrawalEngine';
const e = { ...defaultAccountEvidence('a'), pensionHistoryConfirmed: true, institutionTermsConfirmed: true, noPpeTransfers: true, pensionBasisMinor: '800000', contributionYears: [2020, 2021, 2022, 2023, 2024], availableOn: '2026-11-05' };
const base = { treatment: 'IKE', mode: 'RETURN' as const, valueMinor: '1000000', amountMinor: '1000000', on: '2026-11-01', birthDate: '1980-01-01', evidence: e };
describe('IKE / IKZE, obligacje i dobór finansowania', () => {
  it('IKE opodatkowuje dochód, nie cały kapitał', () => { const r = pensionWithdrawal(base); expect(r.withheldTaxMinor).toBe('38000'); expect(r.cashMinor).toBe('962000'); });
  it('częściowe IKE używa proporcji podstawy, strata nie tworzy podatku', () => {
    expect(pensionWithdrawal({ ...base, mode: 'PARTIAL', amountMinor: '500000' }).withheldTaxMinor).toBe('19000');
    expect(pensionWithdrawal({ ...base, evidence: { ...e, pensionBasisMinor: '1200000' } }).withheldTaxMinor).toBe('0');
  });
  it('nie potwierdza prawa do zwolnienia samą nazwą konta albo wiekiem', () => {
    expect(pensionWithdrawal({ ...base, mode: 'RETIREMENT' }).cashMinor).toBeNull();
    expect(pensionWithdrawal({ ...base, mode: 'RETIREMENT', birthDate: '1960-01-01', evidence: { ...e, contributionYears: [] } }).cashMinor).toBeNull();
    expect(pensionWithdrawal({ ...base, mode: 'RETIREMENT', birthDate: '1960-01-01' }).withheldTaxMinor).toBe('0');
  });
  it('IKZE: zwrot trafia na skalę, częściowy zwrot zablokowany', () => {
    const r = pensionWithdrawal({ ...base, treatment: 'IKZE' }); expect(r.scaleIncomeMinor).toBe('1000000'); expect(r.withheldTaxMinor).toBe('0');
    expect(pensionWithdrawal({ ...base, treatment: 'IKZE', mode: 'PARTIAL', amountMinor: '500000' }).cashMinor).toBeNull();
  });
  it('IKZE emerytalne wymaga 65 lat i 5 różnych lat wpłat; pobiera 10% całej kwoty', () => {
    expect(pensionWithdrawal({ ...base, treatment: 'IKZE', mode: 'RETIREMENT', birthDate: '1961-11-02' }).cashMinor).toBeNull();
    expect(pensionWithdrawal({ ...base, treatment: 'IKZE', mode: 'RETIREMENT', birthDate: '1961-11-01' }).withheldTaxMinor).toBe('100000');
    expect(pensionWithdrawal({ ...base, treatment: 'IKZE', mode: 'RETIREMENT', birthDate: '1960-01-01', evidence: { ...e, contributionYears: [2020, 2020, 2020, 2020, 2020] } }).cashMinor).toBeNull();
  });
  it('transfer nie daje gotówki, brak historii/PPE blokuje wycenę', () => {
    expect(pensionWithdrawal({ ...base, mode: 'TRANSFER' }).cashMinor).toBe('0');
    expect(pensionWithdrawal({ ...base, evidence: { ...e, noPpeTransfers: false } }).cashMinor).toBeNull();
    expect(pensionWithdrawal({ ...base, amountMinor: '1000001' }).cashMinor).toBeNull();
  });
  it('obligacje używają udokumentowanej podstawy i zaokrąglenia podatku do grosza w górę', () => {
    const terms = { grossMinor: '110001', principalMinor: '100000', feeMinor: '2000', taxableInterestMinor: '8001', availableOn: '2026-11-05', confirmed: true, document: 'List emisji / tabela' };
    expect(bondWithdrawal(terms, '110001').taxMinor).toBe('1521'); expect(bondWithdrawal(terms, '110001').netMinor).toBe('106480');
    expect(bondWithdrawal({ ...terms, confirmed: false }, '110001').netMinor).toBeNull();
    expect(bondWithdrawal({ ...terms, taxableInterestMinor: '10002' }, '110001').netMinor).toBeNull();
  });
  const c = (id: string, patch = {}): FundingCandidate => ({ id, label: id, kind: 'CASH', availableOn: '2026-11-01', grossMinor: '100000', feesMinor: '0', withheldTaxMinor: '0', scaleIncomeMinor: '0', capitalGainMinor: '0', pension: false, ...patch });
  it('rezerwuje przyszły podatek i nie traktuje za późnego źródła jako gotówki', () => {
    const variants = rankFundingVariants({ targetMinor: '100000', reserveMinor: '10000', neededOn: '2026-11-10', candidates: [c('cash'), c('later', { availableOn: '2026-11-20' })], evaluate: () => ({ taxLaterMinor: '10000', errors: [] }) });
    expect(variants.every(v => !v.enough && v.shortfallMinor === '20000')).toBe(true);
  });
  it('brak rozliczenia PIT nie daje automatycznie podatku 0', () => {
    expect(rankFundingVariants({ targetMinor: '1', reserveMinor: '0', neededOn: '2026-11-10', candidates: [c('cash')], evaluate: () => ({ taxLaterMinor: null, errors: ['Brak PIT'] }) }).every(v => !v.enough)).toBe(true);
  });
  it('polityka ochrony emerytury wybiera zwykłe źródła przed IKE/IKZE', () => {
    const r = rankFundingVariants({ targetMinor: '90000', reserveMinor: '0', neededOn: '2026-11-10', candidates: [c('pension', { pension: true }), c('cash')], evaluate: () => ({ taxLaterMinor: '0', errors: [] }) });
    expect(r[1]!.sources.map(s => s.id)).toEqual(['cash']); expect(r[1]!.enough).toBe(true);
  });
  it('wariant kosztowy bierze pod uwagę przyszły podatek, nie tylko prowizję', () => {
    const r = rankFundingVariants({ targetMinor: '50000', reserveMinor: '0', neededOn: '2026-11-10', candidates: [c('large-tax', { kind: 'POSITION' }), c('small-tax', { kind: 'POSITION', feesMinor: '1000' })], evaluate: items => ({ taxLaterMinor: items.some(c => c.id === 'large-tax') ? '32000' : '1000', errors: [] }) });
    expect(r[0]!.sources.map(s => s.id)).toEqual(['small-tax']);
  });
});
