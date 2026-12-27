import { CurrencyCode, isValidCurrencyCode, minorUnitExponent, minorUnitFactor } from './Currency';

/**
 * Money — Value Object reprezentujacy kwote.
 * Kwota przechowywana WYLACZNIE jako liczba calkowita jednostek minor (np. grosze),
 * co eliminuje bledy zaokraglen typowe dla liczb zmiennoprzecinkowych.
 *
 * Niezmiennik: amountMinor jest BigInt; operacje arytmetyczne tylko w tej samej walucie.
 */
export class Money {
  private constructor(
    public readonly amountMinor: bigint,
    public readonly currency: CurrencyCode
  ) {}

  /** Tworzy Money z jednostek minor (grosze). */
  static ofMinor(amountMinor: bigint | number | string, currency: CurrencyCode): Money {
    if (!isValidCurrencyCode(currency)) {
      throw new Error(`Nieprawidłowy kod waluty: "${currency}"`);
    }
    const minor = Money.toBigInt(amountMinor);
    return new Money(minor, currency.toUpperCase());
  }

  /** Tworzy Money z jednostek major (np. zlote) — zaokraglajac do najblizszej jednostki minor. */
  static ofMajor(amountMajor: number | string, currency: CurrencyCode): Money {
    if (!isValidCurrencyCode(currency)) {
      throw new Error(`Nieprawidłowy kod waluty: "${currency}"`);
    }
    const exponent = minorUnitExponent(currency);
    const minor = Money.majorStringToMinor(String(amountMajor), exponent);
    return new Money(minor, currency.toUpperCase());
  }

  static zero(currency: CurrencyCode): Money {
    return Money.ofMinor(0n, currency);
  }

  add(other: Money): Money {
    this.assertSameCurrency(other);
    return new Money(this.amountMinor + other.amountMinor, this.currency);
  }

  subtract(other: Money): Money {
    this.assertSameCurrency(other);
    return new Money(this.amountMinor - other.amountMinor, this.currency);
  }

  /** Mnozenie przez skalar (np. ilosc). Zaokraglenie matematyczne (half away from zero). */
  multiply(scalar: number): Money {
    const result = Money.roundedMul(this.amountMinor, scalar);
    return new Money(result, this.currency);
  }

  negate(): Money {
    return new Money(-this.amountMinor, this.currency);
  }

  abs(): Money {
    return new Money(this.amountMinor < 0n ? -this.amountMinor : this.amountMinor, this.currency);
  }

  isZero(): boolean {
    return this.amountMinor === 0n;
  }

  isNegative(): boolean {
    return this.amountMinor < 0n;
  }

  isPositive(): boolean {
    return this.amountMinor > 0n;
  }

  equals(other: Money): boolean {
    return this.currency === other.currency && this.amountMinor === other.amountMinor;
  }

  /** -1 | 0 | 1 */
  compareTo(other: Money): number {
    this.assertSameCurrency(other);
    if (this.amountMinor < other.amountMinor) return -1;
    if (this.amountMinor > other.amountMinor) return 1;
    return 0;
  }

  /**
   * Rozdziela kwote wg podanych wag bez gubienia jednostek minor (largest remainder).
   * Suma wynikow zawsze rowna sie kwocie wejsciowej.
   */
  allocate(weights: number[]): Money[] {
    if (weights.length === 0) throw new Error('allocate() wymaga co najmniej jednej wagi');
    if (weights.some((w) => w < 0)) throw new Error('allocate() nie przyjmuje wag ujemnych');
    const total = weights.reduce((a, b) => a + b, 0);
    if (total <= 0) throw new Error('allocate() wymaga dodatniej sumy wag');

    const shares = weights.map((w) => {
      const exact = (this.amountMinor * BigInt(Math.round(w * 1_000_000))) / BigInt(Math.round(total * 1_000_000));
      return exact;
    });
    let distributed = shares.reduce((a, b) => a + b, 0n);
    let remainder = this.amountMinor - distributed;

    // Reszte (w jednostkach minor) dorzucamy po 1 do kolejnych pozycji.
    const step = remainder >= 0n ? 1n : -1n;
    let i = 0;
    while (remainder !== 0n) {
      shares[i % shares.length] = (shares[i % shares.length] ?? 0n) + step;
      remainder -= step;
      i++;
    }
    return shares.map((s) => new Money(s, this.currency));
  }

  /** Wartosc w jednostkach major jako string (bez separatorow tysiecy). */
  toMajorString(): string {
    const exponent = minorUnitExponent(this.currency);
    if (exponent === 0) return this.amountMinor.toString();
    const negative = this.amountMinor < 0n;
    const digits = (negative ? -this.amountMinor : this.amountMinor).toString().padStart(exponent + 1, '0');
    const intPart = digits.slice(0, digits.length - exponent);
    const fracPart = digits.slice(digits.length - exponent);
    return `${negative ? '-' : ''}${intPart}.${fracPart}`;
  }

  /** Wartosc w jednostkach major jako number — TYLKO do wyswietlania, nie do obliczen. */
  toMajorNumber(): number {
    return Number(this.toMajorString());
  }

  /** Formatowanie lokalne (np. "1 234,56 zl"). */
  format(locale = 'pl-PL'): string {
    return new Intl.NumberFormat(locale, {
      style: 'currency',
      currency: this.currency,
      minimumFractionDigits: minorUnitExponent(this.currency)
    }).format(this.toMajorNumber());
  }

  toJSON(): { amountMinor: string; currency: string } {
    return { amountMinor: this.amountMinor.toString(), currency: this.currency };
  }

  // ── pomocnicze ──
  private assertSameCurrency(other: Money): void {
    if (this.currency !== other.currency) {
      throw new Error(`Niezgodne waluty: ${this.currency} vs ${other.currency}`);
    }
  }

  private static toBigInt(v: bigint | number | string): bigint {
    if (typeof v === 'bigint') return v;
    if (typeof v === 'number') {
      if (!Number.isInteger(v)) {
        throw new Error(`Jednostki minor musza byc liczba calkowita, otrzymano: ${v}`);
      }
      return BigInt(v);
    }
    if (!/^-?\d+$/.test(v.trim())) {
      throw new Error(`Nieprawidłowa wartość minor: "${v}"`);
    }
    return BigInt(v.trim());
  }

  private static majorStringToMinor(input: string, exponent: number): bigint {
    const s = input.trim().replace(',', '.');
    if (!/^-?\d+(\.\d+)?$/.test(s)) {
      throw new Error(`Nieprawidłowa kwota: "${input}"`);
    }
    const negative = s.startsWith('-');
    const abs = negative ? s.slice(1) : s;
    const [intPart, fracPartRaw = ''] = abs.split('.');
    const fracPadded = (fracPartRaw + '0'.repeat(exponent)).slice(0, exponent);
    const roundDigit = fracPartRaw.charAt(exponent);
    let minor = BigInt(intPart + fracPadded);
    if (roundDigit && Number(roundDigit) >= 5) {
      minor += 1n; // zaokraglenie w gore ostatniej jednostki minor
    }
    return negative ? -minor : minor;
  }

  private static roundedMul(amountMinor: bigint, scalar: number): bigint {
    // Skalar zamieniamy na ulamek o 9 cyfrach precyzji, mnozymy w BigInt, zaokraglamy.
    const SCALE = 1_000_000_000n;
    const scaled = BigInt(Math.round(scalar * 1_000_000_000));
    const product = amountMinor * scaled;
    const half = SCALE / 2n;
    if (product >= 0n) return (product + half) / SCALE;
    return -((-product + half) / SCALE);
  }
}
