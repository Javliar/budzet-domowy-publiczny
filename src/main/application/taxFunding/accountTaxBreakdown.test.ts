import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { accountTaxBreakdown, pensionContributionWarnings } from './accountTaxBreakdown';
import { annualDefaults } from '@shared/taxPlanning';

const personId = '33333333-3333-4333-8333-333333333333';
beforeEach(() => vi.useFakeTimers({ toFake: ['Date'] }).setSystemTime(new Date('2026-11-20T10:00:00Z')));
afterEach(() => vi.useRealTimers());

function deps(extraOps: any[] = [], evidence: any[] = [], statements: Record<string, unknown> | null = null, fxRatesPln: any[] = []) {
  const person = { id: personId, name: 'Osoba', birthDate: '1985-05-01', taxResidence: 'PL', role: 'ADULT' };
  const accounts = [
    { id: 'std', name: 'XTB PLN', type: 'INVESTMENT', currency: 'PLN', isActive: true, ownerId: personId, taxTreatment: 'STANDARD' },
    { id: 'ike', name: 'XTB IKE', type: 'INVESTMENT', currency: 'PLN', isActive: true, ownerId: personId, taxTreatment: 'IKE' },
    { id: 'ikze', name: 'XTB IKZE', type: 'INVESTMENT', currency: 'PLN', isActive: true, ownerId: personId, taxTreatment: 'IKZE' }
  ];
  const income = { id: 'pit11', personId, taxYear: 2026, sourceType: 'EMPLOYMENT', receivedOn: '2026-11-20', revenueMinor: '12000000', costsMinor: '300000', socialMinor: '1645200', advancesMinor: '846000', evidence: 'DOCUMENT', note: 'PIT-11: Firma' };
  const settings = { ...annualDefaults(personId, 2026), incomeComplete: true, scopeConfirmed: true };
  const overview = { people: [person], accounts, incomes: [income], household: null, issues: [] };
  const capital = {
    trades: [{ id: 'sell1', accountId: 'std' }],
    report: { sales: [{ id: 'sell1', gainMinor: '100000' }], gainMinor: '100000', deductionMinor: '0', taxMinor: '19000' },
    dividends: { lines: [], totals: { taxDueMinor: '0' } }, pit38TotalMinor: '19000',
    state: { accounts: evidence }
  };
  const pos = (id: string, accountId: string, value: string, pnl: string) => ({ id, accountId, status: 'OPEN', name: id, ticker: id.toUpperCase(), value: { amountMinor: value, currency: 'PLN' }, pnl: { amountMinor: pnl, currency: 'PLN' } });
  const portfolio = { positions: [pos('loser', 'std', '200000', '-50000'), pos('winner', 'std', '300000', '80000'), pos('etf', 'ike', '5000000', '900000'), pos('ikzeEtf', 'ikze', '3000000', '200000')], xtbAccounts: [], fxRatesPln };
  const ops = [
    { accountId: 'ike', type: 'IKE_DEPOSIT', amountMinor: 3000000n, time: new Date('2024-03-01'), currency: 'PLN' },
    { accountId: 'ike', type: 'IKE_DEPOSIT', amountMinor: 1000000n, time: new Date('2026-03-01'), currency: 'PLN' },
    { accountId: 'ikze', type: 'IKZE_DEPOSIT', amountMinor: 500000n, time: new Date('2026-02-01'), currency: 'PLN' }
  ];
  const parent = { advanced: { report: vi.fn(async () => capital) }, overview: vi.fn(async () => overview), taxReport: vi.fn(async () => ({ settings: [settings] })) };
  const prisma = { instrument: { findMany: vi.fn(async () => []) }, xtbCashOperation: { findMany: vi.fn(async () => [...ops, ...extraOps]) }, appSetting: { findUnique: vi.fn(async () => statements ? { key: 'pension_statements_v1', value: JSON.stringify(statements) } : null) } };
  const finance = { portfolioSummary: vi.fn(async () => portfolio) };
  return { prisma: prisma as any, parent: parent as any, finance: finance as any };
}

