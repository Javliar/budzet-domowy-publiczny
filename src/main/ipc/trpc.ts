import { initTRPC, TRPCError } from '@trpc/server';
import type { AppContext } from '@main/container';
import { findInputError, inputErrorMessage } from './inputErrors';

// Bez transformera — DTO sa JSON-safe (kwoty jako string, daty jako ISO).
const t = initTRPC.context<AppContext>().create({
  errorFormatter: ({ shape, error }) => {
    const inputError = findInputError(error);
    return inputError ? { ...shape, message: inputErrorMessage(inputError) } : shape;
  }
});

const APP_PASSWORD_SETTING_KEY = 'app_password_hash_v1';

const requireDatabase = t.middleware(async ({ ctx, next }) => {
  if (ctx.db.isClosed) throw new TRPCError({ code: 'PRECONDITION_FAILED', message: 'Trwa ponowne uruchamianie po przywróceniu danych. Poczekaj chwilę.' });
  return next();
});

const requireUnlocked = t.middleware(async ({ ctx, next }) => {
  const setting = await ctx.db.prisma.appSetting.findUnique({ where: { key: APP_PASSWORD_SETTING_KEY } });
  if (ctx.db.isClosed) throw new TRPCError({ code: 'PRECONDITION_FAILED', message: 'Trwa ponowne uruchamianie aplikacji.' });
  const passwordEnabled = typeof setting?.value === 'string' && setting.value.length > 0;
  if (!passwordEnabled || ctx.auth.isUnlocked(ctx.webContentsId)) return next();
  throw new TRPCError({ code: 'UNAUTHORIZED', message: 'Aplikacja jest zablokowana. Podaj hasło.' });
});

export const router = t.router;
export const publicProcedure = t.procedure.use(requireDatabase);
export const protectedProcedure = publicProcedure.use(requireUnlocked);
export const middleware = t.middleware;
