import { TRPCError } from '@trpc/server';
import { z } from 'zod';
import { loanEventInput, loanInput } from '@shared/loans';
import { userErrorMessage, diagnosticCode } from '@main/infrastructure/security/diagnostics';
import { protectedProcedure, router } from '../trpc';
import { withUndoPoint } from '../undoPoint';

async function safe<T>(work: () => Promise<T>): Promise<T> {
  try { return await work(); }
  catch (error) {
    console.error('[loans]', diagnosticCode(error));
    const message = error instanceof z.ZodError ? error.issues[0]?.message ?? 'Sprawdź podane dane.' : userErrorMessage(error);
    throw new TRPCError({ code: 'BAD_REQUEST', message });
  }
}

const id = z.object({ id: z.string().uuid() });

export const loansRouter = router({
  list: protectedProcedure.query(({ ctx }) => safe(() => ctx.loans.list())),
  schedule: protectedProcedure.input(id).query(({ ctx, input }) => safe(() => ctx.loans.schedule(input.id))),
  save: protectedProcedure.input(loanInput).mutation(({ ctx, input }) => safe(() => ctx.loans.save(input))),
  remove: protectedProcedure.input(id).mutation(({ ctx, input }) => safe(() => withUndoPoint(ctx, 'Usunięcie kredytu', () => ctx.loans.remove(input.id)))),
  addEvent: protectedProcedure.input(loanEventInput).mutation(({ ctx, input }) => safe(() => ctx.loans.addEvent(input))),
  deleteEvent: protectedProcedure.input(id).mutation(({ ctx, input }) => safe(() => withUndoPoint(ctx, 'Usunięcie zdarzenia kredytu', () => ctx.loans.deleteEvent(input.id))))
});