describe('podatek według kont i optymalizacja', () => {
  it('rozbija konta: zwykłe (PIT-38), IKE (zwrot 19% od zysku), IKZE (zwrot do skali)', async () => {
    const r = await accountTaxBreakdown(deps(), 2026, personId);
    const std = r.rows.find(x => x.accountId === 'std')!, ike = r.rows.find(x => x.accountId === 'ike')!, ikze = r.rows.find(x => x.accountId === 'ikze')!;
    expect(std).toMatchObject({ treatment: 'STANDARD', realizedGainMinor: '100000', unrealizedGainMinor: '30000', valueMinor: '500000' });
    expect(std.exit.taxMinor).toBe('5700'); // 19% × 300 zł niezrealizowanego zysku
    // IKE: wartość 50 000, wpłaty 40 000 → 19% × 10 000 = 1 900 zł
    expect(ike).toMatchObject({ contributionsMinor: '4000000', contributionsSource: 'BROKER_REPORT', contributionsThisYearMinor: '1000000' });
    expect(ike.exit.taxMinor).toBe('190000');
    // IKZE: 30 000 do skali przy dochodzie ~100 548 zł → przekroczenie progu 120 000: część po 32%
    expect(Number(ikze.exit.taxMinor)).toBeGreaterThan(360000);
  });
  it('optymalizacja: strata obniża zysk PIT-38, dopłata do IKZE i limit IKE', async () => {
    const r = await accountTaxBreakdown(deps(), 2026, personId);
    const harvest = r.actions.find(a => a.id === 'harvest')!;
    expect(harvest.savingMinor).toBe('9500'); // 19% × 500 zł straty
    const ikze = r.actions.find(a => a.id === 'ikze')!;
    expect(ikze.title).toContain('6304'); // 11 304 − 5 000
    // dochód 100 548 zł − 5 000 wpłaconych → dopłata 6 304 zł w całości w progu 12%: ≈ 756 zł
    expect(Math.abs(Number(ikze.savingMinor) - 75600)).toBeLessThanOrEqual(100);
    expect(r.actions.find(a => a.id === 'ike')!.title).toContain('18260'); // 28 260 − 10 000
  });
  it('po północy 1 stycznia nie proponuje już działań za zakończony rok, a 31 grudnia jeszcze tak', async () => {
    vi.setSystemTime(new Date('2026-12-31T22:30:00Z')); // 23:30 w Polsce
    expect((await accountTaxBreakdown(deps(), 2026, personId)).actions.length).toBeGreaterThan(0);
    vi.setSystemTime(new Date('2026-12-31T23:30:00Z')); // 0:30 w Polsce
    expect((await accountTaxBreakdown(deps(), 2026, personId)).actions).toEqual([]);
  });
});

describe('limity wpłat według roku', () => {
  it('2027: nowe limity IKE i IKZE, wpłaty z 2026 ich nie zużywają', async () => {
    vi.setSystemTime(new Date('2027-01-10T10:00:00Z'));
    const r = await accountTaxBreakdown(deps(), 2027, personId);
    expect(r.limits).toMatchObject({ ikeMinor: '3009900', ikzeMinor: '1203960', ikePaidMinor: '0' });
    expect(r.actions.find(a => a.id === 'ikze')!.detail.replace(/\s/g, ' ')).toContain('Limit 2027: 12 039,60 zł');
  });
  it('rok bez reguł: brak limitu zamiast kwoty z innego roku i brak podpowiedzi dopłat', async () => {
    vi.setSystemTime(new Date('2028-01-10T10:00:00Z'));
    const r = await accountTaxBreakdown(deps(), 2028, personId);
    expect(r.limits).toMatchObject({ ikeMinor: null, ikzeMinor: null });
    expect(r.actions.filter(a => a.id === 'ike' || a.id === 'ikze')).toEqual([]);
  });
});

