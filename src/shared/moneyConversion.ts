/** Avoid floating-point money multiplication; NBP rates use at most four fractional digits. */
export function convertBetweenRates(amount: bigint, from: number, to: number): bigint {
  if (![from,to].every(r=>Number.isFinite(r) && r>0)) throw new Error('Nieprawidłowy kurs waluty.');
  const numerator=BigInt(Math.round(from*1000000)),denominator=BigInt(Math.round(to*1000000));
  if (!numerator || !denominator) throw new Error('Kurs jest zbyt mały do przeliczenia.');
  const absolute=amount<0n ? -amount : amount;
  const rounded=(absolute*numerator+denominator/2n)/denominator;
  return amount<0n ? -rounded : rounded;
}

export function convertMinorToPln(amountMinor: bigint, currency: string, rates: Map<string, number>): bigint {
  const code = currency.toUpperCase();
  if (code === 'PLN' || amountMinor === 0n) return amountMinor;
  const rate = rates.get(code);
  if (typeof rate !== 'number' || !Number.isFinite(rate) || rate <= 0 || rate > 1_000_000) {
    throw new Error(`Brak prawidłowego kursu ${code}/PLN. Sprawdź połączenie z internetem i odśwież dane. Kwota nie została przeliczona.`);
  }
  const scale = 1_000_000n;
  const scaledRate = BigInt(Math.round(rate * Number(scale)));
  if (scaledRate === 0n) throw new Error(`Kurs ${code}/PLN jest zbyt mały do przeliczenia.`);
  const absolute = amountMinor < 0n ? -amountMinor : amountMinor;
  const rounded = (absolute * scaledRate + scale / 2n) / scale;
  return amountMinor < 0n ? -rounded : rounded;
}
