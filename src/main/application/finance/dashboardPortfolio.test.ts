import { describe, expect, it, vi } from 'vitest';
import { FinanceService } from './FinanceService';

const setup = (portfolio: any) => {
  const service = new FinanceService({
    account: { findMany: async () => [] },
    appSetting: { findUnique: async () => null },
    transaction: { groupBy: async () => [{currency:'PLN', _sum: { amountMinor: 500n }}], findMany: async () => [] }
  } as any);
  vi.spyOn(service, 'portfolioSummary').mockResolvedValue(portfolio);
  vi.spyOn(service, 'listBondValuations').mockResolvedValue([]);
  vi.spyOn(service, 'listBankDeposits').mockResolvedValue([]);
  return service;
};
const money = (amountMinor: string, currency = 'PLN') => ({ amountMinor, currency });
describe('rzeczywista wartość portfela na dashboardzie', () => {
  it('wyklucza pozycje kont usuniętych i innych niż inwestycyjne już przy odczycie bazy',async()=>{
    const findMany=vi.fn(async()=>[]);
    const service=new FinanceService({position:{findMany},trade:{findMany:async()=>[]}} as any);
    vi.spyOn(service as any,'openPositionCostBasis').mockResolvedValue(new Map());
    vi.spyOn(service as any,'openPositionLots').mockResolvedValue(new Map());
    vi.spyOn(service as any,'xtbAccountSummaries').mockResolvedValue([]);
    await service.portfolioSummary();
    expect(findMany).toHaveBeenCalledWith(expect.objectContaining({where:{account:{type:'INVESTMENT',deletedAt:null}}}));
  });
  it('nie ukrywa błędu wyliczenia portfela jako zerowego majątku', async () => {
    const service = setup({});
    vi.spyOn(service, 'portfolioSummary').mockRejectedValue(new Error('Brak danych portfela'));
    await expect(service.dashboard()).rejects.toThrow('Brak danych portfela');
  });
  it('nie dodaje niezrealizowanego zysku do ceny rynkowej drugi raz i uwzględnia gotówkę', async () => {
    const result = await setup({
      positions: [{ status: 'OPEN', value: money('12000'), pnl: money('2000') }, { status: 'CLOSED', value: money('0'), pnl: money('9000') }],
      xtbAccounts: [{ cashBalance: money('1000'), netDeposits: money('10000') }],
      fxRatesPln: [{ currency: 'PLN', rate: 1 }]
    }).dashboard();
    expect(result.portfolioValue.amountMinor).toBe('13000');
    expect(result.portfolioPnl.amountMinor).toBe('2000');
    expect(result.portfolioCashPln?.amountMinor).toBe('1000');
    expect(result.portfolioNetDepositsPln?.amountMinor).toBe('10000');
    expect(result.netWorth.amountMinor).toBe('13500');
  });
  it('przelicza pozycje, gotówkę oraz wpłaty netto z różnych walut na PLN', async () => {
    const result = await setup({
      positions: [{ status: 'OPEN', value: money('10000', 'USD'), pnl: money('1000', 'USD') }, { status: 'OPEN', value: money('5000'), pnl: money('-500') }],
      xtbAccounts: [{ cashBalance: money('2000', 'USD'), netDeposits: money('11000', 'USD') }, { cashBalance: money('1000'), netDeposits: money('6000') }],
      fxRatesPln: [{ currency: 'PLN', rate: 1 }, { currency: 'USD', rate: 4 }]
    }).dashboard();
    expect(result.portfolioValue.amountMinor).toBe('54000');
    expect(result.portfolioPnl.amountMinor).toBe('3500');
    expect(result.portfolioNetDepositsPln?.amountMinor).toBe('50000');
  });
  it('pokazuje gotówkę na pustym portfelu, także gdy wpłaty netto są ujemne po wypłatach', async () => {
    const result = await setup({ positions: [], xtbAccounts: [{ cashBalance: money('3000'), netDeposits: money('-1000') }], fxRatesPln: [{ currency: 'PLN', rate: 1 }] }).dashboard();
    expect(result.portfolioValue.amountMinor).toBe('3000');
    expect(result.portfolioPnl.amountMinor).toBe('0');
    expect(result.portfolioNetDepositsPln?.amountMinor).toBe('-1000');
  });
});
