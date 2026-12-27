import { describe,expect,it,vi } from 'vitest';
import { ForeignExchange,FxContext } from './ForeignExchange';
import { convertBetweenRates } from './currencyConversion';

function store() {
  const rows=new Map<string,string>();
  return { rows, findUnique:vi.fn(async ({where}:any)=>rows.has(where.key) ? {value:rows.get(where.key)!} : null), upsert:vi.fn(async ({where,create}:any)=>{rows.set(where.key,create.value);}) };
}
describe('spójne kursy NBP',()=>{
  it('współdzieli równoległe zapytania historyczne',async()=>{
    const request=vi.fn(async()=>({code:'USD',rates:[{effectiveDate:'2026-01-02',mid:4}]}));
    const service=new ForeignExchange(undefined,request);
    const contexts=await Promise.all([service.historical([{currency:'USD',date:'2026-01-02'}]),service.historical([{currency:'USD',date:'2026-01-05'}])]);
    expect(request).toHaveBeenCalledTimes(1);
    expect(contexts.every(ctx=>ctx.convert(100n,'USD','2026-01-02')===400n)).toBe(true);
  });
  it('odrzuca nieprawidłowe daty i odpowiedź dla innej waluty',async()=>{
    const ctx=await new ForeignExchange(undefined,async()=>({code:'EUR',rates:[{effectiveDate:'2026-01-02',mid:4}]})).historical([{currency:'USD',date:'2026-01-02'}]);
    expect(ctx.convert(100n,'USD','2026-01-02')).toBe(0n);
    expect(ctx.status().complete).toBe(false);
    expect(ctx.convert(100n,'USD','2026-02-30')).toBe(0n);
  });
  it('nie gubi pobranego kursu, gdy zapis cache zawiedzie',async()=>{
    const db=store(); db.upsert.mockRejectedValue(new Error('Dysk'));
    const ctx=await new ForeignExchange(db,async()=>[{effectiveDate:'2026-01-02',rates:[{code:'USD',mid:4}]}]).current(['USD']);
    expect(ctx.convert(100n,'USD')).toBe(400n);
  });
  it('przelicza USD i EUR na PLN oraz zachowuje datę kursu',async ()=>{
    const fx=new ForeignExchange(undefined,async()=>[{effectiveDate:'2026-01-02',rates:[{code:'USD',mid:4},{code:'EUR',mid:4.5}]}]);
    const ctx=await fx.current(['USD','EUR']);
    expect(ctx.convert(100000n,'PLN')+ctx.convert(100000n,'USD')+ctx.convert(100000n,'EUR')).toBe(950000n);
    expect(ctx.status().rates).toContainEqual({currency:'USD',rate:4,date:'2026-01-02',mode:'CURRENT'});
  });
  it('nie pobiera nic dla PLN ani nie zmienia kwot źródłowych',async()=>{
    const request=vi.fn(); const ctx=await new ForeignExchange(undefined,request).current(['PLN']);
    expect(ctx.convert(-123n,'PLN')).toBe(-123n); expect(request).not.toHaveBeenCalled();
  });
  it('nie zastępuje brakującego kursu przelicznikiem 1:1; zgłasza niepełną sumę',async()=>{
    const ctx=await new ForeignExchange(undefined,async()=>{throw Error('offline');}).current(['USD']);
    expect(ctx.convert(10000n,'USD')).toBe(0n);
    expect(ctx.status().complete).toBe(false);
    expect(ctx.status().missingCurrencies).toEqual(['USD']);
  });
  it('działa offline z zapisanym kursem i pokazuje ostrzeżenie',async()=>{
    const db=store();
    await new ForeignExchange(db,async()=>[{effectiveDate:'2026-01-02',rates:[{code:'USD',mid:4}]}]).current(['USD']);
    const ctx=await new ForeignExchange(db,async()=>{throw Error('offline');}).current(['USD']);
    expect(ctx.convert(100n,'USD')).toBe(400n); expect(ctx.status().warnings.length).toBeGreaterThan(0);
  });
  it('wykorzystuje ostatni opublikowany kurs przed weekendem, nigdy kurs z przyszłości',async()=>{
    const request=vi.fn(async()=>({rates:[{effectiveDate:'2026-01-02',mid:4},{effectiveDate:'2026-01-05',mid:5}]}));
    const ctx=await new ForeignExchange(undefined,request).historical([{currency:'USD',date:'2026-01-04'}]);
    expect(ctx.convert(100n,'USD','2026-01-04')).toBe(400n);
    expect(ctx.convert(100n,'USD','2026-01-05')).toBe(500n);
    expect(request).toHaveBeenCalledTimes(1);
  });
  it('nie korzysta z dzisiejszego kursu zamiast brakującego historycznego',()=>{
    const ctx=new FxContext(); ctx.rates.set('USD',4);
    expect(ctx.convert(100n,'USD','2025-01-01')).toBe(0n); expect(ctx.status().complete).toBe(false);
  });
  it('nie używa kursu starszego niż okno wyszukiwania ani dla przyszłej daty',()=>{
    const ctx=new FxContext(); ctx.historical.set('USD',[{date:'2026-01-02',rate:4}]);
    expect(ctx.convert(100n,'USD','2026-02-01')).toBe(0n);
    expect(ctx.convert(100n,'USD','2099-01-01')).toBe(0n);
  });
  it('preferuje rzeczywistą kwotę PLN zapisaną w imporcie',()=>{
    const ctx=new FxContext();
    expect(ctx.transaction({amountMinor:100n,currency:'USD',amountBaseMinor:410n,bookingDate:new Date('2025-01-01')})).toBe(410n);
    expect(ctx.status().complete).toBe(true);
  });
  it('przelicza do waluty budżetu bez pośredniego zaokrąglenia',()=>{
    const ctx=new FxContext(); ctx.historical.set('USD',[{date:'2026-01-02',rate:4}]); ctx.historical.set('EUR',[{date:'2026-01-02',rate:5}]);
    expect(ctx.convert(100n,'EUR','2026-01-02','USD')).toBe(125n);
    expect(convertBetweenRates(-1n,3.5,1)).toBe(-4n);
    expect(convertBetweenRates(9007199254740993n,4,1)).toBe(36028797018963972n);
  });
  it('odczytuje zapisane kursy historyczne bez ponownego pobierania',async()=>{
    const db=store(),points=[{currency:'USD',date:'2026-01-04'}];
    await new ForeignExchange(db,async()=>({rates:[{effectiveDate:'2026-01-02',mid:4}]})).historical(points);
    const request=vi.fn(async()=>{throw Error('offline');});
    const ctx=await new ForeignExchange(db,request).historical(points);
    expect(ctx.convert(100n,'USD','2026-01-04')).toBe(400n); expect(request).not.toHaveBeenCalled();
  });
  it('dzieli zakresy na odcinki do 93 dni i nie powiela zapytań dla tej samej daty',async()=>{
    const urls:string[]=[];
    const fx=new ForeignExchange(undefined,async url=>{urls.push(url);return {rates:[{effectiveDate:'2025-01-02',mid:4}]};});
    await fx.historical([{currency:'USD',date:'2025-01-04'},{currency:'USD',date:'2025-01-04'},{currency:'USD',date:'2026-01-04'}]);
    expect(urls).toHaveLength(2);
    for (const url of urls) {
      const dates=url.match(/\d{4}-\d{2}-\d{2}/g)!;
      expect((Date.parse(dates[1]!)-Date.parse(dates[0]!))/86400000).toBeLessThan(93);
    }
  });
});
