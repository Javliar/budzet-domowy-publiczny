import { describe, it, expect } from 'vitest';
import { emptyTaxSetup, saveTaxBasicsInput, saveTaxSetupInput, taxBankQuery, incomingTaxCandidate, sumTaxBankCurrencies } from './taxSetup';

describe('Prosty kreator rozliczenia PIT', () => {
  it('zaczyna od rodziny bez domyślnych podatników i wpływów', () => {
    expect(emptyTaxSetup()).toMatchObject({ step: 'BASIC', basicSaved: false, primaryPersonId: null, transactionIds: [], reviewFingerprint: null });
  });
  it('obsługuje jedną osobę i dowolną zadeklarowaną liczbę dzieci w granicach formularza', () => {
    const raw = { year: 2026, revision: 0, self: { name: 'Anna', birthDate: null, taxResidence: 'UNKNOWN' }, spouse: null, childrenCount: 3, marriageDate: null, communityFrom: null, communityTo: null };
    expect(saveTaxBasicsInput.safeParse(raw).success).toBe(true);
    expect(saveTaxBasicsInput.safeParse({ ...raw, childrenCount: -1 }).success).toBe(false);
    expect(saveTaxBasicsInput.safeParse({ ...raw, childrenCount: 1.5 }).success).toBe(false);
    expect(saveTaxBasicsInput.safeParse({ ...raw, childrenCount: 100 }).success).toBe(false);
  });
  it('nie pozwala wybrać tej samej osoby jako siebie i małżonka', () => {
    const p = { id: '098c8f0c-39a9-423a-926d-f7cb539be606', name: 'Anna', birthDate: null, taxResidence: 'PL' };
    expect(saveTaxBasicsInput.safeParse({ year: 2026, revision: 0, self: p, spouse: p, childrenCount: 0, marriageDate: null, communityFrom: null, communityTo: null }).success).toBe(false);
  });
  it('pomija transfery, korekty, wydatki i przelewy powiązane z drugim kontem', () => {
    const row = { amountMinor: 10000n, type: 'INCOME', isInternalTransfer: false, counterAccountId: null };
    expect(incomingTaxCandidate(row)).toBe(true);
    for (const changes of [{ amountMinor: 0n }, { amountMinor: -1n }, { type: 'TRANSFER' }, { type: 'CORRECTION' }, { isInternalTransfer: true }, { counterAccountId: 'a' }]) expect(incomingTaxCandidate({ ...row, ...changes })).toBe(false);
  });
  it('nie sumuje różnych walut i nie traci groszy przy dużych kwotach', () => {
    expect(sumTaxBankCurrencies([{ currency: 'PLN', amountMinor: 9007199254740993n }, { currency: 'PLN', amountMinor: 1n }, { currency: 'USD', amountMinor: 512n }])).toEqual([{ currency: 'PLN', amountMinor: '9007199254740994' }, { currency: 'USD', amountMinor: '512' }]);
  });
  it('odrzuca powtórzone zaznaczenia, nieprawidłowy podpis i nieograniczoną stronę', () => {
    expect(saveTaxSetupInput.safeParse({ year: 2026, revision: 1, step: 'REVIEW', transactionIds: ['a', 'a'] }).success).toBe(false);
    expect(saveTaxSetupInput.safeParse({ year: 2026, revision: 1, step: 'REVIEW', confirmReview: 'stare dane' }).success).toBe(false);
    expect(taxBankQuery.safeParse({ year: 2026, accountIds: [], size: 5000 }).success).toBe(false);
  });
});
