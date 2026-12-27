import { describe, expect, it } from 'vitest';
import { AppAuthGate } from './AppAuthGate';

describe('ochrona ekranu logowania', () => {
  it('przy zmianie profilu blokuje wszystkie okna bez kasowania limitu prób', () => {
    const gate = new AppAuthGate();
    gate.unlock(7);
    gate.unlock(8);
    for (let attempt = 0; attempt < 6; attempt++) gate.recordFailedPasswordAttempt(9, 1000);
    gate.lockAll();
    expect(gate.isUnlocked(7)).toBe(false);
    expect(gate.isUnlocked(8)).toBe(false);
    expect(() => gate.assertPasswordAttemptAllowed(9, 1001)).toThrow();
  });
  it('opóźnia kolejne próby po pięciu błędnych hasłach', () => {
    const gate = new AppAuthGate();
    for (let attempt = 0; attempt < 6; attempt++) gate.recordFailedPasswordAttempt(7, 1_000);

    expect(() => gate.assertPasswordAttemptAllowed(7, 1_001)).toThrow('Spróbuj ponownie za 5 s.');
    expect(() => gate.assertPasswordAttemptAllowed(7, 6_000)).not.toThrow();
  });

  it('usuwa licznik błędów po poprawnym odblokowaniu', () => {
    const gate = new AppAuthGate();
    for (let attempt = 0; attempt < 6; attempt++) gate.recordFailedPasswordAttempt(7, 1_000);
    gate.unlock(7);

    expect(gate.isUnlocked(7)).toBe(true);
    expect(() => gate.assertPasswordAttemptAllowed(7, 1_001)).not.toThrow();
  });
});
