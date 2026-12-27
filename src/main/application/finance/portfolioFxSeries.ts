import type { PortfolioAccountSeriesPointDto } from '@shared/types/dto';
import { FxContext,fxDate } from './ForeignExchange';

export function periodEndDate(period:string,today=fxDate(new Date())):string {
  let date:string;
  if (/^\d{4}$/.test(period)) date=period+'-12-31';
  else if (/^\d{4}-\d{2}$/.test(period)) date=new Date(Date.UTC(Number(period.slice(0,4)),Number(period.slice(5)),0)).toISOString().slice(0,10);
  else if (/^\d{4}-W\d{2}$/.test(period)) {
    const jan4=new Date(Date.UTC(Number(period.slice(0,4)),0,4));
    jan4.setUTCDate(jan4.getUTCDate()-((jan4.getUTCDay()+6)%7)+(Number(period.slice(6))-1)*7+6);
    date=jan4.toISOString().slice(0,10);
  } else date=period.slice(0,10);
  return date>today ? today : date;
}

type Flow={accountId:string;currency:string;amountMinor:bigint | string;time:Date | string};
type Timeline=Array<{date:string;amount:bigint}>;
function timelines(flows:Flow[],fx:FxContext):Map<string,Timeline> {
  const result=new Map<string,Timeline>();
  for (const flow of flows.slice().sort((a,b)=>fxDate(a.time).localeCompare(fxDate(b.time)))) {
    const rows=result.get(flow.accountId) ?? [];
    const date=fxDate(flow.time);
    rows.push({date,amount:(rows.at(-1)?.amount ?? 0n)+fx.convert(BigInt(flow.amountMinor),flow.currency,date)});
    result.set(flow.accountId,rows);
  }
  return result;
}
function atDate(rows:Timeline,date:string):bigint {
  let left=0,right=rows.length;
  while(left<right) { const middle=Math.floor((left+right)/2); if(rows[middle]!.date<=date)left=middle+1;else right=middle; }
  return rows[left-1]?.amount ?? 0n;
}
/** Funding is converted on each actual flow date, not revalued at every period end. */
export function convertPortfolioSeries(
  series:{daily:PortfolioAccountSeriesPointDto[];monthly:PortfolioAccountSeriesPointDto[];weekly:PortfolioAccountSeriesPointDto[];yearly:PortfolioAccountSeriesPointDto[]},
  funding:Flow[],realized:Flow[],fx:FxContext
) {
  const deposits=timelines(funding,fx),profits=timelines(realized,fx);
  const convert=(rows:PortfolioAccountSeriesPointDto[])=>rows.map(row=>{
    const date=periodEndDate(row.period);
    return {...row,pln:{
      accountValueMinor:fx.convert(BigInt(row.accountValueMinor),row.currency,date).toString(),
      netDepositsMinor:atDate(deposits.get(row.accountId ?? '') ?? [],date).toString(),
      profitLossMinor:atDate(profits.get(row.accountId ?? '') ?? [],date).toString()
    }};
  });
  return {daily:convert(series.daily),monthly:convert(series.monthly),weekly:convert(series.weekly),yearly:convert(series.yearly)};
}
