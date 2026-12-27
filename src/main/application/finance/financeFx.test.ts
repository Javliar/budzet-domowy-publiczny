import { describe, expect, it, vi } from 'vitest';
import { FinanceService } from './FinanceService';
import { ForeignExchange } from './ForeignExchange';

describe('przeliczenia walut w usługach finansowych',()=>{
  it('porównuje budżet i jego wykonanie w PLN bez sumowania różnych walut',async()=>{
    const service=new FinanceService({monthlyBudget:{findMany:async()=>[{id:'b',year:2026,month:1,categoryId:'food',categoryName:'Żywność',currency:'USD',plannedMinor:10000n,rolloverMinor:0n}]},transaction:{findMany:async()=>[{currency:'USD',amountMinor:-1000n,amountBaseMinor:null,bookingDate:new Date('2026-01-02'),categoryId:'food'}]}} as any);
    vi.spyOn(service as any,'reportCategoryFilter').mockResolvedValue(undefined);
    (service as any).fx=new ForeignExchange(undefined,async url=>url.includes('/tables/') ? [{effectiveDate:'2026-01-02',rates:[{code:'USD',mid:4}]}] : {code:'USD',rates:[{effectiveDate:'2025-12-31',mid:3},{effectiveDate:'2026-01-02',mid:4}]});
    const rows=await service.budgetReport();
    expect(rows[0]?.planned).toEqual({amountMinor:'10000',currency:'USD'});
    expect(rows[0]?.pln?.planned).toEqual({amountMinor:'30000',currency:'PLN'});
    expect(rows[0]?.pln?.actual).toEqual({amountMinor:'4000',currency:'PLN'});
  });
  it('sumuje raport w PLN, zachowuje oryginał i preferuje kwotę rozliczenia banku',async()=>{
    const rows=[
      {id:'usd',currency:'USD',amountMinor:-10000n,amountBaseMinor:null,bookingDate:new Date('2026-01-02'),categoryId:'food',category:{name:'Żywność'},account:{name:'USD'},description:'Sklep'},
      {id:'eur',currency:'EUR',amountMinor:-10000n,amountBaseMinor:-47000n,bookingDate:new Date('2026-01-02'),categoryId:'food',category:{name:'Żywność'},account:{name:'EUR'},description:'Sklep'}
    ];
    const service=new FinanceService({transaction:{findMany:async()=>rows}} as any);
    vi.spyOn(service as any,'reportCategoryFilter').mockResolvedValue(undefined);
    (service as any).fx=new ForeignExchange(undefined,async()=>({code:'USD',rates:[{effectiveDate:'2026-01-02',mid:4}]}));
    const result=await service.report();
    expect(result.categories[0]?.amountMinor).toBe('87000');
    expect(result.categoryTransactions.find(row=>row.id==='usd')).toMatchObject({amountMinor:'10000',amountPlnMinor:'40000',currency:'USD'});
    expect(result.fx?.complete).toBe(true);
    expect(rows[0]?.amountMinor).toBe(-10000n);
  });
  it('przelicza każdą wpłatę i wypłatę brokera po kursie z jej dnia',async()=>{
    const service=new FinanceService({
      account:{findMany:async()=>[{id:'a',name:'USD',currency:'USD'}]},
      xtbCashOperation:{findMany:async()=>[
        {id:'1',accountId:'a',currency:'USD',amountMinor:10000n,type:'DEPOSIT',rawType:'Deposit',time:new Date('2026-01-02')},
        {id:'2',accountId:'a',currency:'USD',amountMinor:-2000n,type:'WITHDRAWAL',rawType:'Withdrawal',time:new Date('2026-01-05')}
      ]},trade:{findMany:async()=>[]},xtbClosedPosition:{findMany:async()=>[]}
    } as any);
    (service as any).fx=new ForeignExchange(undefined,async()=>({code:'USD',rates:[{effectiveDate:'2026-01-02',mid:4},{effectiveDate:'2026-01-05',mid:5}]}));
    const result=await (service as any).xtbAccountSummaries([]);
    expect(result[0].netDeposits).toEqual({amountMinor:'8000',currency:'USD'});
    expect(result[0].netDepositsPln).toEqual({amountMinor:'30000',currency:'PLN'});
    expect(result[0].fx.complete).toBe(true);
  });
});
