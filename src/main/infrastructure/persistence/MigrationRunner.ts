import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import type Database from 'better-sqlite3';

/**
 * MigrationRunner — aplikuje pliki migration.sql do ZASZYFROWANEJ bazy.
 *
 * Dlaczego wlasny runner, a nie `prisma migrate deploy`?
 * Prisma Migrate (CLI) otwiera plik bazy bez znajomosci klucza szyfrujacego, wiec nie potrafi
 * dzialac na zaszyfrowanej bazie. Migracje SQL generuje Prisma (dev, baza nieszyfrowana),
 * a tutaj aplikujemy te same pliki na polaczeniu z ustawionym PRAGMA key.
 *
 * Zastosowane migracje sledzimy we wlasnej tabeli `_app_migrations`.
 */
export class MigrationRunner {
  constructor(
    private readonly db: Database.Database,
    private readonly migrationsDir: string
  ) {}

  run(): string[] {
    const pending = this.pendingNames();
    this.ensureTable();
    // A failure rolls back the entire upgrade, not only its final migration.
    this.db.transaction(() => {
      for (const name of pending) {
        const sql = readFileSync(join(this.migrationsDir, name, 'migration.sql'), 'utf8');
        this.db.exec(sql);
        this.db
          .prepare('INSERT INTO "_app_migrations" ("name", "appliedAt") VALUES (?, ?)')
          .run(name, new Date().toISOString());
      }
    })();
    return this.appliedNames();
  }

  pendingNames(): string[] {
    const available = this.availableMigrations();
    const hasTable = this.db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='_app_migrations'").get();
    const applied = new Set(hasTable ? this.appliedNames() : []);
    if ([...applied].some(name => !available.includes(name))) {
      throw new Error('Ta baza pochodzi z nowszej lub niezgodnej wersji programu. Zainstaluj odpowiednią wersję. Baza nie została zmieniona.');
    }
    return available.filter(name => !applied.has(name));
  }

  appliedNames(): string[] {
    this.ensureTable();
    const rows = this.db
      .prepare('SELECT "name" FROM "_app_migrations" ORDER BY "name" ASC')
      .all() as Array<{ name: string }>;
    return rows.map((r) => r.name);
  }

  private ensureTable(): void {
    this.db.exec(
      'CREATE TABLE IF NOT EXISTS "_app_migrations" ("name" TEXT PRIMARY KEY NOT NULL, "appliedAt" TEXT NOT NULL)'
    );
  }

  private availableMigrations(): string[] {
    let entries: string[];
    try {
      entries = readdirSync(this.migrationsDir);
    } catch {
      throw new Error(
        'Nie można uruchomić programu: brakuje plików potrzebnych do przygotowania bazy. ' +
          'Zainstaluj ponownie aplikację z pełnego pakietu. Nie usuwaj swojej bazy ani kopii danych.'
      );
    }
    return entries
      .filter((name) => {
        try {
          return statSync(join(this.migrationsDir, name)).isDirectory();
        } catch {
          return false;
        }
      })
      .sort((a, b) => a.localeCompare(b));
  }
}
