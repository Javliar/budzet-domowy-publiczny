import { ZodError } from 'zod';

const FIELD_LABELS: Record<string, string> = {
  name: 'Nazwa',
  institution: 'Instytucja finansowa',
  password: 'Hasło',
  currency: 'Waluta',
  description: 'Opis',
  pattern: 'Wzorzec',
  profileName: 'Nazwa ustawienia',
  confirmation: 'Potwierdzenie'
};

// Domyślne teksty Zod są po angielsku; własne komunikaty ze schematów są po polsku i mają pierwszeństwo.
const ZOD_DEFAULT_MESSAGE = /^(Invalid|Required|Expected|Unrecognized|Too small|Too big)/;

/** electron-trpc ma własną kopię TRPCError i opakowuje błąd drugi raz, więc ZodError bywa głębiej niż w `cause`. */
export function findInputError(error: unknown): ZodError | null {
  let current = error;
  for (let depth = 0; depth < 5 && current instanceof Error; depth += 1) {
    if (current instanceof ZodError) return current;
    current = current.cause;
  }
  return null;
}

/** Zamienia odrzucone dane formularza na jedno zdanie; bez tego użytkownik widzi surowy JSON walidatora. */
export function inputErrorMessage(error: ZodError): string {
  const issue = error.issues[0];
  if (!issue) return 'Sprawdź wpisane dane.';
  if (!ZOD_DEFAULT_MESSAGE.test(issue.message)) return issue.message;
  const label = FIELD_LABELS[String(issue.path.at(-1) ?? '')];
  if (!label) return 'Sprawdź wpisane dane. Jedna z wartości jest nieprawidłowa.';
  if (issue.code === 'too_small' && issue.origin === 'string') {
    return Number(issue.minimum) <= 1 ? `Uzupełnij pole „${label}”.` : `Pole „${label}” musi mieć co najmniej ${issue.minimum} znaków.`;
  }
  if (issue.code === 'too_big' && issue.origin === 'string') return `Pole „${label}” może mieć najwyżej ${issue.maximum} znaków.`;
  return `Pole „${label}” ma nieprawidłową wartość.`;
}
