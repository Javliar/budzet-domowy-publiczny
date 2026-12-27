import { describe,expect,it } from 'vitest';
import { calculateCurrentPortfolioMetrics,calculatePortfolioSnapshotMetrics } from './portfolioMetrics';
const money=(amountMinor:string,currency='PLN')=>({amountMinor,currency});
describe('wspólne kafle portfela i dashboardu',()=>{
  it('oznacza częściową sumę jako niepełną przy braku FX',()=>{
    const r=calculatePortfolioSnapshotMetrics({positions:[{accountId:'a',status:'OPEN',value:money('10000','USD'),pnl:money('1000','USD')}],xtbAccounts:[{accountId:'a',cashBalance:money('1000')}],fxRatesPln:[]});
    expect(r.complete).toBe(false);expect(r.missingCurrencies).toEqual(['USD']);expect(r.totalValueMinor).toBe(1000n);
  });
  it('brak notowania nie staje się pełną wyceną, a brak snapshotu nie oznacza 0 zł',()=>{
    expect(calculatePortfolioSnapshotMetrics(undefined).complete).toBe(false);
    expect(calculatePortfolioSnapshotMetrics({positions:[{accountId:'a',status:'OPEN',currentPrice:null,value:money('100'),pnl:money('0')}],xtbAccounts:[]}).complete).toBe(false);
  });
  it('pokazuje identyczną sumę na obu ekranach, także gdy starsze podsumowanie dashboardu jest inne',()=>{
    const snapshot={positions:[{accountId:'a',status:'OPEN',value:money('26870954'),pnl:money('1000000')}],xtbAccounts:[{accountId:'a',cashBalance:money('6573380')}],fxRatesPln:[]};
    const portfolio=calculatePortfolioSnapshotMetrics(snapshot);
    const dashboard=calculatePortfolioSnapshotMetrics(snapshot);
    expect(portfolio.totalValueMinor).toBe(33444334n);
    expect(dashboard).toEqual(portfolio);
  });
  it('bierze pozycje z jednej kanonicznej listy, a nie z nieaktualnej kopii pod kontem',()=>{
    const snapshot={positions:[{accountId:'a',status:'OPEN',value:money('10000'),pnl:money('1000')}],xtbAccounts:[{accountId:'a',cashBalance:money('500'),positions:[]}],fxRatesPln:[]};
    expect(calculatePortfolioSnapshotMetrics(snapshot).totalValueMinor).toBe(10500n);
  });
  it('oddziela zakres pojedynczego konta i poprawnie przelicza jego aktywa w innej walucie',()=>{
    const snapshot={positions:[{accountId:'a',status:'OPEN',value:money('10000','USD'),pnl:money('1000','USD')},{accountId:'b',status:'OPEN',value:money('100000'),pnl:money('10000')}],xtbAccounts:[{accountId:'a',cashBalance:money('500','PLN')},{accountId:'b',cashBalance:money('1000')}],fxRatesPln:[{currency:'USD',rate:4}]};
    expect(calculatePortfolioSnapshotMetrics(snapshot,'a').totalValueMinor).toBe(40500n);
    expect(calculatePortfolioSnapshotMetrics(snapshot).totalValueMinor).toBe(141500n);
  });
  it('sumuje otwarte pozycje i gotówkę bez ponownego dodawania zysku',()=>{
    const result=calculateCurrentPortfolioMetrics([
      {status:'OPEN',value:money('12000000'),pnl:money('2000000')},
      {status:'CLOSED',value:money('8000000'),pnl:money('3000000')}
    ],[money('500000')],amount=>BigInt(amount.amountMinor));
    expect(result.totalValueMinor).toBe(12500000n);
    expect(result.unrealizedPnlMinor).toBe(2000000n);
  });
  it('pokazuje samą gotówkę po zamknięciu wszystkich pozycji',()=>{
    expect(calculateCurrentPortfolioMetrics([],[money('50000')],m=>BigInt(m.amountMinor)).totalValueMinor).toBe(50000n);
  });
  it('uwzględnia ujemną gotówkę i niezrealizowaną stratę',()=>{
    const result=calculateCurrentPortfolioMetrics([{status:'OPEN',value:money('80000'),pnl:money('-20000')}],[money('-5000')],m=>BigInt(m.amountMinor));
    expect(result.totalValueMinor).toBe(75000n); expect(result.unrealizedPnlMinor).toBe(-20000n);
  });
});
