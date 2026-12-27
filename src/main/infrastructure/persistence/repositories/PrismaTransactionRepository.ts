import { Transaction } from '@main/domain/banking/Transaction';
import {
  TransactionListCriteria,
  TransactionPage,
  TransactionRepository
} from '@main/domain/ports/repositories';
import type { PrismaClient } from '../generated';
import { transactionToDomain } from '../mappers';
import { visibleTransactionScope } from '../transactionScope';

export class PrismaTransactionRepository implements TransactionRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async findById(id: string): Promise<Transaction | null> {
    const row = await this.prisma.transaction.findFirst({ where: { id, ...visibleTransactionScope } });
    return row ? transactionToDomain(row) : null;
  }

  async existsByDedupHash(accountId: string, dedupHash: string): Promise<boolean> {
    const count = await this.prisma.transaction.count({ where: { accountId, dedupHash } });
    return count > 0;
  }

  async list(criteria: TransactionListCriteria): Promise<TransactionPage> {
    const where = this.buildWhere(criteria);
    const take = criteria.limit + 1;

    const [rows, totals] = await Promise.all([
      this.prisma.transaction.findMany({
        where,
        orderBy: this.buildOrderBy(criteria),
        take,
        ...(criteria.cursor ? { cursor: { id: criteria.cursor }, skip: 1 } : {})
      }),
      this.prisma.transaction.groupBy({
        by: ['currency'],
        where,
        _sum: { amountMinor: true },
        _count: { _all: true }
      })
    ]);

    const hasMore = rows.length > criteria.limit;
    const page = hasMore ? rows.slice(0, criteria.limit) : rows;
    const last = page[page.length - 1];
    return {
      items: page.map(transactionToDomain),
      nextCursor: hasMore && last ? last.id : null,
      summary: {
        totalCount: totals.reduce((sum, item) => sum + item._count._all, 0),
        amountByCurrency: totals
          .map((item) => ({ currency: item.currency, amountMinor: String(item._sum.amountMinor ?? 0), count: item._count._all }))
          .sort((a, b) => a.currency.localeCompare(b.currency, 'pl'))
      }
    };
  }

  async listForExport(criteria: TransactionListCriteria, maxRows: number) {
    const safeMaxRows = Math.max(1, Math.floor(maxRows));
    const rows = await this.prisma.transaction.findMany({
      where: this.buildWhere(criteria),
      orderBy: this.buildOrderBy(criteria),
      take: safeMaxRows + 1
    });
    return {
      items: rows.slice(0, safeMaxRows).map(transactionToDomain),
      truncated: rows.length > safeMaxRows
    };
  }

  async save(transaction: Transaction): Promise<void> {
    await this.prisma.transaction.upsert(this.upsertArgs(transaction));
  }

  async saveMany(transactions: Transaction[]): Promise<void> {
    await this.prisma.$transaction(transactions.map((transaction) => this.prisma.transaction.upsert(this.upsertArgs(transaction))));
  }

  private buildWhere(criteria: TransactionListCriteria) {
    const where: Record<string, unknown> = { ...visibleTransactionScope };
    if (criteria.accountId) where.accountId = criteria.accountId;
    if (criteria.type) where.type = criteria.type;
    if (criteria.categoryId) where.categoryId = criteria.categoryId;
    if (criteria.from || criteria.to) {
      where.bookingDate = {
        ...(criteria.from ? { gte: criteria.from } : {}),
        ...(criteria.to ? { lte: criteria.to } : {})
      };
    }
    if (criteria.search && criteria.search.trim().length > 0) {
      const query = criteria.search.trim();
      where.AND = appendAnd(where.AND, [
        {
          OR: [
            { description: { contains: query } },
            { rawDescription: { contains: query } },
            { transactionTitle: { contains: query } },
            { counterpartyName: { contains: query } },
            { operationType: { contains: query } }
          ]
        }
      ]);
    }
    for (const filter of criteria.filters ?? []) this.applyFilter(where, filter);
    return where;
  }

  private buildOrderBy(criteria: TransactionListCriteria): Array<Record<string, 'asc' | 'desc'>> {
    const dir = criteria.sortDir ?? 'desc';
    if (criteria.sortKey === 'amount') return [{ amountMinor: dir }, { id: dir }];
    if (criteria.sortKey === 'account') return [{ accountId: dir }, { bookingDate: 'desc' }, { id: 'desc' }];
    if (criteria.sortKey === 'title') return [{ transactionTitle: dir }, { description: dir }, { id: dir }];
    if (criteria.sortKey === 'counterparty') return [{ counterpartyName: dir }, { bookingDate: 'desc' }, { id: 'desc' }];
    if (criteria.sortKey === 'operationType') return [{ operationType: dir }, { bookingDate: 'desc' }, { id: 'desc' }];
    if (criteria.sortKey === 'type') return [{ type: dir }, { bookingDate: 'desc' }, { id: 'desc' }];
    if (criteria.sortKey === 'category') return [{ categoryId: dir }, { bookingDate: 'desc' }, { id: 'desc' }];
    return [{ bookingDate: dir }, { id: dir }];
  }

  private applyFilter(where: Record<string, unknown>, filter: NonNullable<TransactionListCriteria['filters']>[number]): void {
    const values = (filter.values ?? []).filter(Boolean);
    const search = filter.search?.trim();

    if (filter.field === 'date') {
      const from = filter.from ? startOfDay(filter.from) : undefined;
      const to = filter.to ? endOfDay(filter.to) : filter.from ? endOfDay(filter.from) : undefined;
      if (from || to) where.bookingDate = { ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) };
      return;
    }
    if (filter.field === 'account' && values.length > 0) {
      where.accountId = { in: values };
      return;
    }
    if (filter.field === 'type' && values.length > 0) {
      where.type = { in: values };
      return;
    }
    if (filter.field === 'category' && values.length > 0) {
      const ids = values.filter((value) => value !== '__NULL__');
      const categoryOr = [
        ...(ids.length > 0 ? [{ categoryId: { in: ids } }] : []),
        ...(values.includes('__NULL__') ? [{ categoryId: null }] : [])
      ];
      if (categoryOr.length > 0) where.AND = appendAnd(where.AND, [{ OR: categoryOr }]);
      return;
    }
    if (filter.field === 'amount') {
      const amountValues = values.map(parseFilterAmountMinor).filter((value): value is bigint => value !== null);
      const amountSearch = search ? parseFilterAmountMinor(search) : null;
      const all = [...amountValues, ...(amountSearch === null ? [] : [amountSearch])];
      if (all.length > 0) where.amountMinor = { in: all };
      return;
    }

    const dbField = filter.field === 'counterparty' ? 'counterpartyName' : filter.field === 'operationType' ? 'operationType' : null;
    if (dbField) {
      const andItems = [];
      if (values.length > 0) andItems.push({ [dbField]: { in: values } });
      if (search) andItems.push({ [dbField]: { contains: search } });
      if (andItems.length > 0) where.AND = appendAnd(where.AND, andItems);
      return;
    }
    if (filter.field === 'title') {
      const titleOr = [
        ...(values.length > 0 ? [{ transactionTitle: { in: values } }, { description: { in: values } }] : []),
        ...(search ? [{ transactionTitle: { contains: search } }, { description: { contains: search } }] : [])
      ];
      if (titleOr.length > 0) where.AND = appendAnd(where.AND, [{ OR: titleOr }]);
    }
  }

  private upsertArgs(transaction: Transaction) {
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
}

function appendAnd(current: unknown, items: Array<Record<string, unknown>>): Array<Record<string, unknown>> {
  const existing = Array.isArray(current) ? current as Array<Record<string, unknown>> : current ? [current as Record<string, unknown>] : [];
  return [...existing, ...items];
}

function startOfDay(value: string): Date {
  return new Date(`${value.slice(0, 10)}T00:00:00.000`);
}

function endOfDay(value: string): Date {
  return new Date(`${value.slice(0, 10)}T23:59:59.999`);
}

function parseFilterAmountMinor(value: string): bigint | null {
  const normalized = value.replace(/\s/g, '').replace(/[A-Za-złŁ€$]/g, '').replace(',', '.').replace(/[^0-9.-]/g, '');
  if (!normalized || normalized === '-' || normalized === '.') return null;
  const sign = normalized.startsWith('-') ? -1n : 1n;
  const unsigned = normalized.replace(/^-/, '');
  const [whole = '0', fraction = ''] = unsigned.split('.');
  const digits = `${whole || '0'}${fraction.padEnd(2, '0').slice(0, 2)}`;
  return sign * BigInt(digits);
}
