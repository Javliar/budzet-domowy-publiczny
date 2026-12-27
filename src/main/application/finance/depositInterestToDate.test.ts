import { afterEach, describe, expect, it, vi } from 'vitest';
import { ForeignExchange, FxContext } from './ForeignExchange';
import { SAVINGS_PAYOUTS_KEY } from './savingsPayouts';
import { FinanceService, calculateDepositInterestToDate, calculateDepositValuation } from './FinanceService';

const at = (day: string, time = '12:00:00') => new Date(`${day}T${time}`);
const base = { principal: 1_000_000n, startDate: at('2026-07-01'), months: 6, annualRateBps: 600, capitalization: 'END' as const, includeBelkaTax: true };
const fullInterest = calculateDepositValuation(base.principal, base.months, base.annualRateBps, base.capitalization, base.includeBelkaTax).interest;

describe('odsetki lokaty narosłe do dziś', () => {
  it('są zerowe przed startem i w dniu założenia', () => {
    expect(calculateDepositInterestToDate(base, at('2026-06-20'))).toBe(0n);
    expect(calculateDepositInterestToDate(base, at('2026-07-01', '23:59:00'))).toBe(0n);
  });

  it('w trakcie lokaty liczą się dniami i są już po podatku', () => {
    // 92 ze 184 dni: połowa z 300,00 zł brutto, minus 19% podatku
    expect(calculateDepositInterestToDate(base, at('2026-10-01'))).toBe(12_150n);
    expect(calculateDepositInterestToDate({ ...base, includeBelkaTax: false }, at('2026-10-01'))).toBe(15_000n);
  });

  it('dzień przed końcem nie dają pełnej kwoty, od dnia zakończenia dają dokładnie pełną', () => {
    expect(calculateDepositInterestToDate(base, at('2026-12-31'))).toBeLessThan(fullInterest);
    expect(calculateDepositInterestToDate(base, at('2027-01-01', '00:01:00'))).toBe(fullInterest);
    expect(calculateDepositInterestToDate(base, at('2027-06-01'))).toBe(fullInterest);
    expect(fullInterest).toBe(24_300n);
  });

  it.each(['MONTHLY', 'QUARTERLY', 'YEARLY', 'END'] as const)('nigdy nie maleją ani nie przekraczają kwoty końcowej (%s)', (capitalization) => {
    const deposit = { ...base, months: 14, capitalization };
    const full = calculateDepositValuation(deposit.principal, 14, deposit.annualRateBps, capitalization, true).interest;
    let previous = 0n;
    for (let day = 0; day < 440; day++) {
      const current = calculateDepositInterestToDate(deposit, new Date(2026, 6, 1 + day, 12));
      expect(current).toBeGreaterThanOrEqual(previous);
      expect(current).toBeLessThanOrEqual(full);
      previous = current;
    }
    expect(previous).toBe(full);
  });

  it('po pełnym miesiącu kapitalizacji są równe odsetkom dopisanym za ten miesiąc', () => {
    const monthly = { ...base, capitalization: 'MONTHLY' as const };
    expect(calculateDepositInterestToDate(monthly, at('2026-08-01'))).toBe(calculateDepositValuation(base.principal, 1, base.annualRateBps, 'MONTHLY', true).interest);
  });
});

const row = { id: 'd1', accountId: 'a1', bankName: 'Bank Demo', name: 'Lokata demo', principalMinor: '1000000', currency: 'PLN', annualRateBps: 600, startDate: at('2026-07-01').toISOString(), months: 6, capitalization: 'END', includeBelkaTax: true };
const serviceWith = (deposits: unknown[], payouts: unknown[] = []) => {
  const settings: Record<string, unknown[]> = { bank_deposits_v1: deposits, [SAVINGS_PAYOUTS_KEY]: payouts };
  const prisma = {
    account: { findMany: async () => [] },
    appSetting: { findUnique: async ({ where }: { where: { key: string } }) => settings[where.key] ? { value: JSON.stringify(settings[where.key]) } : null },
    transaction: { groupBy: async () => [], findMany: async () => [] }
  };
  const service = new FinanceService(prisma as unknown as ConstructorParameters<typeof FinanceService>[0]);
  vi.spyOn(service, 'portfolioSummary').mockResolvedValue({ positions: [], xtbAccounts: [], fxRatesPln: [{ currency: 'PLN', rate: 1 }] } as unknown as Awaited<ReturnType<FinanceService['portfolioSummary']>>);
  vi.spyOn(service, 'listBondValuations').mockResolvedValue([]);
  return service;
};