describe('wariant wspólnego rozliczenia małżonków', () => {
  it('liczy zwrot IKZE osobno indywidualnie i wspólnie — próg 120 000 zł dla połowy łącznego dochodu', async () => {
    const d = deps();
    const spouseId = '44444444-4444-4444-8444-444444444444';
    const overview = await d.parent.overview(2026);
    overview.people.push({ id: spouseId, name: 'Małżonek', birthDate: '1987-01-01', taxResidence: 'PL', role: 'ADULT' });
    overview.incomes.push({ id: 'pit11b', personId: spouseId, taxYear: 2026, sourceType: 'EMPLOYMENT', receivedOn: '2026-11-20', revenueMinor: '3000000', costsMinor: '300000', socialMinor: '411300', advancesMinor: '100000', evidence: 'DOCUMENT', note: null });
    overview.household = { marriageDate: '2015-06-01', communityFrom: '2015-06-01', communityTo: null, jointMode: 'COUPLE', jointPersonIds: [personId, spouseId] };
    const base = (await d.parent.taxReport(2026)).settings[0];
    const settings = [{ ...base, jointConditionsConfirmed: true }, { ...annualDefaults(spouseId, 2026), incomeComplete: true, scopeConfirmed: true, jointConditionsConfirmed: true }];
    d.parent.overview = vi.fn(async () => overview);
    d.parent.taxReport = vi.fn(async () => ({ settings }));
    const r = await accountTaxBreakdown(d, 2026, personId);
    expect(r.pitScale.joint.available).toBe(true);
    expect(r.pitScale.joint.partnerName).toBe('Małżonek');
    const ikze = r.rows.find(x => x.accountId === 'ikze')!;
    const individual = Number(ikze.exit.taxMinor), joint = Number(ikze.exit.jointTaxMinor);
    // Indywidualnie część zwrotu wpada w 32%, wspólnie całość mieści się w 12% (połowa dochodu pary < 120 000 zł).
    expect(individual).toBeGreaterThan(joint);
    expect(Math.abs(joint - 360000)).toBeLessThanOrEqual(200);
  });
  it('bez małżonka wariant wspólny jest niedostępny', async () => {
    const r = await accountTaxBreakdown(deps(), 2026, personId);
    expect(r.pitScale.joint.available).toBe(false);
    expect(r.rows.find(x => x.accountId === 'ikze')!.exit.jointTaxMinor).toBeNull();
  });
});

describe('podstawy do paska progów', () => {
  it('zwraca podstawę osoby zgodną z podatkiem według skali', async () => {
    const { scaleTax } = await import('@shared/pitScale');
    const r = await accountTaxBreakdown(deps(), 2026, personId);
    expect(r.pitScale.baseMinor).not.toBeNull();
    expect(Math.abs(Number(scaleTax(BigInt(r.pitScale.baseMinor!))) - Number(r.pitScale.taxMinor))).toBeLessThan(100); // podatek należny zaokrąglany do pełnych złotych
    expect(r.pitScale.joint.pairBaseMinor).toBeNull();
  });
  it('IKE po przeniesieniu z innej instytucji: ostrzeżenie o sumie wpłat, potwierdzona suma ma pierwszeństwo', async () => {
    const transfer = { accountId: 'ike', type: 'OTHER', rawType: 'Przeniesienie IKE', comment: 'Transfer z innej instytucji', amountMinor: 2000000n, time: new Date('2023-05-01'), currency: 'PLN' };
    const r = await accountTaxBreakdown(deps([transfer]), 2026, personId);
    const ike = r.rows.find(x => x.accountId === 'ike')!;
    expect(ike.contributionsMinor).toBe('4000000'); // przeniesienie nie jest wpłatą
    expect(ike.contributionsWarnings[0]).toContain('przeniesiono');
    expect(ike.exit.notes[0]).toContain('przeniesiono');
    expect(r.rows.find(x => x.accountId === 'std')!.contributionsWarnings).toEqual([]);
    const confirmed = await accountTaxBreakdown(deps([transfer], [{ accountId: 'ike', pensionHistoryConfirmed: true, pensionBasisMinor: '4500000' }]), 2026, personId);
    const c = confirmed.rows.find(x => x.accountId === 'ike')!;
    expect(c).toMatchObject({ contributionsMinor: '4500000', contributionsSource: 'CONFIRMED', contributionsWarnings: [] });
    expect(c.exit.taxMinor).toBe('95000'); // 19% × (50 000 − 45 000)
  });
  it('suma z zestawienia instytucji: późniejsze wpłaty doliczone, ewidencja PIT-38 bez zmian', async () => {
    const later = { accountId: 'ike', type: 'IKE_DEPOSIT', rawType: 'IKE Deposit', comment: null, amountMinor: 500000n, time: new Date('2026-06-01T10:00:00Z'), currency: 'PLN' };
    const r = await accountTaxBreakdown(deps([later], [], { ike: { contributionsMinor: '4500000', asOf: '2026-05-01' } }), 2026, personId);
    const ike = r.rows.find(x => x.accountId === 'ike')!;
    expect(ike).toMatchObject({ contributionsMinor: '5000000', contributionsSource: 'STATEMENT', contributionsWarnings: [] }); // 45 000 + 5 000 po dacie zestawienia
    expect(ike.exit.taxMinor).toBe('0');
  });
  it('rachunek w walucie: wpłaty roku w PLN; bez kursu — brak sumy i ostrzeżenie', async () => {
    const eur = { accountId: 'ike', type: 'IKE_DEPOSIT', rawType: 'IKE Deposit', comment: null, amountMinor: 100000n, time: new Date('2026-07-01'), currency: 'EUR' };
    const withRate = (await accountTaxBreakdown(deps([eur], [], null, [{ currency: 'EUR', rate: 4.25 }]), 2026, personId)).rows.find(x => x.accountId === 'ike')!;
    expect(withRate.contributionsThisYearMinor).toBe('1425000'); // 10 000 PLN + 1 000 EUR × 4,25
    const noRate = (await accountTaxBreakdown(deps([eur]), 2026, personId)).rows.find(x => x.accountId === 'ike')!;
    expect(noRate).toMatchObject({ contributionsMinor: null, contributionsSource: 'NONE' });
    expect(noRate.contributionsWarnings.some(w => w.includes('Brak kursu EUR'))).toBe(true);
  });
});

