/**
 * Result<T, E> — jawna obsluga bledow bez wyjatkow w warstwie domeny.
 * Domena zwraca Result; warstwa aplikacji/IPC mapuje bledy na odpowiedzi.
 */
export type Result<T, E = DomainError> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: E };

export const ok = <T>(value: T): Result<T, never> => ({ ok: true, value });
export const err = <E>(error: E): Result<never, E> => ({ ok: false, error });

export const isOk = <T, E>(r: Result<T, E>): r is { ok: true; value: T } => r.ok;
export const isErr = <T, E>(r: Result<T, E>): r is { ok: false; error: E } => !r.ok;

/** Zwraca wartosc lub rzuca — uzywac tylko na granicach (np. po walidacji). */
export function unwrap<T, E>(r: Result<T, E>): T {
  if (r.ok) return r.value;
  throw new Error(`unwrap() na bledzie: ${JSON.stringify(r.error)}`);
}

export class DomainError extends Error {
  constructor(
    public readonly code: string,
    message: string
  ) {
    super(message);
    this.name = 'DomainError';
  }
}
