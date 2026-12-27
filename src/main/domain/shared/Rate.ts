/**
 * Rate — stopa procentowa wyrazona w punktach bazowych (1% = 100 bps).
 * Przechowywanie w intach eliminuje bledy zmiennoprzecinkowe.
 */
export class Rate {
  private constructor(public readonly bps: number) {}

  static ofBps(bps: number): Rate {
    if (!Number.isInteger(bps)) throw new Error(`bps musi byc liczba calkowita: ${bps}`);
    return new Rate(bps);
  }

  /** np. 5.35 (%) -> 535 bps */
  static ofPercent(percent: number): Rate {
    return new Rate(Math.round(percent * 100));
  }

  toPercent(): number {
    return this.bps / 100;
  }

  toFraction(): number {
    return this.bps / 10_000;
  }

  add(other: Rate): Rate {
    return new Rate(this.bps + other.bps);
  }

  format(locale = 'pl-PL'): string {
    return new Intl.NumberFormat(locale, {
      style: 'percent',
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    }).format(this.toFraction());
  }
}
