// Daty w formacie pola <input type="date"> (RRRR-MM-DD). Dzień z bazy jest zapisany jako północ UTC, „dziś” liczymy w czasie polskim.
import { warsawToday } from '@shared/warsawToday';

export const todayDateInput = (): string => warsawToday();
export const todayDateFromIso = (iso: string): string => new Date(iso).toISOString().slice(0, 10);