describe('OKI — data otwarcia', () => {
  async function run(openingDate: string) {
    vi.setSystemTime(new Date('2027-12-31T10:00:00Z'));
    const d = deps();
    const overview = await d.parent.overview(2027);
    overview.accounts.push(
      { id: 'oki-a', name: 'OKI A', type: 'INVESTMENT', currency: 'PLN', isActive: true, ownerId: personId, taxTreatment: 'OKI', openingDate },
      { id: 'oki-b', name: 'OKI B', type: 'INVESTMENT', currency: 'PLN', isActive: true, ownerId: personId, taxTreatment: 'OKI', openingDate: null }
    );
    const portfolio = await d.finance.portfolioSummary();
    for (const [accountId, value] of [['oki-a', '30000000'], ['oki-b', '10000000']]) portfolio.positions.push({ id: accountId, accountId, status: 'OPEN', instrumentId: accountId, name: accountId, ticker: 'X', value: { amountMinor: value, currency: 'PLN' }, pnl: { amountMinor: '0', currency: 'PLN' } });
    d.prisma.appSetting = {
      findUnique: vi.fn(async ({ where }: { where: { key: string } }) => where.key === 'oki_daily_values_v1:oki-a' ? { value: JSON.stringify({ '2027-07-01': '20000000' }) } : null),
      upsert: vi.fn(async () => ({}))
    };
    return (await accountTaxBreakdown(d, 2027, personId)).oki!;
  }
  it('konto z datą dzielone przez swoje dni, bez daty przez cały rok', async () => {
    const oki = await run('2027-07-01');
    // A: 183 dni po 200 000 zł + 31.12 po 300 000 zł, przez 184 dni; B: 100 000 zł przez cały rok.
    expect(oki.averageMinor).toBe(String((20_000_000n * 183n + 30_000_000n) / 184n + 10_000_000n));
    expect(oki.note).toContain('liczymy cały rok: OKI B.');
    expect(oki.note).not.toContain('z przyszłości');
  });
  it('data z przyszłości nie zeruje podstawy i daje ostrzeżenie', async () => {
    const oki = await run('2028-01-10');
    expect(oki.averageMinor).toBe(String((20_000_000n * 364n + 30_000_000n) / 365n + 10_000_000n));
    expect(oki.note).toContain('sprawdź ją: OKI A.');
  });
});

