import { describe, expect, it } from 'vitest';
import { ikeEarlyReturn, ikzeExit, okiAssetTax, okiAverageValue, okiDeclarationWindow, ppkEarlyReturn, remainingLimit, ACCOUNT_TAX_RULES_2026 as R } from './accountTaxRules';
import { PIT_2026 } from '../main/application/taxFunding/taxRules';

describe('podatek według rodzaju rachunku', () => {
  it('limit IKZE zgodny z pakietem reguł PIT', () => {
    expect(String(R.ikzeLimitMinor)).toBe(PIT_2026.ikzeStandardLimitMinor);
    expect(remainingLimit(R.ikeLimitMinor, 1000000n)).toBe(1826000n);
    expect(remainingLimit(R.ikzeLimitMinor, 2000000n)).toBe(0n);
  });
  it('IKE: zwrot całkowity — 19% od zysku, pobiera instytucja', () => {
    // wartość 50 000, wpłaty 40 000 → zysk 10 000 → podatek 1 900 zł
    const r = ikeEarlyReturn({ valueMinor: 5000000n, contributionsMinor: 4000000n, age: 40 });
    expect(r.taxMinor).toBe('190000'); expect(r.netMinor).toBe('4810000');
  });
  it('IKE: zwrot częściowy — dochód proporcjonalny do wypłaty', () => {
    // wypłata 20 000 z 50 000 → 40% zysku 10 000 = 4 000 → podatek 760 zł
    expect(ikeEarlyReturn({ valueMinor: 5000000n, contributionsMinor: 4000000n, amountMinor: 2000000n, age: 40 }).taxMinor).toBe('76000');
  });
  it('IKE: po 60. roku życia bez podatku; brak wpłat → brak wyliczenia', () => {
    expect(ikeEarlyReturn({ valueMinor: 5000000n, contributionsMinor: 4000000n, age: 61 }).taxMinor).toBe('0');
    expect(ikeEarlyReturn({ valueMinor: 5000000n, contributionsMinor: null, age: 40 }).taxMinor).toBeNull();
  });
  it('IKZE: po 65 — 10% całości; wcześniej — dodatkowy podatek według skali z kalkulatora', () => {
    expect(ikzeExit({ valueMinor: 3000000n, age: 66, scaleTaxDeltaMinor: null }).taxMinor).toBe('300000');
    expect(ikzeExit({ valueMinor: 3000000n, age: 40, scaleTaxDeltaMinor: 360000n })).toMatchObject({ taxMinor: '360000', netMinor: '2640000' });
    expect(ikzeExit({ valueMinor: 3000000n, age: 40, scaleTaxDeltaMinor: null }).taxMinor).toBeNull();
  });
  it('PPK: zwrot przed 60 — 30% części pracodawcy do ZUS, dopłaty wracają, 19% od zysku', () => {
    // wpłaty: własne 6 000, pracodawca 4 500, państwo 500 (razem 11 000); wartość 13 200 (+20%)
    // części: własna 7 200, pracodawcy 5 400, państwa 600; do ZUS 30% × 5 400 = 1 620
    // wypłata brutto 7 200 + 3 780 = 10 980; koszt 6 000 + 3 150 = 9 150; zysk 1 830 → podatek 347,70 → 348 zł
    const r = ppkEarlyReturn({ valueMinor: 1320000n, ownMinor: 600000n, employerMinor: 450000n, stateMinor: 50000n, age: 40 });
    expect(r).toMatchObject({ taxMinor: '34800', otherDeductionsMinor: '222000', netMinor: '1063200' });
    expect(ppkEarlyReturn({ valueMinor: 1320000n, ownMinor: 600000n, employerMinor: 450000n, stateMinor: 50000n, age: 61 }).taxMinor).toBe('0');
  });
});

describe('OKI — podatek od wartości aktywów', () => {
  it('do 100 tys. zł bez podatku, nadwyżka 0,85% w 2027 r. (przykłady jak w bankier.pl)', () => {
    expect(okiAssetTax({ year: 2027, averageInvestMinor: 8_000_000n }).taxMinor).toBe('0');
    expect(okiAssetTax({ year: 2027, averageInvestMinor: 15_000_000n }).taxMinor).toBe('42500');
    expect(okiAssetTax({ year: 2027, averageInvestMinor: 30_000_000n }).taxMinor).toBe('170000');
  });
  it('aktywa oszczędnościowe korzystają z kwoty wolnej najwyżej do 25 tys. zł', () => {
    const r = okiAssetTax({ year: 2027, averageInvestMinor: 0n, averageSavingsMinor: 4_000_000n });
    expect(r.exemptUsedMinor).toBe('2500000');
    expect(r.taxableMinor).toBe('1500000');
    expect(r.taxMinor).toBe('12800');
    expect(okiAssetTax({ year: 2027, averageInvestMinor: 9_000_000n, averageSavingsMinor: 2_000_000n }).taxableMinor).toBe('1000000');
  });
  it('termin zeznania w kolejnym roku, nieznana stawka i lata przed OKI', () => {
    const r = okiAssetTax({ year: 2028, averageInvestMinor: 20_000_000n });
    expect(r.taxMinor).toBeNull();
    expect(r.dueFrom).toBe('2029-03-15');
    expect(okiAssetTax({ year: 2028, averageInvestMinor: 20_000_000n, rateBps: 100 }).taxMinor).toBe('100000');
    expect(okiAssetTax({ year: 2026, averageInvestMinor: 20_000_000n }).taxMinor).toBe('0');
  });
});

