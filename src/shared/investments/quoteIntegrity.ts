export function quoteIntegrityReason(input:{ticker:string;providerSymbol?:string|null;exchange?:string|null;currency:string;source:string}):string|null {
  const source=input.source.toUpperCase();
  if(source.includes(':FX:')||source.includes(':UNIT'))return null;
  if(!['YAHOO','STOOQ','YAHOO:PREVIOUS_CLOSE','STOOQ:PREVIOUS_CLOSE'].includes(source))return null;
  const us=/\.US$/i.test(input.ticker)||/\.US$/i.test(input.providerSymbol??'')||/^(NASDAQ|NYSE|USA|US)$/i.test(input.exchange??'');
  if(us&&input.currency!=='USD')return 'Starsze notowanie rynku USA zapisano bez oznaczenia przeliczenia waluty. Sprawdź cenę i odśwież ją przed użyciem wyceny.';
  if(/\.L$/i.test(input.providerSymbol??input.ticker)&&input.currency==='GBP'&&source.startsWith('YAHOO'))return 'Starsze notowanie z Londynu wymaga sprawdzenia, czy cenę podano w funtach, czy w pensach.';
  return null;
}
