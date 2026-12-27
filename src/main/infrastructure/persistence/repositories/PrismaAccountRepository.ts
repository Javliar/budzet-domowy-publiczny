import { Account } from '@main/domain/banking/Account';
import { AccountRepository } from '@main/domain/ports/repositories';
import type { PrismaClient } from '../generated';
import { accountToDomain } from '../mappers';

export class PrismaAccountRepository implements AccountRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async findById(id: string): Promise<Account | null> {
    const row = await this.prisma.account.findUnique({ where: { id } });
    return row ? accountToDomain(row) : null;
  }

  async findAll(): Promise<Account[]> {
    const rows = await this.prisma.account.findMany({
      where: { deletedAt: null },
      orderBy: { name: 'asc' }
    });
    return rows.map(accountToDomain);
  }

  async save(account: Account): Promise<void> {
    const s = account.snapshot();
    const data = {
      name: s.name,
      institution: s.institution,
      type: s.type,
      currency: s.currency,
      isActive: s.isActive,
      createdAt: s.createdAt,
      updatedAt: s.updatedAt,
      deletedAt: s.deletedAt
    };
    await this.prisma.account.upsert({
      where: { id: s.id },
      create: { id: s.id, ...data },
      update: data
    });
  }
}
