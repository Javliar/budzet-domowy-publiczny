/** DateRange — przedzial dat [start, end] z pomocnikami dla analiz miesiecznych/rocznych. */
export class DateRange {
  private constructor(
    public readonly start: Date,
    public readonly end: Date
  ) {
    if (start.getTime() > end.getTime()) {
      throw new Error('DateRange: start nie moze byc pozniejszy niz end');
    }
  }

  static of(start: Date, end: Date): DateRange {
    return new DateRange(start, end);
  }

  /** Caly miesiac (month: 1-12). */
  static month(year: number, month: number): DateRange {
    const start = new Date(Date.UTC(year, month - 1, 1, 0, 0, 0, 0));
    const end = new Date(Date.UTC(year, month, 0, 23, 59, 59, 999));
    return new DateRange(start, end);
  }

  /** Caly rok. */
  static year(year: number): DateRange {
    const start = new Date(Date.UTC(year, 0, 1, 0, 0, 0, 0));
    const end = new Date(Date.UTC(year, 11, 31, 23, 59, 59, 999));
    return new DateRange(start, end);
  }

  contains(date: Date): boolean {
    const t = date.getTime();
    return t >= this.start.getTime() && t <= this.end.getTime();
  }

  durationDays(): number {
    return Math.ceil((this.end.getTime() - this.start.getTime()) / (1000 * 60 * 60 * 24));
  }
}
