import { describe, expect, it } from 'vitest';
import { accountTaxInput, assessTaxFundingData, dateOnly, householdInput, incomeInput, personInput } from './taxFunding';

const id = '098c8f0c-39a9-423a-926d-f7cb539be606';
const income = { personId: id, taxYear: 2026, sourceType: 'EMPLOYMENT', receivedOn: '2026-01-15', revenueMinor: '1200000', costsMinor: '25000', socialMinor: '164520', advancesMinor: '80000', evidence: 'MANUAL', note: null };
describe('Podatki i finansowanie — granice danych', () => {
  it('akceptuje prawdziwy dzień przestępny, odrzuca nieistniejący dzień i datę ze strefą', () => {
    expect(dateOnly.safeParse('2024-02-29').success).toBe(true);
    for (const date of ['2026-02-29', '2026-04-31', '2026-01-01T12:00:00Z', '2026-1-1']) expect(dateOnly.safeParse(date).success).toBe(false);
  });
  it('nie dopuszcza pustego imienia ani automatycznej rezydencji', () => {
    expect(personInput.safeParse({ name: ' ', birthDate: null, taxResidence: 'PL' }).success).toBe(false);
    expect(personInput.safeParse({ name: 'Osoba', birthDate: null }).success).toBe(false);
    expect(personInput.parse({ name: ' Osoba ', birthDate: null, taxResidence: 'UNKNOWN' }).name).toBe('Osoba');
  });
  it('sprawdza kolejność okresu wspólności i wymaga jego początku', () => {
    expect(householdInput.safeParse({ marriageDate: '2026-04-25', communityFrom: '2026-04-24', communityTo: null }).success).toBe(false);
    expect(householdInput.safeParse({ marriageDate: null, communityFrom: null, communityTo: '2026-01-01' }).success).toBe(false);
    expect(householdInput.safeParse({ marriageDate: '2026-04-25', communityFrom: '2026-04-25', communityTo: '2026-01-01' }).success).toBe(false);
  });
  it('przechowuje dokładne grosze jako tekst, nie zaokrąglony number', () => {
    expect(incomeInput.parse({ ...income, revenueMinor: '9007199254740993' }).revenueMinor).toBe('9007199254740993');
    for (const amount of ['-1', '1.25', 'NaN', '1e4', '', '9'.repeat(17)]) expect(incomeInput.safeParse({ ...income, revenueMinor: amount }).success).toBe(false);
  });
  it('odrzuca niezgodny rok i składki większe od przychodu', () => {
    expect(incomeInput.safeParse({ ...income, taxYear: 2027 }).success).toBe(false);
    expect(incomeInput.safeParse({ ...income, socialMinor: '1200001' }).success).toBe(false);
  });
  it('nie przedstawia przyszłej wypłaty jako potwierdzonego przychodu', () => {
    expect(incomeInput.safeParse({ ...income, taxYear: 2099, receivedOn: '2099-01-01' }).success).toBe(false);
    expect(incomeInput.safeParse({ ...income, taxYear: 2099, receivedOn: '2099-01-01', evidence: 'ESTIMATE' }).success).toBe(true);
  });
  it('wymaga jawnego określenia rodzaju rachunku, pozwala pozostawić właściciela nieustalonego', () => {
    expect(accountTaxInput.safeParse({ accountId: 'a', ownerId: null, taxTreatment: 'UNKNOWN', openingDate: null }).success).toBe(true);
    expect(accountTaxInput.safeParse({ accountId: 'a', ownerId: id, taxTreatment: 'ZWOLNIONY', openingDate: null }).success).toBe(false);
  });
});
describe('jakość danych — bez pozornej pewności podatkowej', () => {
  it('jednej osobie nie każe dodawać małżonka, a dziecku przychodów', () => {
    const issues = assessTaxFundingData({ year: 2026, household: { marriageDate: null, communityFrom: null, communityTo: null, jointMode: 'INDIVIDUAL' }, accounts: [], incomes: [], people: [{ id, name: 'Dorosły', birthDate: '1980-01-01', taxResidence: 'PL' }, { id: 'child', name: 'Dziecko', birthDate: '2020-01-01', taxResidence: 'PL', role: 'CHILD' }] });
    expect(issues.some(i => ['PEOPLE', 'MARRIAGE', 'COMMUNITY'].includes(i.code))).toBe(false);
    expect(issues.some(i => i.code === 'NO_INCOME' && i.entityId === 'child')).toBe(false);
    expect(issues.some(i => i.code === 'CHILD_SCOPE')).toBe(true);
  });
  const base = { year: 2026, household: { marriageDate: '2026-04-25', communityFrom: '2026-04-25', communityTo: null }, people: [{ id, name: 'Osoba', birthDate: '2000-01-01', taxResidence: 'PL' }], accounts: [], incomes: [] };
  it('nie interpretuje braku wpisów jako dochodu 0 zł', () => {
    expect(assessTaxFundingData(base).some(i => i.code === 'NO_INCOME')).toBe(true);
  });
  it('nie uznaje IKE za kompletne po przypisaniu osoby i daty otwarcia', () => {
    const issues = assessTaxFundingData({ ...base, accounts: [{ id: 'a', name: 'IKE', ownerId: id, taxTreatment: 'IKE', openingDate: '2020-01-01', ownershipConfirmed: true }] });
    expect(issues.some(i => i.code === 'PENSION_HISTORY')).toBe(true);
  });
  it('jawnie oznacza prognozy i nieobsługiwane źródła', () => {
    const issues = assessTaxFundingData({ ...base, incomes: [{ personId: id, evidence: 'ESTIMATE', sourceType: 'OTHER' }] });
    expect(issues.map(i => i.code)).toEqual(expect.arrayContaining(['ESTIMATES', 'OTHER_INCOME']));
  });
});
