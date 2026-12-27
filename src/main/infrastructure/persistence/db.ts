import Database from 'better-sqlite3-multiple-ciphers';
import { PrismaGenericBetterSQLite3 } from 'prisma-generic-better-sqlite3';
import { createRequire } from 'node:module';
import { MigrationRunner } from './MigrationRunner';
import { snapshotDatabase } from './databaseSnapshot';
import { existsSync } from 'node:fs';
import type { PrismaClient as PrismaClientType } from './generated';

const require = createRequire(import.meta.url);
const { PrismaClient } = require('./generated') as typeof import('./generated');

export interface OpenDatabaseOptions {
  /** Sciezka do pliku zaszyfrowanej bazy (w katalogu userData). */
  dbPath: string;
  /** Passphrase do PRAGMA key (z KeyManagera). */
  passphrase: string;
  /** Katalog z migracjami (prisma/migrations w dev, resources/migrations w produkcji). */
  migrationsDir: string;
}

export interface DbHandle {
  readonly isClosed?: boolean;
  prisma: PrismaClientType;
  raw: Database.Database;
  appliedMigrations: string[];
  close(): void;
}

/**
 * Otwiera zaszyfrowane polaczenie, ustawia pragmy, uruchamia migracje
 * i buduje klienta Prisma na adapterze korzystajacym z TEGO SAMEGO polaczenia.
 */
export function openDatabase(opts: OpenDatabaseOptions): DbHandle {
  const existed = existsSync(opts.dbPath);
  const raw = new Database(opts.dbPath);
  try {

  // 1) Szyfrowanie: wybor szyfru (AES-256 / SQLCipher) PRZED kluczem, nastepnie klucz.
  raw.pragma(`cipher='sqlcipher'`);
  raw.pragma(`key='${escapeSql(opts.passphrase)}'`);

  // 2) Weryfikacja, ze klucz jest poprawny (odczyt naglowka). Rzuca, gdy zly klucz/uszkodzony plik.
  raw.exec('SELECT count(*) FROM sqlite_master');

  // Reject future schemas before changing even journal settings.
  const runner = new MigrationRunner(raw, opts.migrationsDir);
  const pending = runner.pendingNames();
  if (existed && pending.length > 0) {
    snapshotDatabase(opts.dbPath, `${opts.dbPath}.przed-aktualizacja-${Date.now()}.db`, opts.passphrase);
  }

  // 3) Pragmy wydajnosciowe/integralnosciowe.
  raw.pragma('journal_mode = WAL');
  raw.pragma('foreign_keys = ON');
  raw.pragma('synchronous = NORMAL');
  raw.pragma('busy_timeout = 5000');

  // 4) Migracje na zaszyfrowanym polaczeniu.
  const appliedMigrations = runner.run();

  // 5) Klient Prisma na adapterze better-sqlite3 (to samo polaczenie => spojny format danych).
  const adapter = new PrismaGenericBetterSQLite3({ database: raw });
  const prisma = new PrismaClient({ adapter: adapter as any });

  return {
    get isClosed() { return !raw.open; },
    prisma,
    raw,
    appliedMigrations,
    close: () => {
      if (!raw.open) return;
      void prisma.$disconnect().catch(() => { /* Connection is already being retired. */ });
      raw.close();
    }
  };
  } catch (error) {
    raw.close();
    throw error;
  }
}

function escapeSql(value: string): string {
  return value.replace(/'/g, "''");
}
