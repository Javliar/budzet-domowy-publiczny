import { createHash, randomUUID } from 'node:crypto';
import { Transaction } from '@main/domain/banking/Transaction';
import { Money } from '@main/domain/shared/Money';
import type { CurrencyCode } from '@main/domain/shared/Currency';
import type { AccountRepository, TransactionRepository } from '@main/domain/ports/repositories';
import type { PrismaClient } from '@main/infrastructure/persistence/generated';
import type { ImportColumnMappingDto, ImportPreviewDto, ImportPreviewRowDto, ImportResultDto, ImportSkippedRowDto } from '@shared/types/dto';
import type { ImportRawFile, ParsedImportRow } from '@main/application/importing/types';
import { parseRawTable } from './textTable';
import { bankParsers } from './parsers/banks';
import { readSavingsPayouts, canReconcileSavingsPayout } from '@main/application/finance/savingsPayouts';

export class BankImportService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly accounts: AccountRepository,
    private readonly transactions: TransactionRepository
  ) {}

  async listParsers(accountId: string) {
    const rows = await this.prisma.importProfile.findMany({ where: { institution: 'CUSTOM', name: { startsWith: customParserProfilePrefix(accountId) } }, orderBy: { name: 'asc' } });
    return rows.flatMap(row => {
      try {
        const mapping: unknown = JSON.parse(row.columnMapping);
        return isImportColumnMapping(mapping) ? [{ id: row.id, name: row.name.slice(customParserProfilePrefix(accountId).length), format: row.format as 'CSV' | 'XLSX', isDefault: row.isDefault, mapping }] : [];
      } catch { return []; }
    });
  }

  async saveParser(input: { accountId: string; profileName: string; format: 'CSV' | 'XLSX'; mapping: ImportColumnMappingDto }) {
    if (!input.profileName.trim()) throw new Error('Podaj nazwę parsera.');
    if (!isImportColumnMapping(input.mapping)) throw new Error('Wskaż datę, opis i kwotę w mapowaniu.');
    const account = await this.accounts.findById(input.accountId);
    if (!account) throw new Error('Nie znaleziono konta.');
    await this.ensureProfile({ ...input, fileName: '' }, 'CUSTOM', input.mapping);
    return { saved: true };
  }

  async selectParser(accountId: string, id: string) {
    const profile = (await this.listParsers(accountId)).find(p => p.id === id);
    if (!profile) throw new Error('Nie znaleziono parsera dla tego konta.');
    await this.prisma.$transaction([
      this.prisma.importProfile.updateMany({ where: { institution: 'CUSTOM', format: profile.format, name: { startsWith: customParserProfilePrefix(accountId) } }, data: { isDefault: false } }),
      this.prisma.importProfile.update({ where: { id }, data: { isDefault: true } })
    ]);
    return profile;
  }

  async preview(input: ImportRawFile): Promise<ImportPreviewDto> {
    const { table, parser, mapping, parserName } = await this.prepare(input);
    const rows = mapping ? parser.parse(table, mapping).slice(0, 50).map(toPreviewRow) : [];
    return {
      status: mapping ? 'READY' : 'NEEDS_MAPPING',
      institution: parser.institution,
      parserName,
      format: input.format,
      columns: table.columns,
      mapping,
      rows,
      errors: mapping ? [] : ['Nie rozpoznano struktury pliku. Wybierz mapowanie kolumn.']
    };
  }

  async import(input: ImportRawFile): Promise<ImportResultDto> {
    const account = await this.accounts.findById(input.accountId);
    if (!account) throw new Error('Nie znaleziono konta docelowego importu');

    const { table, parser, mapping } = await this.prepare(input);
    if (!mapping) throw new Error('Nie rozpoznano struktury pliku i nie podano mapowania kolumn');

    const parsedRows = parser.parse(table, mapping);
    const fileHash = createHash('sha1').update(input.text ?? input.base64 ?? '').digest('hex');

    const batchId = randomUUID();

    const validRows = parsedRows.filter((row) => row.errors.length === 0);
    const skippedRows: ImportSkippedRowDto[] = [];
    const errors = parsedRows.flatMap((row) => {
      if (row.errors.length === 0) return [];
      skippedRows.push(toSkippedRow(row, row.errors.join(', ')));
      return row.errors.map((e) => `Wiersz ${row.rowNumber}: ${e}`);
    });
    const toSave: Transaction[] = [];
    const occurrenceCounter = new Map<string, number>();
    let skippedCount = parsedRows.length - validRows.length;

    for (const row of validRows) {
      const amount = Money.ofMinor(row.amountMinor!, row.currency as CurrencyCode);
      const baseDedupHash = Transaction.computeDedupHash({
        accountId: input.accountId,
        bookingDate: row.bookingDate!,
        amount,
        description: row.description!
      });
      const occurrence = (occurrenceCounter.get(baseDedupHash) ?? 0) + 1;
      occurrenceCounter.set(baseDedupHash, occurrence);

      const result = Transaction.create({
        id: randomUUID(),
        accountId: input.accountId,
        operationDate: row.operationDate!,
        bookingDate: row.bookingDate!,
        description: row.description!,
        rawDescription: row.rawDescription,
        counterpartyName: row.counterpartyName,
        transactionTitle: row.transactionTitle,
        operationType: row.operationType,
        amount,
        type: row.type!,
        importBatchId: batchId,
        deduplicationKey: occurrence > 1 ? `duplicate:${occurrence}` : null
      });
      if (!result.ok) {
        skippedCount++;
        const reason = result.error.message;
        errors.push(`Wiersz ${row.rowNumber}: ${reason}`);
        skippedRows.push(toSkippedRow(row, reason));
        continue;
      }
      if (await this.transactions.existsByDedupHash(input.accountId, result.value.dedupHash)) {
        skippedCount++;
        skippedRows.push(toSkippedRow(row, 'Duplikat - transakcja została już wcześniej zaimportowana'));
        continue;
      }
      toSave.push(result.value);
    }

    // Profil mapowania zapisujemy dopiero, gdy mapowanie dało choć jedną transakcję — nieudana próba
    // (np. kwota z kolumny „Waluta”) nie może zostać domyślnym mapowaniem dla tego banku.
    const profileId = toSave.length > 0 ? await this.ensureProfile(input, parser.institution, mapping) : null;
    await this.prisma.$transaction(async (tx) => {
      await tx.importBatch.create({
        data: {
          id: batchId,
          profileId,
          fileName: input.fileName,
          fileHash,
          rowCount: parsedRows.length,
          importedCount: 0,
          skippedCount: 0,
          status: 'PENDING'
        }
      });
      const payouts = await readSavingsPayouts(tx as PrismaClient);
      const consumedPayouts = new Set<string>();
      for (const transaction of toSave) {
        const args = transactionUpsertArgs(transaction);
        const matches = payouts.filter(p => !consumedPayouts.has(p.transactionId) && canReconcileSavingsPayout(p, args.create));
        const match = matches.length === 1 && toSave.filter(t => canReconcileSavingsPayout(matches[0]!, transactionUpsertArgs(t).create)).length === 1 ? matches[0] : null;
        const pending = match ? await tx.transaction.findUnique({ where: { id: match.transactionId } }) : null;
        if (pending && !pending.deletedAt && !pending.importBatchId) {
          const { createdAt, note, ...imported } = args.update;
          await tx.transaction.update({ where: { id: pending.id }, data: { ...imported, type: 'TRANSFER', isInternalTransfer: true, note: pending.note } });
          consumedPayouts.add(pending.id);
        } else await tx.transaction.upsert(args);
      }
      await tx.importBatch.update({
        where: { id: batchId },
        data: {
          importedCount: toSave.length,
          skippedCount,
          status: errors.length > 0 && toSave.length > 0 ? 'PARTIAL' : errors.length > 0 ? 'FAILED' : 'COMPLETED'
        }
      });
    });

    return {
      batchId,
      accountId: input.accountId,
      fileName: input.fileName,
      rowCount: parsedRows.length,
      importedCount: toSave.length,
      skippedCount,
      skippedRows,
      errors
    };
  }

  private async prepare(input: ImportRawFile) {
    const table = parseRawTable(input);
    const customProfile = input.institution === 'CUSTOM'
      ? await this.getAccountCustomProfile(input.accountId, input.format)
      : null;
    const candidates = input.institution
      ? bankParsers.filter((p) => p.institution === input.institution)
      : bankParsers;
    const ranked = candidates
      .map((parser) => ({ parser, score: parser.detect(table) }))
      .sort((a, b) => b.score - a.score);
    const best = ranked[0];
    const parser = customProfile
      ? bankParsers.find((p) => p.institution === 'CUSTOM')!
      : best && best.score > 0
        ? best.parser
        : bankParsers.find((p) => p.institution === 'CUSTOM')!;
    let mappingTable = parser.institution === 'CUSTOM'
      ? parseRawTable(input, { headerRowIndex: 0 })
      : table;
    const storedMapping = input.mapping
      ? null
      : parser.institution === 'CUSTOM'
        ? customProfile?.mapping ?? null
        : await this.getDefaultMapping(parser.institution, input.format);
    // Zapisany profil tylko, gdy pasuje do tego pliku: jego kolumny istnieją, a kwota nie jest kolumną waluty
    // (stare profile z błędnym automatycznym mapowaniem inaczej blokowałyby poprawione rozpoznawanie).
    const savedMapping = storedMapping ? usableSavedMapping(storedMapping, [...mappingTable.columns, ...table.columns]) : null;
    const mapping = input.mapping ?? savedMapping ?? parser.inferMapping(mappingTable.columns);
    if (mapping) {
      const selectedColumns = [mapping.operationDate, mapping.description, mapping.amount, mapping.debit, mapping.credit].filter((column): column is string => !!column);
      if (selectedColumns.some(column => !mappingTable.columns.includes(column)) && selectedColumns.every(column => table.columns.includes(column))) mappingTable = table;
    }
    return {
      table: mappingTable,
      parser,
      mapping,
      parserName: customProfile?.displayName ?? parser.name
    };
  }

  private async getAccountCustomProfile(accountId: string, format: string): Promise<{ mapping: ImportColumnMappingDto; displayName: string } | null> {
    const prefix = customParserProfilePrefix(accountId);
    const profile = await this.prisma.importProfile.findFirst({
      where: {
        institution: 'CUSTOM',
        format: format as never,
        isDefault: true,
        name: { startsWith: prefix }
      },
      orderBy: { updatedAt: 'desc' }
    });
    if (!profile) return null;
    try {
      const parsed = JSON.parse(profile.columnMapping) as unknown;
      if (!isImportColumnMapping(parsed)) return null;
      return {
        mapping: parsed,
        displayName: profile.name.slice(prefix.length) || 'Własny parser'
      };
    } catch {
      return null;
    }
  }

  private async getDefaultMapping(institution: string, format: string): Promise<ImportColumnMappingDto | null> {
    const profile = await this.prisma.importProfile.findFirst({
      where: { institution, format: format as never, isDefault: true },
      orderBy: { updatedAt: 'desc' }
    });
    if (!profile) return null;
    try {
      const parsed = JSON.parse(profile.columnMapping) as unknown;
      return isImportColumnMapping(parsed) ? parsed : null;
    } catch {
      return null;
    }
  }

  private async ensureProfile(input: ImportRawFile, institution: string, mapping: unknown): Promise<string | null> {
    if (!input.mapping && !input.profileName) return null;
    const customPrefix = institution === 'CUSTOM' ? customParserProfilePrefix(input.accountId) : null;
    await this.prisma.importProfile.updateMany({
      where: customPrefix
        ? { institution, format: input.format as never, isDefault: true, name: { startsWith: customPrefix } }
        : { institution, format: input.format as never, isDefault: true },
      data: { isDefault: false }
    });
    const requestedName = input.profileName?.trim() || `${institution} ${input.format}`;
    const fullName = customPrefix ? `${customPrefix}${sanitizeCustomParserName(requestedName)}` : requestedName;
    const existing = await this.prisma.importProfile.findFirst({ where: { institution, format: input.format as never, name: fullName } });
    if (existing) {
      await this.prisma.importProfile.update({ where: { id: existing.id }, data: { columnMapping: JSON.stringify(mapping), isDefault: true } });
      return existing.id;
    }
    const profile = await this.prisma.importProfile.create({
      data: {
        id: randomUUID(),
        institution,
        name: fullName,
        format: input.format as never,
        delimiter: input.format === 'CSV' ? ';' : null,
        encoding: 'utf-8',
        dateFormat: 'auto',
        decimalSeparator: ',',
        columnMapping: JSON.stringify(mapping),
        isDefault: true
      }
    });
    return profile.id;
  }
}

