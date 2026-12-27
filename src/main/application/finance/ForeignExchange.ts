import { fetchMarketResponse, mapWithConcurrency } from '@main/infrastructure/market/limitedFetch';
import { convertBetweenRates } from './currencyConversion';
import type { FxStatusDto } from '@shared/types/dto';

type Rate = { date:string; rate:number };
type Store = { findUnique(args:any):Promise<{value:string} | null>; upsert(args:any):Promise<any> };
type Point = {currency?:string; date:Date | string};
const DAY = 86400000, FIRST_DATE = '2002-01-02';
export const fxDate = (value:Date | string):string => value instanceof Date ? (Number.isFinite(value.getTime()) ? value.toISOString().slice(0,10) : '') : value.slice(0,10);
const codeOf = (currency?:string) => (currency || 'PLN').toUpperCase();
const validRate = (value:unknown):value is number => typeof value === 'number' && Number.isFinite(value) && value > 0 && value <= 1000000;
const validDate = (value:unknown):value is string => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0,10)===value;

export class FxContext {
  readonly rates = new Map<string,number>([['PLN',1]]);
  readonly currentDates = new Map<string,string>();
  readonly historical = new Map<string,Rate[]>();
  private readonly warnings = new Set<string>();
  private readonly missing = new Set<string>();
  private readonly used = new Map<string,FxStatusDto['rates'][number]>();
  warn(message:string):void { this.warnings.add(message); }
  include(status?:FxStatusDto):void {
    if (!status) return;
    status.warnings.forEach(message=>this.warnings.add(message));
    status.missingCurrencies.forEach(code=>this.missing.add(code));
    status.rates.forEach(rate=>this.used.set(`${rate.currency}:${rate.date}:${rate.mode}`,rate));
  }
  status():FxStatusDto {
    const warnings=[...this.warnings].slice(0,8);
    if (this.warnings.size>8) warnings.push(`Brak kursów dotyczy także ${this.warnings.size-8} innych przeliczeń. Sprawdź połączenie z internetem i odśwież dane.`);
    return {complete:!this.missing.size,source:'NBP',missingCurrencies:[...this.missing].sort(),warnings,rates:[...this.used.values()]};
  }
  private rate(currency:string, date?:string):Rate | null {
    if (currency === 'PLN') return {date:date || '',rate:1};
    if (date !== undefined) {
      if (!validDate(date) || date > fxDate(new Date())) return null;
      // Last publication on/before the event date; never substitute today's rate.
      const rows=this.historical.get(currency) ?? [];
      let left=0,right=rows.length;
      while (left<right) { const middle=Math.floor((left+right)/2); if (rows[middle]!.date<=date) left=middle+1; else right=middle; }
      const row=rows[left-1];
      return row && Date.parse(date)-Date.parse(row.date)<=10*DAY ? row : null;
    }
    const rate = this.rates.get(currency);
    return validRate(rate) ? {date:this.currentDates.get(currency) || '',rate} : null;
  }
  convert(amount:bigint, currency?:string, date?:Date | string, targetCurrency='PLN'):bigint {
    const source=codeOf(currency), target=codeOf(targetCurrency);
    if (source === target || amount === 0n) return amount;
    const day=date === undefined ? undefined : fxDate(date);
    const from=this.rate(source,day), to=this.rate(target,day);
    if (!from || !to) {
      for (const [code,rate] of [[source,from],[target,to]] as const) if (!rate) this.missing.add(code);
      this.warn(`Niepełne dane: brak kursu ${!from ? source : target}/PLN${day !== undefined ? ' dla '+day : ''}. Kwoty bez kursu nie są uwzględnione w sumie.`);
      return 0n;
    }
    for (const [code,rate] of [[source,from],[target,to]] as const) if (code !== 'PLN') this.used.set(`${code}:${rate.date}:${day === undefined ? 'CURRENT' : 'HISTORICAL'}`, {currency:code,rate:rate.rate,date:rate.date || null,mode:day === undefined ? 'CURRENT' : 'HISTORICAL'});
    return convertBetweenRates(amount,from.rate,to.rate);
  }
  transaction(tx:{amountMinor:bigint | string;currency?:string;amountBaseMinor?:bigint | string | null;bookingDate:Date}, target='PLN'):bigint {
    if (target === 'PLN' && tx.amountBaseMinor != null) return BigInt(tx.amountBaseMinor);
    return this.convert(BigInt(tx.amountMinor),tx.currency,tx.bookingDate,target);
  }
}