describe('limit IKE/IKZE — konto zamknięte w trakcie roku', () => {
  it('wpłaty z zamkniętych rachunków sumują się z otwartymi, bez wiersza na liście', async () => {
    const d = deps([
      { accountId: 'ikze-old', type: 'IKZE_DEPOSIT', amountMinor: 300000n, time: new Date('2026-01-10'), currency: 'PLN' },
      { accountId: 'ike-old', type: 'IKE_DEPOSIT', amountMinor: 200000n, time: new Date('2026-01-10'), currency: 'PLN' },
      { accountId: 'ike-old', type: 'IKE_DEPOSIT', amountMinor: 900000n, time: new Date('2025-01-10'), currency: 'PLN' }
    ]);
    const overview = await d.parent.overview(2026);
    for (const [id, taxTreatment] of [['ikze-old', 'IKZE'], ['ike-old', 'IKE']]) overview.accounts.push({ id: id!, name: id!, type: 'INVESTMENT', currency: 'PLN', isActive: false, ownerId: personId, taxTreatment: taxTreatment! });
    const r = await accountTaxBreakdown(d, 2026, personId);
    expect(r.limits).toMatchObject({ ikzePaidMinor: '800000', ikzeFromAccountMinor: '800000', ikePaidMinor: '1200000' });
    expect(r.rows.map(x => x.accountId)).toEqual(['std', 'ike', 'ikze']);
    expect(r.limits.ikzeClosedNames).toEqual(['ikze-old']);
  });
  it('przeniesienie na nowy rachunek i wpłata z poprzedniego roku czasu polskiego nie zajmują limitu', async () => {
    const d = deps([
      { accountId: 'ikze', type: 'DEPOSIT', rawType: 'Deposit', comment: 'IKZE transfer', amountMinor: 700000n, time: new Date('2026-06-01'), currency: 'PLN' },
      { accountId: 'ikze', type: 'IKZE_DEPOSIT', amountMinor: 100000n, time: new Date('2026-12-31T23:30:00Z'), currency: 'PLN' }
    ]);
    expect((await accountTaxBreakdown(d, 2026, personId)).limits.ikzePaidMinor).toBe('500000');
  });
  it('zamknięte IKZE bez raportu brokera: wpłata z księgi liczy się raz, mimo przeniesienia', async () => {
    const d = deps();
    const overview = await d.parent.overview(2026);
    for (const [id, isActive] of [['a', false], ['b', true]] as const) overview.accounts.push({ id, name: id, type: 'SAVINGS', currency: 'PLN', isActive, ownerId: personId, taxTreatment: 'IKZE' });
    const bookingDate = new Date('2026-02-01');
    d.prisma.transaction = { findMany: vi.fn(async () => [
      { id: '1', accountId: 'a', counterAccountId: null, amountMinor: 300000n, type: 'TRANSFER', bookingDate },
      { id: '2', accountId: 'a', counterAccountId: 'b', amountMinor: -310000n, type: 'TRANSFER', transferGroupId: 'g', bookingDate },
      { id: '3', accountId: 'b', counterAccountId: 'a', amountMinor: 310000n, type: 'TRANSFER', transferGroupId: 'g', bookingDate }
    ]) };
    d.prisma.bond = { findMany: vi.fn(async () => []) };
    // 5000 zł z rachunku XTB IKZE + 3000 zł wpłaty na zamknięte konto.
    expect((await accountTaxBreakdown(d, 2026, personId)).limits.ikzePaidMinor).toBe('800000');
  });
});

