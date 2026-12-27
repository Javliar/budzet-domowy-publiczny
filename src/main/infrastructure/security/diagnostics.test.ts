import { describe, expect, it } from 'vitest';
import { diagnosticCode, userErrorMessage } from './diagnostics';
describe('prywatność diagnostyki', () => {
  it('nie przekazuje zapytania ani danych transakcji z błędu Prisma', () => {
    const error = Object.assign(new Error('SELECT tajny odbiorca, hasło=sekret'), { name: 'PrismaClientKnownRequestError', code: 'P2002', meta: { password: 'sekret' } });
    expect(diagnosticCode(error)).toBe('P2002');
    expect(userErrorMessage(error)).not.toContain('sekret');
    expect(userErrorMessage(error)).not.toContain('SELECT');
  });
  it('nie loguje dowolnej treści podszywającej się pod kod', () => {
    expect(diagnosticCode({ code: 'P2002 sekret' })).toBe('APPLICATION_ERROR');
  });
  it('zachowuje czytelne komunikaty walidacji', () => {
    expect(userErrorMessage(new Error('Podaj nazwę konta.'))).toBe('Podaj nazwę konta.');
  });
});