describe('dzisiejszy stan lokat na pulpicie', () => {
  afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

  it('trwająca lokata liczy tylko odsetki do dziś, a tabela nadal pokazuje cały okres', async () => {
    vi.useFakeTimers({ now: at('2026-10-01'), toFake: ['Date'] });
    const service = serviceWith([row]);
    const dashboard = await service.dashboard();
    expect(dashboard.depositsValue.amountMinor).toBe('1012150');
    const [deposit] = await service.listBankDeposits();
    expect(deposit).toMatchObject({ interestToDate: { amountMinor: '12150' }, accruedInterest: { amountMinor: '24300' }, tax: { amountMinor: '5700' }, projectedValue: { amountMinor: '1024300' }, isMatured: false });
    expect(deposit?.pln?.interestToDate.amountMinor).toBe('12150');
  });

  it('po zakończeniu lokaty kwota i podatek są takie jak dotąd', async () => {
    vi.useFakeTimers({ now: at('2027-01-02'), toFake: ['Date'] });
    const service = serviceWith([row]);
    expect((await service.dashboard()).depositsValue.amountMinor).toBe('1024300');
    expect((await service.listBankDeposits())[0]).toMatchObject({ interestToDate: { amountMinor: '24300' }, tax: { amountMinor: '5700' }, projectedValue: { amountMinor: '1024300' }, isMatured: true });
  });

  it('po częściowej wypłacie zostaje taka sama część odsetek do dziś, jaka część lokaty', async () => {
    vi.useFakeTimers({ now: at('2026-10-01'), toFake: ['Date'] });
    // Wypłacona połowa kwoty końcowej (10 243,00 zł): zostaje połowa z 121,50 zł.
    const payout = { kind: 'DEPOSIT', productId: 'd1', accountId: 'a1', amountMinor: '512150', currency: 'PLN', date: at('2026-09-15').toISOString(), transactionId: 't1', name: 'Lokata demo', isPartial: true };
    const service = serviceWith([row], [payout]);
    const [deposit] = await service.listBankDeposits();
    expect(deposit).toMatchObject({ principal: { amountMinor: '500000' }, accruedInterest: { amountMinor: '12150' }, interestToDate: { amountMinor: '6075' }, projectedValue: { amountMinor: '512150' } });
    expect((await service.dashboard()).depositsValue.amountMinor).toBe('506075');
  });

  it('po wypłacie całości nie zostaje nic', async () => {
    vi.useFakeTimers({ now: at('2027-02-01'), toFake: ['Date'] });
    const payout = { kind: 'DEPOSIT', productId: 'd1', accountId: 'a1', amountMinor: '1024300', currency: 'PLN', date: at('2027-01-02').toISOString(), transactionId: 't1', name: 'Lokata demo' };
    const service = serviceWith([row], [payout]);
    expect((await service.listBankDeposits())[0]).toMatchObject({ interestToDate: { amountMinor: '0' }, projectedValue: { amountMinor: '0' } });
    expect((await service.dashboard()).depositsValue.amountMinor).toBe('0');
  });

  it('lokatę w euro przelicza na złote także w odsetkach do dziś', async () => {
    vi.useFakeTimers({ now: at('2026-10-01'), toFake: ['Date'] });
    const fx = new FxContext();
    fx.rates.set('EUR', 4.2);
    vi.spyOn(ForeignExchange.prototype, 'current').mockResolvedValue(fx);
    const [deposit] = await serviceWith([{ ...row, currency: 'EUR' }]).listBankDeposits();
    expect(deposit).toMatchObject({ interestToDate: { amountMinor: '12150', currency: 'EUR' }, pln: { interestToDate: { amountMinor: '51030', currency: 'PLN' }, accruedInterest: { amountMinor: '102060' } } });
  });
});
