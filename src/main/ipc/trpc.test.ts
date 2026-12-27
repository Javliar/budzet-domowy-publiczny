import { describe, expect, it } from 'vitest';
import type { AppContext } from '@main/container';
import { AppAuthGate } from '@main/infrastructure/security/AppAuthGate';
import { protectedProcedure, router } from './trpc';

describe('blokada danych na granicy IPC', () => {
  const testRouter = router({ read: protectedProcedure.query(() => 'dane'), write: protectedProcedure.mutation(() => 'zapis') });
  function context(password: string | null, windowId?: number) {
    const auth = new AppAuthGate();
    return { auth, webContentsId: windowId, db: { prisma: { appSetting: { findUnique: async () => password ? { value: password } : null } } } } as unknown as AppContext;
  }
  it('blokuje odczyt i zapis w zamkniętym profilu', async () => {
    const caller = testRouter.createCaller(context('hash', 1));
    await expect(caller.read()).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
    await expect(caller.write()).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
  });
  it('odblokowanie dotyczy tylko właściwego okna', async () => {
    const ctx = context('hash', 1);
    ctx.auth.unlock(2);
    await expect(testRouter.createCaller(ctx).read()).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
    ctx.auth.unlock(1);
    await expect(testRouter.createCaller(ctx).write()).resolves.toBe('zapis');
    ctx.auth.lockAll();
    await expect(testRouter.createCaller(ctx).read()).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
  });
  it('nie uznaje braku identyfikatora za odblokowane okno', async () => {
    await expect(testRouter.createCaller(context('hash')).read()).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
  });
  it('pozwala korzystać z profilu bez hasła', async () => {
    await expect(testRouter.createCaller(context(null, 1)).read()).resolves.toBe('dane');
  });
});
