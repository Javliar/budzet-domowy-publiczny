/** Kandydaci symbolu w Yahoo Finance dla instrumentu z portfela, od najpewniejszego. */
export function yahooSymbolCandidates(input: { ticker: string; exchange?: string | null; providerSymbol?: string | null }): string[] {
  const ticker = input.ticker.trim().toUpperCase();
  const provider = input.providerSymbol?.trim().toUpperCase() || ticker;
  const candidates = new Set<string>();
  const add = (value?: string | null) => { const clean = value?.trim().toUpperCase(); if (clean) candidates.add(clean); };
  const base = ticker.split('.')[0] || ticker;
  const providerBase = provider.split('.')[0] || provider;
  // Jawny symbol dostawcy ma pierwszeństwo; bez niego goły ticker NIE jest pierwszy dla GPW/XETRA.
  if (input.providerSymbol?.trim()) add(provider);
  if (provider.endsWith('.PL')) add(`${providerBase}.WA`);
  if (ticker.endsWith('.PL')) add(`${base}.WA`);
  if (ticker.endsWith('.WA')) add(ticker);
  if (ticker.endsWith('.US')) add(base);
  if (ticker.endsWith('.DE')) add(`${base}.DE`);
  if (input.exchange === 'GPW') add(`${base}.WA`);
  if (input.exchange === 'USA') add(base);
  if (input.exchange === 'XETRA') add(`${base}.DE`);
  // Inne rynki tylko wtedy, gdy giełda jest nieznana — przy znanej giełdzie notowanie z innego rynku
  // to zwykle inna spółka (np. PEP i PEP.WA).
  const exchangeKnown = input.exchange === 'GPW' || input.exchange === 'USA' || input.exchange === 'XETRA';
  if (!ticker.includes('.')) {
    if (!exchangeKnown) { add(ticker); add(`${ticker}.WA`); add(`${ticker}.DE`); }
    else if (input.exchange === 'USA') add(ticker);
  }
  if (!exchangeKnown || input.exchange === 'USA' || ticker.includes('.')) add(ticker);
  return Array.from(candidates);
}
