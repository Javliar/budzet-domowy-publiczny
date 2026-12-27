import { trpc } from '../../trpc';

/** Mutacje zakładki Planer (płatności cykliczne, notatki). Przeniesione z App.tsx bez zmian. */
export function usePlanningMutations({ utils }: { utils: ReturnType<typeof trpc.useContext> }) {
  const upsertRecurringPayment = trpc.finance.upsertRecurringPayment.useMutation({ onSuccess: () => void utils.finance.listRecurringPayments.invalidate() });
  const deleteRecurringPayment = trpc.finance.deleteRecurringPayment.useMutation({ onSuccess: () => void utils.finance.listRecurringPayments.invalidate() });
  const upsertNote = trpc.finance.upsertNote.useMutation({ onSuccess: () => void utils.finance.listNotes.invalidate() });
  const deleteNote = trpc.finance.deleteNote.useMutation({ onSuccess: () => void utils.finance.listNotes.invalidate() });
  return { upsertRecurringPayment, deleteRecurringPayment, upsertNote, deleteNote };
}