describe('OKI — średnia z dziennych wycen', () => {
  it('bez wycen cały rok liczony bieżącą wartością (szacunek)', () => {
    const r = okiAverageValue([], 2027, '2026-12-12', 12_000_000n);
    expect(r).toEqual({ averageMinor: 12_000_000n, recordedDays: 0, estimatedDays: 365, daysInYear: 365, heldDays: 365, valuationsInYear: 0 });
  });
  it('wycena trzyma się do następnej, przyszłe dni po bieżącej wartości', () => {
    // 1.01–30.06 (181 dni) po 100 000 zł, 1.07–31.12 (184 dni) po 200 000 zł; „dziś” 31.12 — wszystko zapisane.
    const r = okiAverageValue([{ date: '2027-01-01', valueMinor: 10_000_000n }, { date: '2027-07-01', valueMinor: 20_000_000n }], 2027, '2027-12-31', 0n);
    expect(r.recordedDays).toBe(365);
    expect(r.valuationsInYear).toBe(2);
    expect(r.averageMinor).toBe((10_000_000n * 181n + 20_000_000n * 184n) / 365n);
  });
  it('początek roku bierze ostatnią wycenę z poprzedniego roku', () => {
    const r = okiAverageValue([{ date: '2027-12-20', valueMinor: 50_000_000n }, { date: '2028-03-01', valueMinor: 10_000_000n }], 2028, '2028-12-31', 0n);
    // 1.01–29.02.2028 (60 dni) po 500 000 zł, 1.03–31.12 (306 dni) po 100 000 zł; rok przestępny.
    expect(r.daysInYear).toBe(366);
    expect(r.recordedDays).toBe(366);
    expect(r.valuationsInYear).toBe(1);
    expect(r.averageMinor).toBe((50_000_000n * 60n + 10_000_000n * 306n) / 366n);
  });
  it('dni przed pierwszą wyceną i po dziś są szacowane', () => {
    const r = okiAverageValue([{ date: '2027-03-01', valueMinor: 10_000_000n }], 2027, '2027-03-10', 30_000_000n);
    expect(r.recordedDays).toBe(10);
    expect(r.estimatedDays).toBe(355);
    // 59 dni przed 1.03 przyjmujemy wartość pierwszej wyceny; 10 dni zapisanych; 296 dni po bieżącej wartości.
    expect(r.averageMinor).toBe((10_000_000n * 69n + 30_000_000n * 296n) / 365n);
  });
});

describe('OKI — konto otwarte w trakcie roku', () => {
  const points = [{ date: '2027-07-01', valueMinor: 20_000_000n }];
  it('dzieli tylko przez dni posiadania i nie liczy dni przed otwarciem', () => {
    const r = okiAverageValue(points, 2027, '2027-12-31', 0n, '2027-07-01');
    expect(r).toMatchObject({ averageMinor: 20_000_000n, heldDays: 184, daysInYear: 365, recordedDays: 184, estimatedDays: 0 });
  });
  it('dni od otwarcia do pierwszej wyceny liczy pierwszą wyceną, przyszłe bieżącą wartością', () => {
    const r = okiAverageValue(points, 2027, '2027-07-01', 40_000_000n, '2027-06-21');
    expect(r.heldDays).toBe(194);
    expect(r.averageMinor).toBe((20_000_000n * 11n + 40_000_000n * 183n) / 194n);
  });
  it('otwarte przed rokiem = cały rok; otwarte po roku = brak dni', () => {
    expect(okiAverageValue(points, 2027, '2027-12-31', 0n, '2026-05-05').heldDays).toBe(365);
    expect(okiAverageValue(points, 2027, '2027-12-31', 0n, '2028-01-10')).toMatchObject({ heldDays: 0, averageMinor: 0n });
  });
  it('otwarte 31 grudnia = jeden dzień', () => {
    expect(okiAverageValue([], 2027, '2027-12-31', 5_000n, '2027-12-31')).toMatchObject({ heldDays: 1, averageMinor: 5_000n });
  });
});

describe('OKI — termin zeznania', () => {
  it('pierwsze zeznanie w 2028 r. za 2027 r.', () => {
    expect(okiDeclarationWindow('2026-12-12')).toEqual({ taxYear: 2027, from: '2028-03-15', to: '2028-05-31', state: 'LATER', daysLeft: 459 });
  });
  it('okno trwa, zbliża się albo przechodzi na kolejny rok', () => {
    expect(okiDeclarationWindow('2028-04-01')).toMatchObject({ taxYear: 2027, state: 'OPEN', daysLeft: 60 });
    expect(okiDeclarationWindow('2028-02-15')).toMatchObject({ taxYear: 2027, state: 'SOON', daysLeft: 29 });
    expect(okiDeclarationWindow('2028-06-01')).toMatchObject({ taxYear: 2028, from: '2029-03-15', state: 'LATER' });
  });
});

describe('OKI — średnia konta zamkniętego', () => {
  const points = [{ date: '2027-01-01', valueMinor: 10_000_000n }, { date: '2027-06-01', valueMinor: 90_000_000n }];
  it('liczy do dnia zamknięcia włącznie i pomija późniejsze wyceny', () => {
    expect(okiAverageValue(points, 2027, '2027-12-31', 0n, null, '2027-03-31')).toMatchObject({ averageMinor: 10_000_000n, heldDays: 90, valuationsInYear: 1 });
  });
  it('zamknięte przed rokiem albo przed otwarciem nie ma dni', () => {
    expect(okiAverageValue(points, 2027, '2027-12-31', 0n, null, '2026-12-31')).toMatchObject({ averageMinor: 0n, heldDays: 0 });
    expect(okiAverageValue(points, 2027, '2027-12-31', 0n, '2027-05-01', '2027-04-01')).toMatchObject({ averageMinor: 0n, heldDays: 0 });
  });
});
