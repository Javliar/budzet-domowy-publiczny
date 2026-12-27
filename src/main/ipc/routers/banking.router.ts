import { TRPCError } from '@trpc/server';
import { withUndoPoint } from '../undoPoint';
import { z } from 'zod';
import { protectedProcedure as publicProcedure, router } from '../trpc';
import { userErrorMessage } from '@main/infrastructure/security/diagnostics';

const accountType = z.enum(['CHECKING', 'SAVINGS', 'CASH', 'CREDIT_CARD', 'INVESTMENT', 'BOND']);
const transactionType = z.enum(['INCOME', 'EXPENSE', 'TRANSFER', 'CORRECTION']);
const currency = z.string().regex(/^[A-Z]{3}$/, 'Kod waluty: 3 wielkie litery (ISO 4217)');

const createAccountInput = z.object({
  name: z.string().trim().min(1).max(80),
  institution: z.string().trim().min(1).max(80),
  type: accountType,
  currency,
  taxTreatment: z.enum(['STANDARD', 'IKE', 'IKZE', 'PPK', 'OKI']).optional(),
  ownerId: z.string().min(1).nullish()
});

const createTransactionInput = z.object({
  accountId: z.string().min(1),
  operationDate: z.string().datetime({ offset: true }).or(z.string()),
  bookingDate: z.string().datetime({ offset: true }).or(z.string()),
  description: z.string().min(1),
  counterpartyName: z.string().nullish(),
  transactionTitle: z.string().nullish(),
  operationType: z.string().nullish(),
  amountMinor: z.string().regex(/^-?\d+$/, 'Podana kwota ma nieprawidłowy format.'),
  currency,
  type: transactionType,
  categoryId: z.string().nullish(),
  note: z.string().nullish()
});

const listTransactionsQuery = z.object({
  accountId: z.string().optional(),
  from: z.string().optional(),
  to: z.string().optional(),
  type: transactionType.optional(),
  categoryId: z.string().optional(),
  search: z.string().optional(),
  limit: z.number().int().positive().max(500).optional(),
  cursor: z.string().nullish(),
  sortKey: z.enum(['date', 'account', 'title', 'counterparty', 'operationType', 'type', 'category', 'amount']).optional(),
  sortDir: z.enum(['asc', 'desc']).optional(),
  filters: z.array(z.object({
    field: z.enum(['date', 'account', 'title', 'counterparty', 'operationType', 'type', 'category', 'amount']),
    values: z.array(z.string()).optional(),
    search: z.string().optional(),
    from: z.string().optional(),
    to: z.string().optional()
  })).optional()
});
const exportTransactionsQuery = listTransactionsQuery.omit({ limit: true, cursor: true });

const bankInstitution = z.enum([
  'PKO_BP',
  'PEKAO',
  'MBANK',
  'SANTANDER',
  'BNP_PARIBAS',
  'CITI_HANDLOWY',
  'REVOLUT',
  'NEST_BANK',
  'VELO_BANK',
  'ING',
  'MILLENNIUM',
  'CUSTOM'
]);

const importFormat = z.enum(['CSV', 'XLSX']);
const MAX_IMPORT_FILE_BYTES = 10 * 1024 * 1024;

const importColumnMapping = z.object({
  operationDate: z.string().min(1),
  bookingDate: z.string().nullish(),
  description: z.string().min(1),
  counterpartyName: z.string().nullish(),
  transactionTitle: z.string().nullish(),
  operationType: z.string().nullish(),
  amount: z.string().nullable(),
  debit: z.string().nullish(),
  credit: z.string().nullish(),
  currency: z.string().nullish(),
  type: z.string().nullish(),
  category: z.string().nullish()
});

const importFileInput = z.object({
  accountId: z.string().min(1),
  institution: bankInstitution.optional(),
  fileName: z.string().min(1),
  format: importFormat,
  text: z.string().optional(),
  base64: z.string().optional(),
  mapping: importColumnMapping.nullish(),
  profileName: z.string().nullish()
});

function assertImportPayloadSize(input: { text?: string; base64?: string }): void {
  const textBytes = input.text ? Buffer.byteLength(input.text, 'utf8') : 0;
  const base64Bytes = input.base64 ? Math.floor((input.base64.replace(/\s/g, '').length * 3) / 4) : 0;
  const size = Math.max(textBytes, base64Bytes);
  if (size > MAX_IMPORT_FILE_BYTES) {
    throw new TRPCError({ code: 'PAYLOAD_TOO_LARGE', message: 'Plik importu może mieć maksymalnie 10 MB.' });
  }
}

