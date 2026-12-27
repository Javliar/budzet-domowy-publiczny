/** Do not log messages/stacks/meta: Prisma errors can contain full query parameters. */
export function diagnosticCode(error: unknown): string {
  const code = error && typeof error === 'object' ? (error as { code?: unknown }).code : undefined;
  return typeof code === 'string' && /^(P\d{4}|SQLITE_[A-Z_]+|E[A-Z]{2,24})$/.test(code) ? code : 'APPLICATION_ERROR';
}

export function userErrorMessage(error: unknown, fallback = 'Nie udało się wykonać operacji. Spróbuj ponownie.'): string {
  const name = error && typeof error === 'object' ? (error as { name?: unknown }).name : undefined;
  if (diagnosticCode(error) !== 'APPLICATION_ERROR' || (typeof name === 'string' && /Prisma|Sqlite/i.test(name))) {
    return 'Nie udało się zapisać lub odczytać danych. Spróbuj ponownie. Jeśli problem wraca, zachowaj kopię danych i skontaktuj się z pomocą.';
  }
  return error instanceof Error ? error.message : fallback;
}