/** Per-profile persisted NBP cache. Original transactions are never modified. */
export class ForeignExchange {
  private latest:{expires:number;rates:Map<string,Rate>;stale:boolean} | null=null;
  private request:Promise<void> | null=null;
  private readonly blocks=new Map<string,{through:string;rates:Rate[]}>();
  private readonly blockRequests=new Map<string,Promise<any>>();
  constructor(private readonly store?:Store, private readonly requestJson:(url:string)=>Promise<unknown>=async url=>{
    const response=await fetchMarketResponse(url,{headers:{accept:'application/json'}});
    if (!response.ok) throw new Error(`NBP ${response.status}`);
    return response.json();
  }) {}
  private async read(key:string):Promise<any> { try { const row=await this.store?.findUnique({where:{key}}); return row ? JSON.parse(row.value) : null; } catch { return null; } }
  private async write(key:string,value:unknown):Promise<void> {
    if (!this.store?.upsert) return;
    const json=JSON.stringify(value);
    try { await this.store.upsert({where:{key},create:{key,value:json,updatedAt:new Date()},update:{value:json,updatedAt:new Date()}}); } catch { /* A cache failure must not discard valid rates already downloaded. */ }
  }
  async current(currencies:string[]=[],seed?:Array<{currency:string;rate:number;date?:string}>):Promise<FxContext> {
    const ctx=new FxContext();
    if (seed?.length) {
      for (const row of seed) if (validRate(row.rate)) { ctx.rates.set(codeOf(row.currency),row.rate); if (row.date) ctx.currentDates.set(codeOf(row.currency),row.date); }
      if (currencies.every(c=>codeOf(c)==='PLN' || ctx.rates.has(codeOf(c)))) return ctx;
    }
    if (!currencies.some(c=>codeOf(c)!=='PLN')) return ctx;
    if (!this.latest || this.latest.expires<=Date.now()) { this.request ??= this.loadCurrent().finally(()=>{this.request=null;}); await this.request; }
    for (const [code,row] of this.latest?.rates ?? []) { ctx.rates.set(code,row.rate); ctx.currentDates.set(code,row.date); }
    if (this.latest?.stale) ctx.warn('Nie udało się odświeżyć kursów. Wycena korzysta z ostatnich zapisanych kursów NBP; sprawdź ich daty.');
    return ctx;
  }
  private async loadCurrent():Promise<void> {
    const rates=new Map<string,Rate>();
    try {
      const tables=await this.requestJson('https://api.nbp.pl/api/exchangerates/tables/A/?format=json');
      if (!Array.isArray(tables) || !validDate(tables[0]?.effectiveDate) || tables[0].effectiveDate>fxDate(new Date())) throw new Error('Nieprawidłowa tabela NBP');
      for (const row of tables[0].rates ?? []) if (typeof row.code==='string' && validRate(row.mid)) rates.set(codeOf(row.code),{date:tables[0].effectiveDate,rate:row.mid});
      if (!rates.size) throw new Error('Pusta tabela NBP');
      await this.write('fx_current_v1',[...rates].map(([currency,row])=>({currency,...row})));
      this.latest={expires:Date.now()+30*60*1000,rates,stale:false};
    } catch {
      const saved=await this.read('fx_current_v1');
      if (Array.isArray(saved)) for (const row of saved) if (typeof row.currency==='string' && validDate(row.date) && row.date<=fxDate(new Date()) && validRate(row.rate)) rates.set(codeOf(row.currency),{date:row.date,rate:row.rate});
      this.latest={expires:Date.now()+30000,rates,stale:true};
    }
  }
  async historical(points:Point[],ctx=new FxContext()):Promise<FxContext> {
    const today=fxDate(new Date());
    const tasks=new Map<string,{currency:string;block:number;needed:string}>();
    for (const point of points) {
      const currency=codeOf(point.currency),date=fxDate(point.date);
      if (currency==='PLN' || !/^[A-Z]{3}$/.test(currency) || !validDate(date) || date<FIRST_DATE || date>today) continue;
      const block=Math.floor(Date.parse(date)/(84*DAY)),key=`fx_history_${currency}_${block}_v1`;
      const previous=tasks.get(key);
      tasks.set(key,{currency,block,needed:previous && previous.needed>date ? previous.needed : date});
    }
    await mapWithConcurrency([...tasks],2,async ([key,task])=>{
      let pending=this.blockRequests.get(key);
      if (!pending) {
        pending=this.loadBlock(key,task,today).finally(()=>this.blockRequests.delete(key));
        this.blockRequests.set(key,pending);
      }
      const saved=await pending;
      if (saved?.rates) {
        const combined=[...(ctx.historical.get(task.currency) ?? []),...saved.rates];
        ctx.historical.set(task.currency,[...new Map<string,Rate>(combined.map((r:Rate)=>[r.date,r])).values()].sort((a,b)=>a.date.localeCompare(b.date)));
      }
    });
    return ctx;
  }
  private async loadBlock(key:string,task:{currency:string;block:number;needed:string},today:string):Promise<any> {
      let saved=this.blocks.get(key) ?? await this.read(key);
      const valid=saved && validDate(saved.through) && Array.isArray(saved.rates) && saved.rates.every((r:Rate)=>validDate(r.date) && validRate(r.rate));
      if (!valid || saved.through<task.needed) {
        const from=new Date(task.block*84*DAY-8*DAY).toISOString().slice(0,10);
        const end=new Date((task.block*84+83)*DAY).toISOString().slice(0,10),through=end<today ? end : today;
        try {
          const data=await this.requestJson(`https://api.nbp.pl/api/exchangerates/rates/A/${task.currency}/${from<FIRST_DATE ? FIRST_DATE : from}/${through}/?format=json`) as any;
          if (data?.code && data.code!==task.currency) throw new Error('Nieprawidłowa waluta NBP');
          const rows:Rate[]=(Array.isArray(data?.rates) ? data.rates : []).filter((r:any)=>validDate(r.effectiveDate) && validRate(r.mid) && r.effectiveDate<=through && r.effectiveDate>=from).map((r:any)=>({date:r.effectiveDate,rate:r.mid}));
          if (!rows.length) throw new Error('Brak kursów');
          saved={through,rates:rows}; await this.write(key,saved); this.blocks.set(key,saved);
        } catch { if (!valid) saved=null; }
      } else this.blocks.set(key,saved);
      return saved;
  }
}
