import { describe, expect, it } from 'vitest';
import { onboardingStartStep } from './onboardingState';

const base = { dismissed: false, profileCount: 0, accountCount: 0, storedStep: null };

describe('od którego kroku zaczyna kreator', () => {
  it('czysta instalacja zaczyna od profilu', () => expect(onboardingStartStep(base)).toBe(0));
  it('profil bez konta zaczyna od konta', () => expect(onboardingStartStep({ ...base, profileCount: 1, storedStep: 1 })).toBe(1));
  it('nowy, drugi profil też zaczyna od konta', () => expect(onboardingStartStep({ ...base, profileCount: 2 })).toBe(1));
  it('przerwany kreator wraca do importu', () => expect(onboardingStartStep({ ...base, profileCount: 1, accountCount: 1, storedStep: 2 })).toBe(2));
  it('przerwany ostatni krok też wraca', () => expect(onboardingStartStep({ ...base, profileCount: 1, accountCount: 1, storedStep: 3 })).toBe(3));
  it('konto założone tuż przed zamknięciem programu nie cofa do zakładania konta', () => expect(onboardingStartStep({ ...base, profileCount: 1, accountCount: 1, storedStep: 1 })).toBe(2));
  it('skonfigurowana wcześniej baza nie pokazuje kreatora', () => expect(onboardingStartStep({ ...base, profileCount: 1, accountCount: 3 })).toBeNull());
  it('baza z kontami bez nazwanego profilu nie pokazuje kreatora', () => expect(onboardingStartStep({ ...base, accountCount: 2 })).toBeNull());
  it('pominięty kreator nie wraca', () => expect(onboardingStartStep({ ...base, dismissed: true, profileCount: 1, accountCount: 1, storedStep: 2 })).toBeNull());
});
