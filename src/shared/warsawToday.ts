/** Dzisiejszy dzień (RRRR-MM-DD) w Polsce. Data z UTC jest po północy jeszcze wczorajsza, a 1 stycznia wskazuje poprzedni rok. */
export const warsawToday = (now = new Date()): string => now.toLocaleDateString('sv-SE', { timeZone: 'Europe/Warsaw' });
