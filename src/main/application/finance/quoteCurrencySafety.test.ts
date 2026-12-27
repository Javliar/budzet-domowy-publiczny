import { describe,it,expect,vi,afterEach } from 'vitest';
import { FinanceService } from './FinanceService';
afterEach(()=>vi.unstubAllGlobals());
function fixture(currency='USD',instrumentCurrency='PLN',withFx=true,price=300){
  const writes:any[]=[];
  vi.stubGlobal('fetch',vi.fn(async(url:unknown)=>new Response(JSON.stringify(String(url).includes('api.nbp.pl')?
    [{effectiveDate:'2026-11-13',rates:withFx?[{code:'USD',mid:4},{code:'GBP',mid:5}]:[]}]:
    {chart:{result:[{meta:{currency,regularMarketPrice:price,previousClose:price*.9,regularMarketTime:Date.parse('2026-11-12T21:00:00Z')/1000}}]}}),{status:200})));
  const prisma={instrument:{findMany:async()=>[{id:'i',ticker:'AAPL.US',name:'Test',currency:instrumentCurrency,exchange:'NASDAQ',quoteProvider:'YAHOO',providerSymbol:'AAPL'}]},position:{findMany:async()=>[]},priceQuote:{deleteMany:async()=>({count:0}),upsert:async(args:any)=>{writes.push(args.create);return args.create;}}};
  return {service:new FinanceService(prisma as any),writes};
}
describe('Bezpieczny zapis waluty notowania',()=>{
  it('jawnie przelicza USD do PLN zamiast zamieniać etykietę',async()=>{const {service,writes}=fixture();const r=await service.refreshMarketPrices();expect(r.items[0]?.status).toBe('OK');expect(r.items[0]?.price).toEqual({amountMinor:'120000',currency:'PLN'});expect(writes[0].source).toContain('FX:USD/PLN');expect(writes[0].closeMinor).toBe(120000n);});
  it('bez FX nie zapisuje żadnej z cen i nie nadpisuje starszych notowań',async()=>{const {service,writes}=fixture('USD','PLN',false);const r=await service.refreshMarketPrices();expect(r.items[0]?.status).toBe('ERROR');expect(writes).toHaveLength(0);});
  it('pensy brytyjskie przelicza na funty przed zapisem',async()=>{const {service,writes}=fixture('GBp','GBP',true,250);const r=await service.refreshMarketPrices();expect(r.items[0]?.price).toEqual({amountMinor:'250',currency:'GBP'});expect(writes[0].closeMinor).toBe(250n);});
  it('brak waluty dostawcy nie jest domyślnym USD ani PLN',async()=>{const {service,writes}=fixture('','PLN');const r=await service.refreshMarketPrices();expect(r.items[0]?.status).toBe('ERROR');expect(writes).toHaveLength(0);});
});
