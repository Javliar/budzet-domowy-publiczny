export type OnboardingSnapshot = {
  dismissed: boolean;
  profileCount: number;
  accountCount: number;
  /** Krok zapisany przez kreator; null, gdy kreator nigdy nie był używany na tym profilu. */
  storedStep: number | null;
};

/** Krok, od którego pokazać kreator po starcie programu; null = nie pokazywać. */
export function onboardingStartStep({ dismissed, profileCount, accountCount, storedStep }: OnboardingSnapshot): number | null {
  if (dismissed) return null;
  if (profileCount === 0) return accountCount > 0 ? null : 0;
  if (accountCount === 0) return 1;
  // Konto bez zapisanego kroku to wcześniej skonfigurowana baza, a nie przerwany kreator.
  if (storedStep === null || storedStep < 1) return null;
  return Math.min(3, Math.max(2, storedStep));
}
