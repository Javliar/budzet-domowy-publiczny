import { convertMinorToPln } from '@shared/moneyConversion';
import type { MoneyDto } from '@shared/types/dto';

export function moneyPlnMinor(value:MoneyDto, rates:Map<string,number>):bigint | null {
  try { return convertMinorToPln(BigInt(value.amountMinor),value.currency,rates); } catch { return null; }
}
/** Source amounts stay native; only totals use the backend's PLN valuation. */
export function savingPlnMinor(row:any,key:string):bigint {
  const converted=row.pln?.[key];
  if (converted) return BigInt(converted.amountMinor);
  const source=row[key];
  return source?.currency === 'PLN' ? BigInt(source.amountMinor) : 0n;
}
