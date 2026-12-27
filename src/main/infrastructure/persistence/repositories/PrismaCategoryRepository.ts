import { Category } from '@main/domain/banking/Category';
import { CategoryRepository } from '@main/domain/ports/repositories';
import type { PrismaClient } from '../generated';
import { categoryToDomain } from '../mappers';

export class PrismaCategoryRepository implements CategoryRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async findById(id: string): Promise<Category | null> {
    const row = await this.prisma.category.findUnique({ where: { id } });
    return row ? categoryToDomain(row) : null;
  }

  async findAll(): Promise<Category[]> {
    const rows = await this.prisma.category.findMany({ orderBy: { name: 'asc' } });
    return rows.map(categoryToDomain);
  }

  async save(category: Category): Promise<void> {
    const s = category.snapshot();
    const data = {
      name: s.name,
      kind: s.kind,
      parentId: s.parentId,
      color: s.color,
      icon: s.icon,
      createdAt: s.createdAt,
      updatedAt: s.updatedAt
    };
    await this.prisma.category.upsert({
      where: { id: s.id },
      create: { id: s.id, ...data },
      update: data
    });
  }
}
