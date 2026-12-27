import { DomainError, err, ok, Result } from '../shared/Result';
import { CategoryKind } from './types';

export interface CategoryProps {
  id: string;
  name: string;
  kind: CategoryKind;
  parentId: string | null;
  color: string | null;
  icon: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export class Category {
  private constructor(private props: CategoryProps) {}

  static create(input: {
    id: string;
    name: string;
    kind: CategoryKind;
    parentId?: string | null;
    color?: string | null;
    icon?: string | null;
  }): Result<Category> {
    if (input.name.trim().length === 0) {
      return err(new DomainError('CATEGORY_NAME_REQUIRED', 'Nazwa kategorii jest wymagana'));
    }
    const now = new Date();
    return ok(
      new Category({
        id: input.id,
        name: input.name.trim(),
        kind: input.kind,
        parentId: input.parentId ?? null,
        color: input.color ?? null,
        icon: input.icon ?? null,
        createdAt: now,
        updatedAt: now
      })
    );
  }

  static reconstitute(props: CategoryProps): Category {
    return new Category(props);
  }

  get id(): string {
    return this.props.id;
  }
  snapshot(): Readonly<CategoryProps> {
    return this.props;
  }
}
