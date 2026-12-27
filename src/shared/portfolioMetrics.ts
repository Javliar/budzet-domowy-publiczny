import type { MoneyDto } from './types/dto';
import { convertBetweenRates } from './moneyConversion';

/** Próg udziału jednej spółki w portfelu (%), od którego dashboard ostrzega o koncentracji. */
export function concentrationLimit(profile: 'DEFENSIVE' | 'BALANCED' | 'AGGRESSIVE'): number {
  return profile === 'DEFENSIVE' ? 20 : profile === 'AGGRESSIVE' ? 35 : 25;
}

/** Current holdings already include unrealized P/L. Never add sale proceeds or P/L again. */
export function calculateCurrentPortfolioMetrics(
  positions:Array<{status:string;value:MoneyDto;pnl:MoneyDto}>,
  cashBalances:MoneyDto[],
  convert:(amount:MoneyDto)=>bigint
) {
  let positionsValueMinor=0n,unrealizedPnlMinor=0n;
  for (const position of positions) {
    if (position.status!=='OPEN') continue;
    positionsValueMinor+=convert(position.value);
    unrealizedPnlMinor+=convert(position.pnl);
  }
  const cashMinor=cashBalances.reduce((sum,amount)=>sum+convert(amount),0n);
  return {positionsValueMinor,cashMinor,totalValueMinor:positionsValueMinor+cashMinor,unrealizedPnlMinor};
}

type Snapshot={
  positions:Array<{accountId:string;status:string;value:MoneyDto;pnl:MoneyDto;currentPrice?:unknown}>;
  xtbAccounts:Array<{accountId?:string;cashBalance:MoneyDto;fx?:{complete:boolean}}>;
  fxRatesPln?:Array<{currency:string;rate:number}>;
};
/** Both screens consume the same portfolio query snapshot, never a separate dashboard cache. */
export function calculatePortfolioSnapshotMetrics(snapshot:Snapshot | undefined,accountId?:string) {
  const positions=(snapshot?.positions ?? []).filter(p=>!accountId || p.accountId===accountId);
  const accounts=(snapshot?.xtbAccounts ?? []).filter(a=>!accountId || a.accountId===accountId);
  const currency=accountId ? accounts[0]?.cashBalance.currency ?? positions[0]?.value.currency ?? 'PLN' : 'PLN';
  const rates=new Map(snapshot?.fxRatesPln?.map(r=>[r.currency,r.rate])); rates.set('PLN',1);
  const missingCurrencies=new Set<string>();
  const missingPrices=positions.filter(p=>p.status==='OPEN' && 'currentPrice' in p && p.currentPrice===null).length;
  const metrics=calculateCurrentPortfolioMetrics(positions,accounts.map(a=>a.cashBalance),amount=>{
    if (amount.currency===currency || BigInt(amount.amountMinor)===0n) return BigInt(amount.amountMinor);
    const from=rates.get(amount.currency),to=rates.get(currency);
    if (!from || !to || !Number.isFinite(from) || !Number.isFinite(to) || from<=0 || to<=0) {
      if (!from || !Number.isFinite(from) || from<=0) missingCurrencies.add(amount.currency);
      if (!to || !Number.isFinite(to) || to<=0) missingCurrencies.add(currency);
      return 0n;
    }
    return convertBetweenRates(BigInt(amount.amountMinor),from,to);
  });
  return {...metrics,currency,complete:Boolean(snapshot) && missingCurrencies.size===0 && missingPrices===0,flowsComplete:accounts.every(a=>a.fx?.complete!==false),missingCurrencies:[...missingCurrencies].sort(),missingPrices};
}
