import { describe, expect, it } from 'vitest';
import { FxContext } from './ForeignExchange';
import { convertPortfolioSeries, periodEndDate } from './portfolioFxSeries';

describe('historyczna wartość portfela w PLN',()=>{
  it('nie przelicza dawnych wpłat po nowym kursie',()=>{
    const fx=new FxContext();
    fx.historical.set('USD',[{date:'2026-01-02',rate:4},{date:'2026-01-30',rate:5}]);
    const point={accountId:'a',accountName:'USD',currency:'USD',period:'2026-01',accountValueMinor:'10000',netDepositsMinor:'10000',profitLossMinor:'0'};
    const result=convertPortfolioSeries({daily:[],monthly:[point],weekly:[],yearly:[]},[{accountId:'a',currency:'USD',amountMinor:10000n,time:'2026-01-02'}],[],fx);
    expect(result.monthly[0]?.pln).toEqual({accountValueMinor:'50000',netDepositsMinor:'40000',profitLossMinor:'0'});
    expect(result.monthly[0]?.accountValueMinor).toBe('10000');
    expect(fx.status().complete).toBe(true);
  });
  it('uwzględnia wypłaty i nie wlicza przyszłych operacji',()=>{
    const fx=new FxContext();
    const point={accountId:'a',accountName:'PLN',currency:'PLN',period:'2026-01-10',accountValueMinor:'6000',netDepositsMinor:'6000',profitLossMinor:'0'};
    const result=convertPortfolioSeries({daily:[point],monthly:[],weekly:[],yearly:[]},[
      {accountId:'a',currency:'PLN',amountMinor:10000n,time:'2026-01-01'},
      {accountId:'a',currency:'PLN',amountMinor:-4000n,time:'2026-01-05'},
      {accountId:'a',currency:'PLN',amountMinor:50000n,time:'2026-02-01'}
    ],[],fx);
    expect(result.daily[0]?.pln?.netDepositsMinor).toBe('6000');
  });
  it('rozpoznaje koniec tygodnia ISO i ogranicza daty do dnia wyceny',()=>{
    expect(periodEndDate('2026-W01','2026-10-11')).toBe('2026-01-04');
    expect(periodEndDate('2026-02','2026-10-11')).toBe('2026-02-28');
    expect(periodEndDate('2026','2026-10-11')).toBe('2026-10-11');
  });
});
