// Kwoty w polach formularzy: wpis użytkownika ↔ grosze (minor units).
import { majorToMinor } from './format';

// Nieprawidłowa kwota w polu formularza zwraca null z komunikatem zamiast wyjątku w niepoprawnym
// formacie, co wcześniej crashowało handler (window.prompt / formularze) bez żadnego komunikatu.
export function safeMajorToMinor(input: string, currency: string): string | null {
  try {
    return majorToMinor(input, currency);
  } catch {
    window.alert(`Nieprawidłowa kwota: „${input}”. Użyj formatu 1234,56.`);
    return null;
  }
}

export function minorToMajorInput(amountMinor: string): string {
  const negative = amountMinor.startsWith('-');
  const digits = negative ? amountMinor.slice(1) : amountMinor;
  const padded = digits.padStart(3, '0');
  const whole = padded.slice(0, -2);
  const fraction = padded.slice(-2);
  return `${negative ? '-' : ''}${whole},${fraction}`;
}

