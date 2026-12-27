import { router } from './trpc';
import { bankingRouter } from './routers/banking.router';
import { financeRouter } from './routers/finance.router';
import { systemRouter } from './routers/system.router';
import { taxFundingRouter } from './routers/taxFunding.router';
import { loansRouter } from './routers/loans.router';

export const appRouter = router({
  system: systemRouter,
  banking: bankingRouter,
  finance: financeRouter,
  taxFunding: taxFundingRouter,
  loans: loansRouter
});

/** Typ eksportowany do renderera (import wylacznie typu). */
export type AppRouter = typeof appRouter;
