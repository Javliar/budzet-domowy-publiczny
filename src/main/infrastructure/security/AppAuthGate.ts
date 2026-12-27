export class AppAuthGate {
  private readonly unlockedWindows = new Set<number>();
  private readonly failedAttempts = new Map<number, { count: number; blockedUntil: number }>();

  private static readonly ATTEMPTS_BEFORE_DELAY = 5;
  private static readonly BASE_DELAY_MS = 5_000;
  private static readonly MAX_DELAY_MS = 60_000;

  unlock(webContentsId: number): void {
    this.unlockedWindows.add(webContentsId);
    this.failedAttempts.delete(webContentsId);
  }

  lock(webContentsId: number): void {
    this.unlockedWindows.delete(webContentsId);
  }

  lockAll(): void {
    this.unlockedWindows.clear();
  }

  isUnlocked(webContentsId: number | undefined): boolean {
    return typeof webContentsId === 'number' && this.unlockedWindows.has(webContentsId);
  }

  assertPasswordAttemptAllowed(webContentsId: number | undefined, now = Date.now()): void {
    if (typeof webContentsId !== 'number') return;
    const state = this.failedAttempts.get(webContentsId);
    if (!state || state.blockedUntil <= now) return;
    const seconds = Math.max(1, Math.ceil((state.blockedUntil - now) / 1000));
    throw new Error(`Zbyt wiele nieudanych prób. Spróbuj ponownie za ${seconds} s.`);
  }

  recordFailedPasswordAttempt(webContentsId: number | undefined, now = Date.now()): void {
    if (typeof webContentsId !== 'number') return;
    const count = (this.failedAttempts.get(webContentsId)?.count ?? 0) + 1;
    const delayedAttempt = Math.max(0, count - AppAuthGate.ATTEMPTS_BEFORE_DELAY);
    const delay = delayedAttempt === 0
      ? 0
      : Math.min(AppAuthGate.MAX_DELAY_MS, AppAuthGate.BASE_DELAY_MS * 2 ** (delayedAttempt - 1));
    this.failedAttempts.set(webContentsId, { count, blockedUntil: now + delay });
  }

  forget(webContentsId: number): void {
    this.unlockedWindows.delete(webContentsId);
    this.failedAttempts.delete(webContentsId);
  }
}