describe('OKI — konto zamknięte w trakcie roku', () => {
  async function run(closedOn: string, series: Record<string, string> | null) {
    vi.setSystemTime(new Date('2027-12-31T10:00:00Z'));
    const d = deps();
    const overview = await d.parent.overview(2027);
    overview.accounts.push({ id: 'oki-c', name: 'OKI C', type: 'INVESTMENT', currency: 'PLN', isActive: false, ownerId: personId, taxTreatment: 'OKI', openingDate: null, closedOn });
    const upsert = vi.fn(async () => ({}));
    d.prisma.appSetting = { findUnique: vi.fn(async ({ where }: { where: { key: string } }) => series && where.key === 'oki_daily_values_v1:oki-c' ? { value: JSON.stringify(series) } : null), upsert };
    const r = await accountTaxBreakdown(d, 2027, personId);
    expect(upsert).not.toHaveBeenCalled();
    return r;
  }
  it('średnia do dnia zamknięcia, bez wiersza na liście kont', async () => {
    const r = await run('2027-03-31', { '2027-01-01': '20000000', '2027-06-01': '50000000' });
    expect(r.oki!.averageMinor).toBe('20000000');
    expect(r.oki!.valueMinor).toBe('0');
    expect(r.oki!.note).toContain('OKI C (2027-03-31)');
    expect(r.rows.some(x => x.accountId === 'oki-c')).toBe(false);
  });
  it('konto otwarte po roku podatkowym nie blokuje wyliczenia', async () => {
    vi.setSystemTime(new Date('2028-06-15T10:00:00Z'));
    const d = deps();
    const overview = await d.parent.overview(2027);
    overview.accounts.push({ id: 'oki-n', name: 'OKI N', type: 'INVESTMENT', currency: 'PLN', isActive: false, ownerId: personId, taxTreatment: 'OKI', openingDate: '2028-02-01', closedOn: '2028-06-01' });
    d.prisma.appSetting = { findUnique: vi.fn(async () => null), upsert: vi.fn(async () => ({})) };
    expect((await accountTaxBreakdown(d, 2027, personId)).oki).toBeNull();
  });
  it('bez wycen nie zgaduje średniej', async () => {
    const r = await run('2027-03-31', null);
    expect(r.oki!.averageMinor).toBeNull();
    expect(r.oki!.estimate).toBeNull();
    expect(r.oki!.note).toContain('Brak wycen zamkniętego konta: OKI C');
  });
  it('zamknięte przed rokiem podatkowym jest pomijane', async () => {
    expect((await run('2026-12-31', { '2026-06-01': '20000000' })).oki).toBeNull();
  });
});

describe('ostrzeżenia o sumie wpłat IKE/IKZE', () => {
  const op = (type: string, amountMinor: bigint, rawType = type, comment: string | null = null) => ({ type, rawType, comment, amountMinor });
  it('zwykłe wpłaty i transfer między subkontami — bez ostrzeżeń', () => {
    expect(pensionContributionWarnings([op('IKE_DEPOSIT', 100000n, 'IKE Deposit'), op('OTHER', 5000n, 'Subaccount transfer')])).toEqual([]);
  });
  it('przeniesienie opisane jako wpłata — ostrzeżenie', () => {
    expect(pensionContributionWarnings([op('IKE_DEPOSIT', 100000n, 'IKE Deposit', 'Przeniesienie środków z TFI')])).toHaveLength(1);
    expect(pensionContributionWarnings([op('OTHER', 100000n, 'IKE transfer')])).toHaveLength(1);
  });
  it('zwykła wpłata przelewem i zwrot prowizji (OTHER) — bez ostrzeżeń', () => {
    expect(pensionContributionWarnings([op('IKE_DEPOSIT', 100000n, 'IKE Deposit', 'Bank transfer deposit'), op('OTHER', 500n, 'Commission refund')])).toEqual([]);
  });
  it('wcześniejsza wypłata — ostrzeżenie', () => {
    expect(pensionContributionWarnings([op('IKE_DEPOSIT', 100000n), op('WITHDRAWAL', -20000n, 'Withdrawal')])[0]).toContain('wypłata');
  });
});

describe('zwrot IKZE i dopłata do IKZE z ulgą na dzieci przy niskim podatku', () => {
  const withChildren = (count: number) => {
    const d = deps();
    d.parent.taxReport = vi.fn(async () => ({ settings: [{ ...annualDefaults(personId, 2026), incomeComplete: true, scopeConfirmed: true, ikzeMinor: '500000', ikzeConfirmed: true }], children: { count } }));
    const overview = d.parent.overview;
    d.parent.overview = vi.fn(async () => { const o = await overview(); return { ...o, incomes: [{ ...o.incomes[0], revenueMinor: '4500000', socialMinor: '616950', advancesMinor: '0' }] }; });
    return accountTaxBreakdown(d, 2026, personId);
  };
  it('ulga wraca ponad podatek, więc nie obniża kosztu zwrotu ani korzyści z dopłaty', async () => {
    const [none, two] = await Promise.all([withChildren(0), withChildren(2)]);
    const exit = (r: typeof none) => r.rows.find(x => x.accountId === 'ikze')!.exit.taxMinor;
    const saving = (r: typeof none) => r.actions.find(a => a.id === 'ikze')?.savingMinor;
    expect(Number(exit(none))).toBeGreaterThan(0);
    expect(exit(two)).toBe(exit(none));
    expect(Number(saving(none))).toBeGreaterThan(0);
    expect(saving(two)).toBe(saving(none));
  });
});