export function usableSavedMapping(mapping: ImportColumnMappingDto, columns: string[]): ImportColumnMappingDto | null {
  const cleaned = { ...mapping };
  for (const key of ['amount', 'debit', 'credit'] as const) if (cleaned[key] && cleaned[key] === cleaned.currency) cleaned[key] = null;
  const required = [cleaned.operationDate, cleaned.description, cleaned.amount, cleaned.debit, cleaned.credit].filter((column): column is string => !!column);
  if (!isImportColumnMapping(cleaned) || required.some((column) => !columns.includes(column))) return null;
  return cleaned;
}

function customParserProfilePrefix(accountId: string): string {
  return `account:${accountId}:`;
}

function sanitizeCustomParserName(value: string): string {
  const normalized = value.replace(/[\r\n\t:]+/g, ' ').replace(/\s+/g, ' ').trim();
  return normalized.slice(0, 80) || 'Własny parser';
}

function isImportColumnMapping(value: unknown): value is ImportColumnMappingDto {
  if (!value || typeof value !== 'object') return false;
  const mapping = value as Partial<ImportColumnMappingDto>;
  return Boolean(mapping.operationDate && mapping.description && (mapping.amount || mapping.debit || mapping.credit));
}

function transactionUpsertArgs(transaction: Transaction) {
  const snapshot = transaction.snapshot();
  const data = {
    accountId: snapshot.accountId,
    operationDate: snapshot.operationDate,
    bookingDate: snapshot.bookingDate,
    description: snapshot.description,
    rawDescription: snapshot.rawDescription,
    counterpartyName: snapshot.counterpartyName,
    transactionTitle: snapshot.transactionTitle,
    operationType: snapshot.operationType,
    amountMinor: snapshot.amount.amountMinor,
    currency: snapshot.amount.currency,
    amountBaseMinor: snapshot.amountBase ? snapshot.amountBase.amountMinor : null,
    type: snapshot.type,
    categoryId: snapshot.categoryId,
    counterAccountId: snapshot.counterAccountId,
    isInternalTransfer: snapshot.isInternalTransfer,
    transferGroupId: snapshot.transferGroupId,
    note: snapshot.note,
    importBatchId: snapshot.importBatchId,
    dedupHash: snapshot.dedupHash,
    createdAt: snapshot.createdAt,
    updatedAt: snapshot.updatedAt,
    deletedAt: snapshot.deletedAt
  };
  return {
    where: { id: snapshot.id },
    create: { id: snapshot.id, ...data },
    update: data
  };
}

function toPreviewRow(row: ParsedImportRow): ImportPreviewRowDto {
  return {
    rowNumber: row.rowNumber,
    operationDate: row.operationDate?.toISOString() ?? null,
    bookingDate: row.bookingDate?.toISOString() ?? null,
    description: row.description,
    counterpartyName: row.counterpartyName,
    transactionTitle: row.transactionTitle,
    operationType: row.operationType,
    amountMinor: row.amountMinor?.toString() ?? null,
    currency: row.currency,
    type: row.type,
    errors: row.errors
  };
}

function toSkippedRow(row: ParsedImportRow, reason: string): ImportSkippedRowDto {
  return {
    rowNumber: row.rowNumber,
    operationDate: row.operationDate?.toISOString() ?? null,
    bookingDate: row.bookingDate?.toISOString() ?? null,
    description: row.description,
    counterpartyName: row.counterpartyName,
    transactionTitle: row.transactionTitle,
    amountMinor: row.amountMinor?.toString() ?? null,
    currency: row.currency,
    reason
  };
}
