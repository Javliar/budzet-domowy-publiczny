// Dni robocze w Polsce: święta ustawowe i przesunięcie terminu podatkowego (art. 12 § 5 Ordynacji podatkowej:
// sobota lub dzień wolny od pracy przesuwa koniec terminu na najbliższy dzień roboczy).
const iso = (d: Date) => d.toISOString().slice(0, 10);
const utc = (day: string) => new Date(`${day}T00:00:00Z`);
const addDays = (day: string, n: number) => iso(new Date(utc(day).getTime() + n * 86_400_000));
export const daysBetween = (a: string, b: string) => Math.round((utc(b).getTime() - utc(a).getTime()) / 86_400_000);

/** Wielkanoc (algorytm Meeusa/Jonesa/Butchera) — potrzebna do Poniedziałku Wielkanocnego i Bożego Ciała. */
function easter(year: number): string {
  const a = year % 19, b = Math.floor(year / 100), c = year % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1;
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/** Dni ustawowo wolne od pracy w Polsce (z Wigilią od 2025 r.). */
export function polishHolidays(year: number): Set<string> {
  const e = easter(year);
  const fixed = ['01-01', '01-06', '05-01', '05-03', '08-15', '11-01', '11-11', '12-25', '12-26', ...(year >= 2025 ? ['12-24'] : [])].map((md) => `${year}-${md}`);
  return new Set([...fixed, e, addDays(e, 1), addDays(e, 49), addDays(e, 60)]);
}

/**
 * Dni bez sesji na GPW w dni robocze: święta ustawowe, Wigilia i Sylwester (zawsze), Wielki Piątek,
 * Poniedziałek Wielkanocny i Boże Ciało. Zgodne z kalendarzem GPW 2026–2027; gdyby GPW ogłosiła wyjątek, dopisz go tutaj.
 */
export function isGpwHoliday(day: string): boolean {
  const year = Number(day.slice(0, 4)), e = easter(year);
  if (['01-01', '01-06', '05-01', '05-03', '08-15', '11-01', '11-11', '12-24', '12-25', '12-26', '12-31'].includes(day.slice(5))) return true;
  return [addDays(e, -2), addDays(e, 1), addDays(e, 60)].includes(day);
}

/** Ostatni dzień terminu przesunięty z soboty, niedzieli i święta na najbliższy dzień roboczy. */
export function shiftToWorkday(day: string): string {
  let d = day;
  for (let guard = 0; guard < 10; guard++) {
    const weekday = utc(d).getUTCDay();
    if (weekday !== 0 && weekday !== 6 && !polishHolidays(Number(d.slice(0, 4))).has(d)) return d;
    d = addDays(d, 1);
  }
  return d;
}

