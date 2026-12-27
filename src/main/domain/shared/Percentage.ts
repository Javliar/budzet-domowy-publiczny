/** Percentage — wynik (np. stopa zwrotu) jako ulamek dziesietny z formatowaniem. */
export class Percentage {
  private constructor(public readonly fraction: number) {}

  static ofFraction(fraction: number): Percentage {
    return new Percentage(fraction);
  }

  static fromRatio(part: number, whole: number): Percentage {
    if (whole === 0) return new Percentage(0);
    return new Percentage(part / whole);
  }

  toPercentNumber(): number {
    return this.fraction * 100;
  }

  format(locale = 'pl-PL', fractionDigits = 2): string {
    return new Intl.NumberFormat(locale, {
      style: 'percent',
      minimumFractionDigits: fractionDigits,
      maximumFractionDigits: fractionDigits
    }).format(this.fraction);
  }
}