export const bankingRouter = router({
  listSavedParsers: publicProcedure.input(z.object({ accountId: z.string().min(1) })).query(({ ctx, input }) => ctx.imports.bankStatements.listParsers(input.accountId)),
  saveParser: publicProcedure.input(z.object({ accountId: z.string().min(1), profileName: z.string().trim().min(1).max(80), format: importFormat, mapping: importColumnMapping })).mutation(({ ctx, input }) => ctx.imports.bankStatements.saveParser(input)),
  selectParser: publicProcedure.input(z.object({ accountId: z.string().min(1), id: z.string().min(1) })).mutation(({ ctx, input }) => ctx.imports.bankStatements.selectParser(input.accountId, input.id)),
  listAccounts: publicProcedure.query(async ({ ctx }) => {
    return ctx.finance.listAccountsWithSettings();
  }),

  listAccountOwners: publicProcedure.query(({ ctx }) => ctx.finance.listAccountOwners()),

  createAccount: publicProcedure.input(createAccountInput).mutation(async ({ ctx, input }) => {
    const badRequest = (error: unknown): never => { throw new TRPCError({ code: 'BAD_REQUEST', message: userErrorMessage(error, 'Nie udało się dodać konta.') }); };
    if (input.type === 'INVESTMENT') return ctx.finance.createBrokerAccount(input).catch(badRequest);
    const { taxTreatment, ownerId, ...account } = input;
    await ctx.finance.validateNewAccountTaxInfo({ type: input.type, taxTreatment, ownerId }).catch(badRequest);
    const result = await ctx.useCases.createAccount.execute(account);
    if (!result.ok) {
      throw new TRPCError({ code: 'BAD_REQUEST', message: result.error.message });
    }
    if (!taxTreatment && !ownerId) return result.value;
    // Konto już istnieje — komunikat mówi to wprost, żeby ponowne kliknięcie nie tworzyło duplikatu.
    return ctx.finance.updateAccount({ id: result.value.id, ...(taxTreatment ? { taxTreatment } : {}), ...(ownerId ? { ownerId } : {}) }).catch((error: unknown) => {
      throw new TRPCError({ code: 'BAD_REQUEST', message: `Konto „${result.value.name}” zostało dodane, ale nie udało się zapisać rodzaju podatkowego ani właściciela (${userErrorMessage(error, 'błąd zapisu')}). Ustaw je w edycji konta.` });
    });
  }),

  createTransaction: publicProcedure.input(createTransactionInput).mutation(async ({ ctx, input }) => {
    const result = await ctx.useCases.createTransaction.execute(input);
    if (!result.ok) {
      const code = result.error.code === 'TX_DUPLICATE' ? 'CONFLICT' : 'BAD_REQUEST';
      throw new TRPCError({ code, message: result.error.message });
    }
    return ctx.finance.categorizeTransactionById(result.value.id);
  }),

  listTransactions: publicProcedure.input(listTransactionsQuery).query(async ({ ctx, input }) => {
    return ctx.useCases.listTransactions.execute(input);
  }),

  exportTransactions: publicProcedure.input(exportTransactionsQuery).mutation(async ({ ctx, input }) => {
    return ctx.useCases.listTransactions.executeForExport(input);
  }),

  previewBankImport: publicProcedure.input(importFileInput).mutation(async ({ ctx, input }) => {
    try {
      assertImportPayloadSize(input);
      return await ctx.imports.bankStatements.preview(input);
    } catch (error) {
      if (error instanceof TRPCError) throw error;
      throw new TRPCError({ code: 'BAD_REQUEST', message: userErrorMessage(error, 'Nie udało się odczytać pliku.') });
    }
  }),

  importBankTransactions: publicProcedure.input(importFileInput).mutation(async ({ ctx, input }) => {
    try {
      assertImportPayloadSize(input);
      return await withUndoPoint(ctx, `Import wyciągu: ${input.fileName}`, async () => {
        const result = await ctx.imports.bankStatements.import(input);
        await ctx.finance.autoCategorize(20000);
        return result;
      }, (r: any) => Number(r?.importedCount ?? 1) > 0, 'IMPORT');
    } catch (error) {
      if (error instanceof TRPCError) throw error;
      throw new TRPCError({ code: 'BAD_REQUEST', message: userErrorMessage(error, 'Nie udało się zaimportować pliku.') });
    }
  })
});
