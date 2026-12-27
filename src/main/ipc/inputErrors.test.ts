import { describe, expect, it } from 'vitest';
import { TRPCError } from '@trpc/server';
import { z } from 'zod';
import { inputErrorMessage } from './inputErrors';
import { router, publicProcedure } from './trpc';

const messageFor = (schema: z.ZodTypeAny, value: unknown): string => {
  const parsed = schema.safeParse(value);
  if (parsed.success) throw new Error('Dane testowe miały być błędne');
  return inputErrorMessage(parsed.error);
};

describe('komunikaty o błędnych danych formularza', () => {
  it.each([
    [z.object({ name: z.string().trim().min(1) }), { name: '  ' }, 'Uzupełnij pole „Nazwa”.'],
    [z.object({ name: z.string().max(80) }), { name: 'x'.repeat(81) }, 'Pole „Nazwa” może mieć najwyżej 80 znaków.'],
    [z.object({ password: z.string().min(6) }), { password: 'abc' }, 'Pole „Hasło” musi mieć co najmniej 6 znaków.'],
    [z.object({ currency: z.string().regex(/^[A-Z]{3}$/, 'Kod waluty: 3 wielkie litery') }), { currency: 'zł' }, 'Kod waluty: 3 wielkie litery'],
    [z.object({ institution: z.string() }), {}, 'Pole „Instytucja finansowa” ma nieprawidłową wartość.'],
    [z.object({ cos: z.number() }), { cos: 'x' }, 'Sprawdź wpisane dane. Jedna z wartości jest nieprawidłowa.']
  ])('schemat %# daje zdanie po polsku', (schema, value, expected) => {
    expect(messageFor(schema, value)).toBe(expected);
  });

  it.each([
    ['bezpośrednio', (cause: unknown) => new TRPCError({ code: 'BAD_REQUEST', cause })],
    ['opakowane drugi raz przez electron-trpc', (cause: unknown) => new TRPCError({ code: 'INTERNAL_SERVER_ERROR', cause: new TRPCError({ code: 'BAD_REQUEST', cause }) })]
  ])('aplikacja wysyła do okna zdanie, a nie surowy zapis walidatora: %s', (_label, wrap) => {
    const app = router({ demo: publicProcedure.input(z.object({ name: z.string().min(1) })).query(() => 'ok') });
    const parsed = z.object({ name: z.string().min(1) }).safeParse({ name: '' });
    const cause = parsed.success ? null : parsed.error;
    const shape = app._def._config.errorFormatter({
      error: wrap(cause), type: 'query', path: 'demo', input: null, ctx: undefined,
      shape: { message: '[{"code":"too_small"}]', code: -32600, data: { code: 'BAD_REQUEST', httpStatus: 400 } }
    });
    expect(shape.message).toBe('Uzupełnij pole „Nazwa”.');
  });
});
