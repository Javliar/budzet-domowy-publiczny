import { describe, it, expect } from 'vitest';
import { annualDefaults } from '@shared/taxPlanning';
import { calculateIndividualPIT, calculateHouseholdPIT } from './pitEngine';
const p = { id: 'a', name: 'Osoba', birthDate: '1980-01-01', taxResidence: 'PL' };
const settings = { ...annualDefaults('a', 2026), incomeComplete: true, scopeConfirmed: true, domesticScaleConfirmed: true, exclusionsConfirmed: true };
const row = (sourceType: string, revenueMinor = '10000000') => ({ id: sourceType, personId: 'a', sourceType, revenueMinor, costsMinor: '0', socialMinor: '0', advancesMinor: '0', receivedOn: '2026-02-01', evidence: 'DOCUMENT' });
describe('PIT-36 i zwrot IKZE', () => {
  it('krajowy dochód bez płatnika wskazuje PIT-36, a nie pozwala wymusić PIT-37', () => {
    const r = calculateIndividualPIT(p, [row('DOMESTIC_SCALE')], settings, 2026); expect(r.form).toBe('PIT-36'); expect(r.taxMinor).toBe('840000');
    expect(calculateIndividualPIT(p, [row('DOMESTIC_SCALE')], { ...settings, returnForm: 'PIT37' }, 2026).taxMinor).toBeNull();
  });
  it('zwrot IKZE powiększa skalę, ale nie korzysta z ulgi dla młodych', () => {
    const r = calculateIndividualPIT({ ...p, birthDate: '2002-01-01' }, [row('IKZE_RETURN')], settings, 2026);
    expect(r.exemptionMinor).toBe('0'); expect(r.taxMinor).toBe('840000');
  });
  it('nie odlicza wpłat jako kosztu zwrotu IKZE', () => {
    expect(calculateIndividualPIT(p, [{ ...row('IKZE_RETURN'), costsMinor: '5000000' }], settings, 2026).taxMinor).toBeNull();
  });
  it('dodatkowa kwota zwrotu może wejść w drugi próg', () => {
    const before = calculateIndividualPIT(p, [row('EMPLOYMENT', '12000000')], settings, 2026);
    const after = calculateIndividualPIT(p, [row('EMPLOYMENT', '12000000'), row('IKZE_RETURN', '1000000')], settings, 2026);
    expect(BigInt(after.taxMinor!) - BigInt(before.taxMinor!)).toBe(320000n);
  });
  it('działalność i zagranica nie stają się obsługiwane przez samo wybranie PIT-36', () => {
    for (const source of ['BUSINESS_SCALE', 'FOREIGN_SCALE']) expect(calculateIndividualPIT(p, [row(source)], { ...settings, returnForm: 'PIT36' }, 2026).taxMinor).toBeNull();
  });
  it('wspólne rozliczenie pozostaje zablokowane bez warunków obu osób', () => {
    const r = calculateHouseholdPIT({ year: 2026, people: [p, { ...p, id: 'b' }], incomes: [row('DOMESTIC_SCALE')], settings: [settings, { ...settings, personId: 'b', noIncome: true }], household: { marriageDate: '2020-01-01', communityFrom: '2020-01-01', communityTo: null } });
    expect(r.joint.taxMinor).toBeNull();
  });
  it('dodatkowe źródła wymagają jawnej kwalifikacji i potwierdzenia wyłączeń', () => {
    expect(calculateIndividualPIT(p, [row('IKZE_RETURN')], { ...settings, exclusionsConfirmed: false }, 2026).taxMinor).toBeNull();
    expect(calculateIndividualPIT(p, [row('DOMESTIC_SCALE')], { ...settings, domesticScaleConfirmed: false }, 2026).taxMinor).toBeNull();
  });
  it('łączne nadpisanie kosztów nie może kompensować straty innego źródła', () => {
    const r = calculateIndividualPIT(p, [row('EMPLOYMENT'), { ...row('DOMESTIC_SCALE', '1000'), costsMinor: '100000' }], { ...settings, eligibleCostsMinor: '100000' }, 2026);
    expect(r.taxMinor).toBeNull();
  });
});
