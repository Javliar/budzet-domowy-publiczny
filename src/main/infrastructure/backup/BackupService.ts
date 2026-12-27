import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { basename, dirname, extname, join, resolve } from 'node:path';
import Database from 'better-sqlite3-multiple-ciphers';
import type { BackupDto, BackupRetentionDto, BackupScheduleDto, BackupScheduleFrequencyDto, RestoreBackupResultDto, UndoPointDto, UndoPointKind } from '@shared/types/dto';

export const DEFAULT_BACKUP_RETENTION: BackupRetentionDto = { mode: 'OFF', keepLast: 10, maxAgeDays: 180 };
const DEMO_BACKUP_FILE = 'demo-wizualizacje-domowy-portfel.db';
import { MigrationRunner } from '../persistence/MigrationRunner';
import { atomicCopyFile, rekeyDatabase, snapshotDatabase } from '../persistence/databaseSnapshot';
import { atomicWriteFile, readRecoverableJson, writeRecoverableJson } from '../persistence/atomicFile';

const SCHEDULE_FILE = 'backup-schedule.json';
const UNDO_FILE = 'undo-journal.json';
/** Ile ostatnich operacji można cofnąć (starsze kopie usuwamy, żeby nie zajmowały miejsca). */
/** Ile kopii trzymamy: zwykłe operacje (usunięcia, zmiany hurtowe) i osobno importy. */
export const UNDO_OPERATION_DEPTH = 10;
export const UNDO_IMPORT_DEPTH = 3;
export const UNDO_MAJOR_DEPTH = 3;
const UNDO_DEPTH: Record<UndoPointKind, number> = { IMPORT: UNDO_IMPORT_DEPTH, MAJOR: UNDO_MAJOR_DEPTH, OPERATION: UNDO_OPERATION_DEPTH };
/** Rodzaj punktu; starsze wpisy bez pola `kind` zapisywały tylko importy i duże operacje — import poznajemy po etykiecie. */
export const undoKindOf = (p: Pick<UndoPointDto, 'kind' | 'label'>): UndoPointKind => p.kind ?? (/^Import\b/.test(p.label) ? 'IMPORT' : 'OPERATION');
/** Punkty do zachowania (od najnowszego): limit liczony osobno dla każdego rodzaju. */
export function undoPointsToKeep(points: UndoPointDto[]): { keep: UndoPointDto[]; drop: UndoPointDto[] } {
  const keep: UndoPointDto[] = [], drop: UndoPointDto[] = [];
  const used: Record<UndoPointKind, number> = { IMPORT: 0, MAJOR: 0, OPERATION: 0 };
  for (const p of points) {
    const kind = undoKindOf(p);
    if (used[kind] < UNDO_DEPTH[kind]) { used[kind] += 1; keep.push(p); } else drop.push(p);
  }
  return { keep, drop };
}
const PORTABLE_BACKUP_APP = 'twoj-budzet';
const MAX_PORTABLE_BACKUP_FILE_BYTES = 256 * 1024 * 1024;
const MAX_PORTABLE_DATABASE_BYTES = 180 * 1024 * 1024;

type PortableBackupPayload = {
  v: 1;
  app: typeof PORTABLE_BACKUP_APP;
  exportedAt: string;
  db: { fileName: string; base64: string };
  key: { kdf: 'scrypt'; salt: string; iv: string; authTag: string; ciphertext: string };
};

export type PreparedPortableBackup = {
  passphrase: string;
  sourcePath: string;
  tempDbPath: string;
  safetyPath: string;
};

export class BackupService {
  constructor(
    private readonly dbPath: string,
    private readonly backupDir: string,
    private readonly dbPassphrase?: string,
    private readonly migrationsDir?: string
  ) {}

  createBackup(): BackupDto {
    if (!existsSync(this.dbPath)) throw new Error('Nie znaleziono pliku bazy danych');
    mkdirSync(this.backupDir, { recursive: true });
    const stamp = `${new Date().toISOString().replace(/[:.]/g, '-')}-${randomBytes(4).toString('hex')}`;
    const target = join(this.backupDir, `domowy-portfel-${stamp}.db`);
    this.assertCanValidateDatabases();
    snapshotDatabase(this.dbPath, target, this.dbPassphrase!);
    this.assertValidDatabaseFile(target, this.dbPassphrase!);
    return this.toDto(target);
  }

  createDemoBackup(): BackupDto {
    if (!this.dbPassphrase || !this.migrationsDir) throw new Error('Brak konfiguracji do utworzenia bazy demonstracyjnej');
    mkdirSync(this.backupDir, { recursive: true });
    const target = join(this.backupDir, DEMO_BACKUP_FILE);
    this.removeSqliteSidecarsFor(target);
    if (existsSync(target)) unlinkSync(target);
    const db = new Database(target);
    try {
      db.pragma(`cipher='sqlcipher'`);
      db.pragma(`key='${escapeSql(this.dbPassphrase)}'`);
      db.exec('SELECT count(*) FROM sqlite_master');
      db.pragma('journal_mode = DELETE');
      db.pragma('foreign_keys = ON');
      db.pragma('synchronous = FULL');
      new MigrationRunner(db, this.migrationsDir).run();
      seedDemoDatabase(db);
      db.pragma('optimize');
    } finally {
      db.close();
    }
    this.removeSqliteSidecarsFor(target);
    this.assertValidDatabaseFile(target, this.dbPassphrase);
    return this.toDto(target);
  }

  exportPortableBackup(targetPath: string, dbPassphrase: string, exportPassword: string): BackupDto {
    if (!existsSync(this.dbPath)) throw new Error('Nie znaleziono pliku bazy danych');
    if (exportPassword.trim().length < 8) throw new Error('Hasło eksportu musi mieć co najmniej 8 znaków');
    if (exportPassword.length > 256) throw new Error('Hasło eksportu może mieć maksymalnie 256 znaków');
    if (statSync(this.dbPath).size > MAX_PORTABLE_DATABASE_BYTES) {
      throw new Error('Baza danych jest zbyt duża, aby utworzyć przenośny backup. Maksymalny rozmiar bazy to 180 MB.');
    }
    const target = resolve(targetPath);
    if (extname(target).toLowerCase() !== '.tbbackup') {
      throw new Error('Przenośny backup powinien mieć rozszerzenie .tbbackup');
    }
    ensureDir(target);
    const snapshot = join(dirname(target), `.export-${randomBytes(12).toString('hex')}.db`);
    let bytes: Buffer;
    try {
      snapshotDatabase(this.dbPath, snapshot, dbPassphrase);
      this.assertValidDatabaseFile(snapshot, dbPassphrase);
      if (statSync(snapshot).size > MAX_PORTABLE_DATABASE_BYTES) throw new Error('Baza danych przekracza limit przenośnej kopii (180 MB).');
      bytes = readFileSync(snapshot);
    } finally {
      this.removeSqliteSidecarsFor(snapshot);
      if (existsSync(snapshot)) unlinkSync(snapshot);
    }
    const payload: PortableBackupPayload = {
      v: 1,
      app: PORTABLE_BACKUP_APP,
      exportedAt: new Date().toISOString(),
      db: {
        fileName: basename(this.dbPath),
        base64: bytes.toString('base64')
      },
      key: encryptPassphrase(dbPassphrase, exportPassword)
    };
    atomicWriteFile(target, JSON.stringify(payload));
    return this.toDto(target);
  }

  createScheduledBackupIfDue(): BackupDto | null {
    const schedule = this.getSchedule();
    if (schedule.frequency === 'DISABLED' || !this.isScheduleDue(schedule)) { this.applyRetention(); return null; }

    const backup = this.createBackup();
    this.writeSchedule({
      ...schedule,
      lastBackupAt: backup.createdAt,
      lastBackupFileName: backup.fileName
    });
    this.applyRetention();
    return backup;
  }

  /** Kopia bazy tuż przed operacją, którą można potem cofnąć. Zwraca id punktu. */
  createUndoPoint(label: string, kind: UndoPointKind = 'OPERATION'): UndoPointDto {
    if (!existsSync(this.dbPath)) throw new Error('Nie znaleziono pliku bazy danych');
    this.assertCanValidateDatabases();
    mkdirSync(this.backupDir, { recursive: true });
    const createdAt = new Date().toISOString();
    const id = `${createdAt.replace(/[:.]/g, '-')}-${randomBytes(3).toString('hex')}`;
    const fileName = `przed-operacja-${id}.db`;
    snapshotDatabase(this.dbPath, join(this.backupDir, fileName), this.dbPassphrase!);
    const point: UndoPointDto = { id, label: label.slice(0, 120), createdAt, fileName, kind };
    const { keep, drop } = undoPointsToKeep([point, ...this.listUndoPoints()]);
    for (const old of drop) this.removeUndoFile(old);
    this.writeUndoJournal(keep);
    return point;
  }

  /** Punkty cofnięcia od najnowszego; pomija te, których plik zniknął. */
  listUndoPoints(): UndoPointDto[] {
    const path = join(this.backupDir, UNDO_FILE);
    if (!existsSync(path)) return [];
    try {
      const parsed = JSON.parse(readFileSync(path, 'utf8')) as unknown;
      if (!Array.isArray(parsed)) return [];
      return parsed.filter((p): p is UndoPointDto => !!p && typeof p.id === 'string' && typeof p.label === 'string' && typeof p.createdAt === 'string' && typeof p.fileName === 'string' && /^przed-operacja-[\w-]+\.db$/.test(p.fileName))
        .filter((p) => existsSync(join(this.backupDir, p.fileName)))
        .map((p) => ({ id: p.id, label: p.label, createdAt: p.createdAt, fileName: p.fileName, ...(p.kind === 'IMPORT' || p.kind === 'MAJOR' || p.kind === 'OPERATION' ? { kind: p.kind } : {}) }));
    } catch { return []; }
  }

  /** Usuwa punkt (np. gdy operacja się nie udała) razem z kopią. */
  discardUndoPoint(id: string): void {
    const all = this.listUndoPoints();
    const point = all.find((p) => p.id === id);
    if (point) this.removeUndoFile(point);
    this.writeUndoJournal(all.filter((p) => p.id !== id));
  }

  /** Cofa ostatnią operację: przywraca kopię sprzed niej (z kopią bieżącego stanu). Wymaga ponownego uruchomienia. */
  undoLast(expectedId: string): RestoreBackupResultDto & { undone: UndoPointDto } {
    const [last] = this.listUndoPoints();
    if (!last) throw new Error('Nie ma operacji do cofnięcia.');
    if (last.id !== expectedId) throw new Error('Lista operacji zmieniła się — odśwież i spróbuj ponownie.');
    return this.undoTo(expectedId);
  }

  /**
   * Cofa do stanu sprzed wskazanej operacji — także starszej niż ostatnia (np. import sprzed kilku usunięć).
   * Punkty nowsze od wskazanego opisują stany, które przestają istnieć, więc znikają razem z nim; starsze zostają.
   * Bieżący stan zapisuje restoreBackup jako kopię „przed przywróceniem”.
   */
  undoTo(id: string, expectedLatestId?: string): RestoreBackupResultDto & { undone: UndoPointDto; alsoUndone: UndoPointDto[] } {
    const all = this.listUndoPoints();
    // Okno pokazało listę z ostatnią operacją expectedLatestId; jeśli w międzyczasie doszła nowa, nie cofamy jej po cichu.
    if (expectedLatestId !== undefined && all[0]?.id !== expectedLatestId) throw new Error('Lista operacji zmieniła się — odśwież i spróbuj ponownie.');
    const index = all.findIndex((p) => p.id === id);
    if (index < 0) throw new Error('Tej operacji nie ma już na liście — odśwież i spróbuj ponownie.');
    const point = all[index]!;
    const result = this.restoreBackup(join(this.backupDir, point.fileName));
    const removed = all.slice(0, index + 1);
    for (const p of removed) this.removeUndoFile(p);
    this.writeUndoJournal(all.slice(index + 1));
    return { ...result, undone: point, alsoUndone: removed.slice(0, index) };
  }

  private removeUndoFile(point: UndoPointDto): void {
    try { const p = join(this.backupDir, point.fileName); if (existsSync(p)) unlinkSync(p); this.removeSqliteSidecarsFor(p); } catch { /* plik zajęty — zostanie usunięty przez zasadę kopii */ }
  }

  private writeUndoJournal(points: UndoPointDto[]): void {
    mkdirSync(this.backupDir, { recursive: true });
    atomicWriteFile(join(this.backupDir, UNDO_FILE), JSON.stringify(points));
  }

  updateRetention(retention: BackupRetentionDto): BackupScheduleDto {
    const next: BackupScheduleDto = { ...this.getSchedule(), retention: normalizeRetention(retention) };
    this.writeSchedule(next);
    return next;
  }

  /** Kopie, które polityka przechowywania usunie. Nigdy: kopia demonstracyjna i najnowsza kopia. */
  retentionCandidates(retention: BackupRetentionDto = this.getSchedule().retention ?? DEFAULT_BACKUP_RETENTION, now = Date.now()): BackupDto[] {
    const policy = normalizeRetention(retention);
    if (policy.mode === 'OFF') return [];
    const undoFiles = new Set(this.listUndoPoints().map((p) => p.fileName));
    const copies = this.listBackups().filter((b) => b.fileName !== DEMO_BACKUP_FILE && !undoFiles.has(b.fileName));
    const [, ...older] = copies; // najnowsza zawsze zostaje
    if (policy.mode === 'KEEP_LAST') return copies.slice(Math.max(1, policy.keepLast));
    const limit = now - policy.maxAgeDays * 86_400_000;
    return older.filter((b) => { const t = Date.parse(b.createdAt); return Number.isFinite(t) && t < limit; });
  }

  /** Usuwa stare kopie według zapisanej polityki; błędy pojedynczych plików nie przerywają pracy. */
  applyRetention(): { deleted: string[] } {
    const deleted: string[] = [];
    const schedule = this.getSchedule();
    for (const backup of this.retentionCandidates()) {
      try { this.deleteBackup(backup.path); deleted.push(backup.fileName); } catch { /* plik zajęty lub już usunięty */ }
    }
    // Sprzątanie nie zmienia terminu kolejnej kopii cyklicznej.
    if (deleted.length) this.writeSchedule({ ...this.getSchedule(), lastBackupAt: schedule.lastBackupAt, lastBackupFileName: schedule.lastBackupFileName });
    return { deleted };
  }

  getSchedule(): BackupScheduleDto {
    const defaults: BackupScheduleDto = { frequency: 'DISABLED', lastBackupAt: null, lastBackupFileName: null };
    const path = this.schedulePath();
    const parsed = readRecoverableJson(path, isBackupSchedule);
    if (!parsed) return defaults;
    return parsed;
  }

  updateSchedule(frequency: BackupScheduleFrequencyDto): BackupScheduleDto {
    const current = this.getSchedule();
    const next: BackupScheduleDto = {
      ...current,
      frequency
    };
    this.writeSchedule(next);
    return next;
  }

  listBackups(): BackupDto[] {
    if (!existsSync(this.backupDir)) return [];
    return readdirSync(this.backupDir)
      .filter((name) => name.endsWith('.db'))
      .map((name) => this.toDto(join(this.backupDir, name)))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  validateRestoreBackup(path: string): BackupDto {
    const source = this.resolveRestorePath(path);
    this.assertCanValidateDatabases();
    this.assertValidDatabaseFile(source, this.dbPassphrase!);
    return this.toDto(source);
  }

  validateExternalBackup(path: string): void {
    this.assertCanValidateDatabases();
    if (extname(path).toLowerCase() !== '.db' || !existsSync(path)) throw new Error('Nie znaleziono poprawnego pliku bazy .db.');
    this.assertValidDatabaseFile(path, this.dbPassphrase!);
  }

  deleteBackup(path: string): { deleted: true } {
    const source = this.resolveRestorePath(path);
    unlinkSync(source);
    this.removeSqliteSidecarsFor(source);
    const schedule = this.getSchedule();
    if (schedule.lastBackupFileName === basename(source)) {
      this.writeSchedule({ ...schedule, lastBackupAt: null, lastBackupFileName: null });
    }
    return { deleted: true };
  }

  restoreBackup(path: string): RestoreBackupResultDto {
    const source = this.resolveRestorePath(path);
    if (!existsSync(this.dbPath)) throw new Error('Nie znaleziono aktualnej bazy danych');
    this.assertCanValidateDatabases();
    try {
      this.assertValidDatabaseFile(source, this.dbPassphrase!);
    } catch (error) {
      if (basename(source) !== 'demo-wizualizacje-domowy-portfel.db') throw error;
      this.createDemoBackup();
      this.assertValidDatabaseFile(source, this.dbPassphrase!);
    }

    mkdirSync(this.backupDir, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const safetyPath = join(this.backupDir, `przed-przywroceniem-${stamp}.db`);
    snapshotDatabase(this.dbPath, safetyPath, this.dbPassphrase!);

    try {
      this.replaceDatabase(source, this.dbPassphrase!);
    } catch (error) {
      atomicCopyFile(safetyPath, this.dbPath);
      this.removeSqliteSidecars();
      throw error;
    }

    return {
      restoredFrom: this.toDto(source),
      safetyBackup: this.toDto(safetyPath),
      restartRequired: true
    };
  }

  restoreExternalBackup(path: string): void {
    const source = resolve(path);
    if (extname(source).toLowerCase() !== '.db' || !existsSync(source)) {
      throw new Error('Wybierz poprawny plik backupu bazy danych .db');
    }
    this.assertCanValidateDatabases();
    this.assertValidDatabaseFile(source, this.dbPassphrase!);

    mkdirSync(this.backupDir, { recursive: true });
    let safetyPath: string | null = null;
    if (existsSync(this.dbPath)) {
      const stamp = new Date().toISOString().replace(/[:.]/g, '-');
      safetyPath = join(this.backupDir, `awaryjna-kopia-przed-przywroceniem-${stamp}.db`);
      try {
        snapshotDatabase(this.dbPath, safetyPath, this.dbPassphrase!);
      } catch {
        // Startup recovery can start from a damaged/unreadable database. Preserve
        // its raw files for recovery; do not prevent restoring a verified backup.
        atomicCopyFile(this.dbPath, safetyPath);
        for (const suffix of ['-wal', '-shm']) {
          if (existsSync(`${this.dbPath}${suffix}`)) atomicCopyFile(`${this.dbPath}${suffix}`, `${safetyPath}${suffix}`);
        }
      }
    }
    try {
      this.replaceDatabase(source, this.dbPassphrase!);
    } catch (error) {
      this.removeSqliteSidecars();
      if (safetyPath) {
        atomicCopyFile(safetyPath, this.dbPath);
        for (const suffix of ['-wal', '-shm']) {
          if (existsSync(`${safetyPath}${suffix}`)) atomicCopyFile(`${safetyPath}${suffix}`, `${this.dbPath}${suffix}`);
        }
      }
      throw error;
    }
  }

  restorePortableBackup(path: string, exportPassword: string): { result: RestoreBackupResultDto; passphrase: string } {
    const prepared = this.preparePortableBackupForCommit(path, exportPassword);
    return {
      passphrase: prepared.passphrase,
      result: this.commitPreparedPortableBackup(prepared)
    };
  }

  preparePortableBackupForCommit(path: string, exportPassword: string): PreparedPortableBackup {
    const source = resolve(path);
    if (extname(source).toLowerCase() !== '.tbbackup' || !existsSync(source)) {
      throw new Error('Wybierz poprawny plik przenośnego backupu .tbbackup');
    }
    if (!exportPassword) throw new Error('Podaj hasło eksportu');
    if (exportPassword.length > 256) throw new Error('Hasło eksportu może mieć maksymalnie 256 znaków');
    this.assertPortableBackupFileSize(source);
    let payload:PortableBackupPayload;
    try { payload = JSON.parse(readFileSync(source, 'utf8')) as PortableBackupPayload; }
    catch { throw new Error('Nie można odczytać kopii. Plik jest uszkodzony albo nie jest kopią .tbbackup tej aplikacji.'); }
    if (!payload || typeof payload !== 'object') throw new Error('Nieprawidłowy format przenośnego backupu');
    if (payload.v !== 1 || payload.app !== PORTABLE_BACKUP_APP || !payload.db?.base64 || !payload.key) {
      throw new Error('Nieprawidłowy format przenośnego backupu');
    }
    const foreignPassphrase = decryptPassphrase(payload.key, exportPassword);
    this.assertCanValidateDatabases();
    const passphrase = this.dbPassphrase!;

    mkdirSync(this.backupDir, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const tempDbPath = join(this.backupDir, `import-przenosny-${stamp}.tmp.db`);
    this.removeSqliteSidecarsFor(tempDbPath);
    if (existsSync(tempDbPath)) unlinkSync(tempDbPath);
    try {
      writeFileSync(tempDbPath, decodePortableDatabase(payload.db.base64));
      this.assertValidDatabaseFile(tempDbPath, foreignPassphrase);
      rekeyDatabase(tempDbPath, foreignPassphrase, passphrase);
      this.assertValidDatabaseFile(tempDbPath, passphrase);
    } catch (error) {
      this.removeSqliteSidecarsFor(tempDbPath);
      if (existsSync(tempDbPath)) unlinkSync(tempDbPath);
      throw error;
    }

    const safetyPath = join(this.backupDir, `przed-importem-przenosnym-${stamp}.db`);

    return { passphrase, sourcePath: source, tempDbPath, safetyPath };
  }

  commitPreparedPortableBackup(prepared: PreparedPortableBackup): RestoreBackupResultDto {
    try {
      if (prepared.passphrase !== this.dbPassphrase) throw new Error('Kopia nie została przygotowana dla tej instalacji.');
      if (existsSync(this.dbPath)) snapshotDatabase(this.dbPath, prepared.safetyPath, this.dbPassphrase!);
      this.replaceDatabase(prepared.tempDbPath, prepared.passphrase);
    } catch (error) {
      if (existsSync(prepared.safetyPath)) atomicCopyFile(prepared.safetyPath, this.dbPath);
      this.removeSqliteSidecars();
      throw error;
    } finally {
      this.removeSqliteSidecarsFor(prepared.tempDbPath);
      if (existsSync(prepared.tempDbPath)) unlinkSync(prepared.tempDbPath);
    }
    return {
      restoredFrom: this.toDto(prepared.sourcePath),
      safetyBackup: this.toDto(prepared.safetyPath),
      restartRequired: true
    };
  }

  private toDto(path: string): BackupDto {
    const stat = statSync(path);
    return { fileName: basename(path), path, createdAt: stat.mtime.toISOString(), sizeBytes: stat.size };
  }

  private assertPortableBackupFileSize(path: string): void {
    if (statSync(path).size > MAX_PORTABLE_BACKUP_FILE_BYTES) {
      throw new Error('Wybrany backup jest zbyt duży. Maksymalny rozmiar to 256 MB.');
    }
  }

  private resolveRestorePath(path: string): string {
    const backupRoot = resolve(this.backupDir);
    const source = resolve(path);
    if (dirname(source).toLowerCase() !== backupRoot.toLowerCase()) {
      throw new Error('Można przywracać tylko backupy utworzone przez aplikację');
    }
    if (extname(source).toLowerCase() !== '.db' || !existsSync(source)) {
      throw new Error('Nie znaleziono wybranego pliku backupu');
    }
    return source;
  }

  private schedulePath(): string {
    return join(this.backupDir, SCHEDULE_FILE);
  }

  private writeSchedule(schedule: BackupScheduleDto): void {
    mkdirSync(this.backupDir, { recursive: true });
    writeRecoverableJson(this.schedulePath(), schedule, isBackupSchedule);
  }

  private isFrequency(value: unknown): value is BackupScheduleFrequencyDto {
    return value === 'DISABLED' || value === 'WEEKLY' || value === 'MONTHLY';
  }

  private isScheduleDue(schedule: BackupScheduleDto): boolean {
    if (!schedule.lastBackupAt) return true;
    const lastBackupAt = new Date(schedule.lastBackupAt);
    if (Number.isNaN(lastBackupAt.getTime())) return true;

    const nextDueAt = new Date(lastBackupAt);
    if (schedule.frequency === 'WEEKLY') {
      nextDueAt.setDate(nextDueAt.getDate() + 7);
    } else if (schedule.frequency === 'MONTHLY') {
      nextDueAt.setMonth(nextDueAt.getMonth() + 1);
    }
    return nextDueAt.getTime() <= Date.now();
  }

  private replaceDatabase(source: string, passphrase?: string): void {
    if (passphrase) this.assertValidDatabaseFile(source, passphrase);
    const tempPath = `${this.dbPath}.restore-tmp`;
    this.removeSqliteSidecarsFor(tempPath);
    if (existsSync(tempPath)) unlinkSync(tempPath);
    ensureDir(tempPath);
    copyFileSync(source, tempPath);
    if (passphrase) this.assertValidDatabaseFile(tempPath, passphrase);
    this.removeSqliteSidecars();
    atomicCopyFile(tempPath, this.dbPath);
    if (passphrase) this.assertValidDatabaseFile(this.dbPath, passphrase);
    if (existsSync(tempPath)) unlinkSync(tempPath);
    this.removeSqliteSidecarsFor(tempPath);
    this.removeSqliteSidecars();
  }

  private removeSqliteSidecars(): void {
    this.removeSqliteSidecarsFor(this.dbPath);
  }

  private removeSqliteSidecarsFor(dbPath: string): void {
    for (const suffix of ['-wal', '-shm']) {
      const path = `${dbPath}${suffix}`;
      if (existsSync(path)) unlinkSync(path);
    }
  }

  private assertCanValidateDatabases(): void {
    if (!this.dbPassphrase) throw new Error('Brak klucza bazy danych do weryfikacji backupu');
  }

  private assertValidDatabaseFile(path: string, passphrase: string): void {
    const db = new Database(path, { fileMustExist: true });
    try {
      db.pragma(`cipher='sqlcipher'`);
      db.pragma(`key='${escapeSql(passphrase)}'`);
      db.exec('SELECT count(*) FROM sqlite_master');
      const rows = db.prepare('PRAGMA integrity_check').all() as Array<Record<string, string>>;
      const values = rows.flatMap((row) => Object.values(row));
      if (values.length === 0 || values.some((value) => value !== 'ok')) {
        throw new Error(values.join(', ') || 'brak wyniku kontroli integralności');
      }
      if (this.migrationsDir) new MigrationRunner(db, this.migrationsDir).pendingNames();
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'nieznany błąd';
      const normalizedReason = reason.toLowerCase();
      if (normalizedReason.includes('file is not a database') || normalizedReason.includes('not a database')) {
        throw new Error('Wybrany plik nie jest prawidłową bazą danych aplikacji albo został zapisany przy użyciu innego klucza.');
      }
      throw new Error('Nie udało się sprawdzić backupu. Plik może być uszkodzony albo pochodzić z niezgodnej wersji aplikacji.');
    } finally {
      db.close();
    }
  }
}

function escapeSql(value: string): string {
  return value.replace(/'/g, "''");
}

function normalizeRetention(value: BackupRetentionDto): BackupRetentionDto {
  const mode = value.mode === 'KEEP_LAST' || value.mode === 'MAX_AGE' ? value.mode : 'OFF';
  const keepLast = Math.min(100, Math.max(1, Math.round(Number(value.keepLast) || DEFAULT_BACKUP_RETENTION.keepLast)));
  const maxAgeDays = Math.min(3650, Math.max(7, Math.round(Number(value.maxAgeDays) || DEFAULT_BACKUP_RETENTION.maxAgeDays)));
  return { mode, keepLast, maxAgeDays };
}

function isBackupSchedule(value: unknown): value is BackupScheduleDto {
  if (!value || typeof value !== 'object') return false;
  const schedule = value as BackupScheduleDto;
  const r = schedule.retention;
  return ['DISABLED', 'WEEKLY', 'MONTHLY'].includes(schedule.frequency)
    && (schedule.lastBackupAt === null || typeof schedule.lastBackupAt === 'string')
    && (schedule.lastBackupFileName === null || typeof schedule.lastBackupFileName === 'string')
    && (r === undefined || (typeof r === 'object' && r !== null && ['OFF', 'KEEP_LAST', 'MAX_AGE'].includes(r.mode) && typeof r.keepLast === 'number' && typeof r.maxAgeDays === 'number'));
}

function seedDemoDatabase(raw: { exec(sql: string): void; prepare(sql: string): { run(...args: unknown[]): unknown } }): void {
  const now = new Date();
  const iso = (date: Date): string => date.toISOString();
  const monthDate = (monthsAgo: number, day: number): Date => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - monthsAgo, day, 12));
  const id = (value: string): string => `demo-${value}`;

  raw.exec('PRAGMA foreign_keys = ON');

  const account = raw.prepare('INSERT INTO "Account" ("id","name","institution","type","currency","brokerAccountKind","isActive","createdAt","updatedAt") VALUES (?,?,?,?,?,?,?,?,?)');
  account.run(id('konto-osobiste'), 'Konto osobiste demo', 'DEMO_BANK', 'CHECKING', 'PLN', null, 1, iso(now), iso(now));
  account.run(id('konto-oszczednosciowe'), 'Oszczędności demo', 'DEMO_BANK', 'SAVINGS', 'PLN', null, 1, iso(now), iso(now));
  account.run(id('karta'), 'Karta kredytowa demo', 'DEMO_BANK', 'CREDIT_CARD', 'PLN', null, 1, iso(now), iso(now));
  account.run(id('broker'), 'Broker demo', 'DEMO_BROKER', 'INVESTMENT', 'PLN', 'STANDARD_PLN', 1, iso(now), iso(now));
  account.run(id('obligacje'), 'Obligacje demo', 'SKARB_PANSTWA', 'BOND', 'PLN', null, 1, iso(now), iso(now));

  const category = raw.prepare('INSERT INTO "Category" ("id","name","kind","parentId","color","icon","isActive","createdAt","updatedAt") VALUES (?,?,?,?,?,?,?,?,?)');
  const categories = [
    ['wynagrodzenie', 'Wynagrodzenie', 'INCOME', '#8fb339', 'work', 1],
    ['zakupy', 'Zakupy spożywcze', 'EXPENSE', '#b36a5e', 'cart', 1],
    ['mieszkanie', 'Mieszkanie', 'EXPENSE', '#d6b85a', 'home', 1],
    ['transport', 'Transport', 'EXPENSE', '#5c8db8', 'car', 1],
    ['jedzenie', 'Restauracje', 'EXPENSE', '#a88fbf', 'restaurant', 1],
    ['zdrowie', 'Zdrowie', 'EXPENSE', '#7fb69b', 'health', 1],
    ['wakacje', 'Wakacje', 'EXPENSE', '#d08c60', 'beach', 1],
    ['subskrypcje', 'Subskrypcje', 'EXPENSE', '#6f7fb8', 'subscriptions', 1],
    ['transfer', 'Transfer wewnętrzny', 'TRANSFER', '#888888', 'swap', 1]
  ];
  for (const [key, name, kind, color, icon, active] of categories) category.run(id(`cat-${key}`), name, kind, null, color, icon, active, iso(now), iso(now));

  raw.prepare('INSERT INTO "ImportBatch" ("id","profileId","fileName","fileHash","rowCount","importedCount","skippedCount","status","importedAt") VALUES (?,?,?,?,?,?,?,?,?)')
    .run(id('import-bank'), null, 'historia-konta-demo.xlsx', 'demo-bank-import', 130, 128, 2, 'COMPLETED', iso(monthDate(0, Math.max(1, now.getUTCDate() - 2))));

  const tx = raw.prepare('INSERT INTO "Transaction" ("id","accountId","operationDate","bookingDate","description","rawDescription","counterpartyName","transactionTitle","operationType","amountMinor","currency","amountBaseMinor","type","categoryId","counterAccountId","isInternalTransfer","transferGroupId","note","importBatchId","dedupHash","createdAt","updatedAt") VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)');
  let txIndex = 0;
  const addTx = (monthsAgo: number, day: number, description: string, counterparty: string, amount: number, type: string, categoryId: string | null, accountId = id('konto-osobiste'), operationType = 'DEMO'): void => {
    txIndex++;
    const date = monthDate(monthsAgo, day);
    tx.run(id(`tx-${txIndex}`), accountId, iso(date), iso(date), description, description, counterparty, description, operationType, amount, 'PLN', amount, type, categoryId, null, type === 'TRANSFER' ? 1 : 0, null, null, id('import-bank'), `demo-${txIndex}`, iso(now), iso(now));
  };
  for (let m = 0; m < 14; m++) {
    addTx(m, 1, 'Wynagrodzenie miesięczne', 'Demo Sp. z o.o.', 1250000 + (m % 3) * 25000, 'INCOME', id('cat-wynagrodzenie'));
    addTx(m, 2, 'Czynsz i media', 'Administracja Demo', -285000 - (m % 2) * 12000, 'EXPENSE', id('cat-mieszkanie'));
    addTx(m, 5, 'Zakupy spożywcze', 'Market Demo', -68000 - m * 1200, 'EXPENSE', id('cat-zakupy'));
    addTx(m, 10, 'Paliwo i komunikacja', 'Transport Demo', -43000 - (m % 4) * 2500, 'EXPENSE', id('cat-transport'));
    addTx(m, 14, 'Restauracja', 'Bistro Demo', -22000 - (m % 5) * 3000, 'EXPENSE', id('cat-jedzenie'), id('karta'));
    addTx(m, 18, 'Apteka i lekarz', 'Zdrowie Demo', -18000 - (m % 3) * 4500, 'EXPENSE', id('cat-zdrowie'));
    if (m % 4 === 1) addTx(m, 21, 'Weekendowy wyjazd', 'Travel Demo', -145000, 'EXPENSE', id('cat-wakacje'), id('karta'));
    addTx(m, 25, 'Przelew na oszczędności', 'Konto oszczędnościowe', -90000, 'TRANSFER', id('cat-transfer'));
  }
  addTx(3, 12, 'Abonament Netflix', 'Netflix International B.V.', -4999, 'EXPENSE', id('cat-subskrypcje'), id('karta'), 'Płatność kartą');
  addTx(2, 12, 'Abonament Netflix', 'Netflix International B.V.', -4999, 'EXPENSE', null, id('karta'), 'Płatność kartą');
  addTx(1, 12, 'NETFLIX.COM', 'NETFLIX INTERNATIONAL BV', -4999, 'EXPENSE', null, id('karta'), 'Płatność kartą');
  addTx(0, 16, 'Bilet do kina', 'Kino Demo', -4200, 'EXPENSE', null, id('karta'), 'Płatność kartą');

  const budget = raw.prepare('INSERT INTO "MonthlyBudget" ("id","year","month","categoryId","categoryName","plannedMinor","rolloverMinor","currency","createdAt","updatedAt") VALUES (?,?,?,?,?,?,?,?,?,?)');
  for (const [key, name, planned] of [['zakupy', 'Zakupy spożywcze', 85000], ['mieszkanie', 'Mieszkanie', 310000], ['transport', 'Transport', 65000], ['jedzenie', 'Restauracje', 50000], ['zdrowie', 'Zdrowie', 45000], ['wakacje', 'Wakacje', 120000]] as const) {
    for (let month = 1; month <= 12; month++) {
      budget.run(id(`budget-${key}-${month}`), now.getUTCFullYear(), month, id(`cat-${key}`), name, planned, month === 1 ? 5000 : 0, 'PLN', iso(now), iso(now));
    }
  }

  const goal = raw.prepare('INSERT INTO "FinancialGoal" ("id","name","type","targetAmountMinor","currentAmountMinor","currency","targetDate","note","isArchived","createdAt","updatedAt") VALUES (?,?,?,?,?,?,?,?,?,?,?)');
  goal.run(id('goal-poduszka'), 'Poduszka finansowa', 'EMERGENCY_FUND', 6000000, 2850000, 'PLN', iso(monthDate(-10, 1)), 'Cel demonstracyjny', 0, iso(now), iso(now));
  goal.run(id('goal-wakacje'), 'Wakacje 2027', 'SAVING', 1800000, 640000, 'PLN', iso(monthDate(-8, 15)), null, 0, iso(now), iso(now));

  const customAsset = raw.prepare('INSERT INTO "CustomAsset" ("id","name","type","currentValueMinor","purchaseValueMinor","currency","valuationDate","note","isActive","createdAt","updatedAt") VALUES (?,?,?,?,?,?,?,?,?,?,?)');
  customAsset.run(id('asset-mieszkanie'), 'Mieszkanie demo', 'REAL_ESTATE', 82000000, 65000000, 'PLN', iso(now), 'Wartość szacunkowa', 1, iso(now), iso(now));
  customAsset.run(id('asset-zloto'), 'Złoto inwestycyjne', 'PRECIOUS_METAL', 4200000, 3600000, 'PLN', iso(now), null, 1, iso(now), iso(now));

  const liability = raw.prepare('INSERT INTO "Liability" ("id","name","type","currentBalanceMinor","currency","interestRateBps","monthlyPaymentMinor","dueDate","note","isActive","createdAt","updatedAt") VALUES (?,?,?,?,?,?,?,?,?,?,?,?)');
  liability.run(id('liability-hipoteka'), 'Hipoteka demo', 'MORTGAGE', 31200000, 'PLN', 720, 285000, iso(monthDate(-240, 1)), null, 1, iso(now), iso(now));

  // Kredyt z harmonogramem powiązany z hipoteką demo (moduł Kredyty aktualizuje saldo i ratę zobowiązania).
  const loanId = '00000000-0000-4000-8000-00000000d001';
  raw.prepare('INSERT INTO "Loan" ("id","name","lender","kind","principalMinor","currency","startDate","firstPaymentDate","termMonths","annualRateBps","installmentType","paymentAccountId","liabilityId","note","isActive","createdAt","updatedAt") VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
    .run(loanId, 'Hipoteka demo', 'Bank demo', 'MORTGAGE', 36000000, 'PLN', iso(monthDate(61, 20)), iso(monthDate(60, 10)), 300, 720, 'ANNUITY', null, id('liability-hipoteka'), 'Kredyt demonstracyjny', 1, iso(now), iso(now));
  const loanEvent = raw.prepare('INSERT INTO "LoanEvent" ("id","loanId","type","date","amountMinor","annualRateBps","mode","repeatMonthly","untilDate","feeBps","note","createdAt") VALUES (?,?,?,?,?,?,?,?,?,?,?,?)');
  loanEvent.run('00000000-0000-4000-8000-00000000e001', loanId, 'RATE_CHANGE', iso(monthDate(24, 1)), null, 650, null, 0, null, null, 'Nowa stawka po aneksie', iso(now));
  loanEvent.run('00000000-0000-4000-8000-00000000e002', loanId, 'OVERPAYMENT', iso(monthDate(12, 5)), 2000000, null, 'REDUCE_TERM', 0, null, null, 'Premia roczna', iso(now));
  loanEvent.run('00000000-0000-4000-8000-00000000e003', loanId, 'OVERPAYMENT', iso(monthDate(6, 1)), 50000, null, 'REDUCE_TERM', 1, null, null, 'Stała nadpłata', iso(now));

  const instrument = raw.prepare('INSERT INTO "Instrument" ("id","ticker","isin","name","type","currency","exchange","providerSymbol","createdAt","updatedAt") VALUES (?,?,?,?,?,?,?,?,?,?)');
  const instruments = [
    ['kgh', 'KGH.WA', 'PLKGHM000017', 'KGHM Polska Miedź', 'STOCK', 'PLN', 'GPW', 'kgh.pl', 11850, 14320],
    ['pko', 'PKO.WA', 'PLPKO0000016', 'PKO BP', 'STOCK', 'PLN', 'GPW', 'pko.pl', 4850, 6120],
    ['aapl', 'AAPL', 'US0378331005', 'Apple', 'STOCK', 'USD', 'USA', 'AAPL', 17450, 21230],
    ['vwce', 'VWCE.DE', 'IE00BK5BQT80', 'Vanguard FTSE All-World', 'ETF', 'EUR', 'XETRA', 'VWCE.DE', 9800, 12480],
    ['fundusz', 'DEMO.TFI', null, 'Fundusz demo', 'FUND', 'PLN', null, null, 1254, 2054]
  ] as const;
  for (const [key, ticker, isin, name, type, currency, exchange, provider, buy, current] of instruments) {
    instrument.run(id(`ins-${key}`), ticker, isin, name, type, currency, exchange, provider, iso(now), iso(now));
    raw.prepare('INSERT INTO "PriceQuote" ("id","instrumentId","date","closeMinor","source") VALUES (?,?,?,?,?)').run(id(`quote-${key}`), id(`ins-${key}`), iso(monthDate(0, Math.min(now.getUTCDate(), 20))), current, 'DEMO');
  }

  const trade = raw.prepare('INSERT INTO "Trade" ("id","instrumentId","accountId","side","quantity","priceMinor","commissionMinor","taxMinor","currency","executedAt","externalId","createdAt") VALUES (?,?,?,?,?,?,?,?,?,?,?,?)');
  const position = raw.prepare('INSERT INTO "Position" ("id","instrumentId","accountId","quantity","avgPriceMinor","status","openedAt","closedAt","realizedPnlMinor") VALUES (?,?,?,?,?,?,?,?,?)');
  const holdings = [['kgh', '18', 11850], ['pko', '45', 4850], ['aapl', '8', 17450], ['vwce', '12', 9800], ['fundusz', '140', 1254]] as const;
  for (const [key, qty, avg] of holdings) {
    trade.run(id(`trade-${key}`), id(`ins-${key}`), id('broker'), 'BUY', qty, avg, 500, 0, key === 'aapl' ? 'USD' : key === 'vwce' ? 'EUR' : 'PLN', iso(monthDate(8, 12)), `DEMO-BUY-${key}`, iso(now));
    position.run(id(`pos-${key}`), id(`ins-${key}`), id('broker'), qty, avg, 'OPEN', iso(monthDate(8, 12)), null, null);
  }

  const cash = raw.prepare('INSERT INTO "XtbCashOperation" ("id","accountId","instrumentId","type","rawType","ticker","instrumentName","time","amountMinor","currency","externalId","comment","product","sourceFile","sourceRowHash","matchedClosedPositionId","createdAt") VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)');
  cash.run(id('cash-deposit'), id('broker'), null, 'DEPOSIT', 'Wpłata', null, null, iso(monthDate(8, 1)), 6500000, 'PLN', 'DEMO-CASH-DEPOSIT', 'Gotówka startowa', 'DEMO', 'demo', 'demo-cash-deposit', null, iso(now));
  cash.run(id('cash-dividend'), id('broker'), id('ins-kgh'), 'DIVIDEND', 'Dywidenda', 'KGH.WA', 'KGHM Polska Miedź', iso(monthDate(2, 7)), 18400, 'PLN', 'DEMO-DIV-KGH', 'Dywidenda demo', 'DEMO', 'demo', 'demo-div-kgh', null, iso(now));

  const dividend = raw.prepare('INSERT INTO "DividendEvent" ("id","instrumentId","amountMinor","taxMinor","currency","paidAt","externalId") VALUES (?,?,?,?,?,?,?)');
  dividend.run(id('div-kgh-1'), id('ins-kgh'), 18400, 3496, 'PLN', iso(monthDate(2, 7)), 'DEMO-DIV-KGH-1');
  dividend.run(id('div-pko-1'), id('ins-pko'), 24600, 4674, 'PLN', iso(monthDate(5, 14)), 'DEMO-DIV-PKO-1');
  dividend.run(id('div-aapl-1'), id('ins-aapl'), 420, 63, 'USD', iso(monthDate(1, 15)), 'DEMO-DIV-AAPL-1');
  dividend.run(id('div-aapl-2'), id('ins-aapl'), 400, 60, 'USD', iso(monthDate(4, 15)), 'DEMO-DIV-AAPL-2');

  const closed = raw.prepare('INSERT INTO "XtbClosedPosition" ("id","accountId","instrumentId","positionId","ticker","instrumentName","category","rawType","side","volume","openPriceMinor","openTime","closePriceMinor","closeTime","purchaseValueMinor","saleValueMinor","profitLossMinor","grossProfitMinor","commissionMinor","stopLossMinor","takeProfitMinor","marginMinor","swapMinor","rolloverMinor","openConversionRate","closeConversionRate","closeOrigin","currency","comment","product","sourceFile","sourceRowHash","createdAt") VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)');
  closed.run(id('closed-aapl'), id('broker'), id('ins-aapl'), 'DEMO-AAPL-1', 'AAPL', 'Apple', 'STOCK', 'Zamknięta pozycja', 'SELL', '3', 16800, iso(monthDate(11, 10)), 20500, iso(monthDate(4, 18)), 50400, 61500, 10600, 11100, 500, null, null, null, 0, 0, '4.10', '4.05', 'BROKER', 'USD', 'Realizacja zysku demo', 'DEMO', 'demo-closed.csv', 'demo-closed-aapl', iso(now));
  closed.run(id('closed-kgh'), id('broker'), id('ins-kgh'), 'DEMO-KGH-1', 'KGH.WA', 'KGHM Polska Miedź', 'STOCK', 'Zamknięta pozycja', 'SELL', '10', 12100, iso(monthDate(9, 8)), 11400, iso(monthDate(3, 20)), 121000, 114000, -7500, -7000, 500, null, null, null, 0, 0, '1', '1', 'BROKER', 'PLN', 'Kontrolowana strata demo', 'DEMO', 'demo-closed.csv', 'demo-closed-kgh', iso(now));

  const bond = raw.prepare('INSERT INTO "Bond" ("id","accountId","type","seriesCode","purchaseDate","maturityDate","nominalValueMinor","quantity","firstPeriodRateBps","marginBps","indexation","interestHandling","payoutFrequency","earlyRedemptionFeeMinor","isRedeemed","redeemedAt","createdAt","updatedAt") VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)');
  bond.run(id('bond-coi'), id('obligacje'), 'COI', 'COI0728', iso(monthDate(11, 1)), iso(monthDate(-37, 1)), 10000, 120, 685, 125, 'CPI', 'PAYOUT', 'ANNUAL', 200, 0, null, iso(now), iso(now));
  bond.run(id('bond-tos'), id('obligacje'), 'TOS', 'TOS0627', iso(monthDate(7, 1)), iso(monthDate(-29, 1)), 10000, 80, 620, 0, 'NONE', 'CAPITALIZED', 'AT_MATURITY', 200, 0, null, iso(now), iso(now));

  const setting = raw.prepare('INSERT INTO "AppSetting" ("key","value","updatedAt") VALUES (?,?,?)');
  setting.run('notes_v1', JSON.stringify([
    { id: id('note-1'), title: 'Plan testowy', body: 'Ta baza pokazuje dashboard, raporty, portfel, budżety, cele, notatki i płatności cykliczne.', createdAt: iso(now), updatedAt: iso(now) },
    { id: id('note-2'), title: 'Portfel', body: 'Dane są demonstracyjne i nie stanowią rekomendacji inwestycyjnej.', createdAt: iso(now), updatedAt: iso(now) }
  ]), iso(now));
  setting.run('recurring_payments_v1', JSON.stringify([
    { id: id('rec-rent'), accountId: id('konto-osobiste'), name: 'Czynsz', amountMinor: '-285000', currency: 'PLN', categoryId: id('cat-mieszkanie'), frequency: 'MONTHLY', monthOfYear: null, dayOfMonth: 2, reminderDaysBefore: 5, url: null, note: 'Sprawdź rozliczenie mediów.', isActive: true, createdAt: iso(now), updatedAt: iso(now) },
    { id: id('rec-saving'), accountId: id('konto-osobiste'), name: 'Oszczędzanie', amountMinor: '-90000', currency: 'PLN', categoryId: id('cat-transfer'), frequency: 'MONTHLY', monthOfYear: null, dayOfMonth: 25, reminderDaysBefore: 2, url: null, note: 'Stały przelew na poduszkę finansową.', isActive: true, createdAt: iso(now), updatedAt: iso(now) },
    { id: id('rec-insurance'), accountId: id('konto-osobiste'), name: 'Ubezpieczenie mieszkania', amountMinor: '-68000', currency: 'PLN', categoryId: id('cat-mieszkanie'), frequency: 'YEARLY', monthOfYear: Math.max(1, now.getUTCMonth() + 2), dayOfMonth: 15, reminderDaysBefore: 14, url: 'https://example.com', note: 'Porównaj oferty przed odnowieniem.', isActive: true, createdAt: iso(now), updatedAt: iso(now) }
  ]), iso(now));
  setting.run('bank_deposits_v1', JSON.stringify([
    { id: id('deposit-6m'), accountId: id('konto-oszczednosciowe'), name: 'Lokata 6M demo', principalMinor: '3000000', currency: 'PLN', startDate: iso(monthDate(2, 5)), months: 6, annualRateBps: 525, capitalization: 'END', includeBelkaTax: true, createdAt: iso(now) },
    { id: id('deposit-12m'), accountId: id('konto-oszczednosciowe'), name: 'Lokata roczna demo', principalMinor: '1800000', currency: 'PLN', startDate: iso(monthDate(5, 10)), months: 12, annualRateBps: 480, capitalization: 'MONTHLY', includeBelkaTax: true, createdAt: iso(now) }
  ]), iso(now));
  setting.run('account_settings_v1', JSON.stringify({
    [id('konto-osobiste')]: { defaultImportInstitution: 'ING', creditLimitMinor: null, visibility: 'ACCOUNTS' },
    [id('konto-oszczednosciowe')]: { defaultImportInstitution: 'PKO_BP', creditLimitMinor: null, visibility: 'SAVINGS' },
    [id('karta')]: { defaultImportInstitution: 'MBANK', creditLimitMinor: '1500000', visibility: 'ACCOUNTS' },
    [id('broker')]: { defaultImportInstitution: 'CUSTOM', creditLimitMinor: null, visibility: 'BOTH' },
    [id('obligacje')]: { defaultImportInstitution: null, creditLimitMinor: null, visibility: 'SAVINGS' }
  }), iso(now));
  setting.run('employee_savings_v1', JSON.stringify([
    {
      id: id('employee-plan'),
      accountId: id('konto-oszczednosciowe'),
      name: 'Program oszczędnościowy pracodawcy',
      currency: 'PLN',
      annualRateBps: 450,
      createdAt: iso(monthDate(13, 5)),
      contributions: [
        { id: id('employee-plan-user-1'), amountMinor: '70000', currency: 'PLN', contributionDate: iso(monthDate(12, 5)), source: 'USER', createdAt: iso(monthDate(12, 5)) },
        { id: id('employee-plan-employer-1'), amountMinor: '50000', currency: 'PLN', contributionDate: iso(monthDate(12, 6)), source: 'EMPLOYER', createdAt: iso(monthDate(12, 6)) },
        { id: id('employee-plan-employer-2'), amountMinor: '65000', currency: 'PLN', contributionDate: iso(monthDate(9, 6)), source: 'EMPLOYER', createdAt: iso(monthDate(9, 6)) },
        { id: id('employee-plan-user-2'), amountMinor: '100000', currency: 'PLN', contributionDate: iso(monthDate(6, 5)), source: 'USER', createdAt: iso(monthDate(6, 5)) },
        { id: id('employee-plan-employer-3'), amountMinor: '75000', currency: 'PLN', contributionDate: iso(monthDate(3, 6)), source: 'EMPLOYER', createdAt: iso(monthDate(3, 6)) },
        { id: id('employee-plan-user-3'), amountMinor: '80000', currency: 'PLN', contributionDate: iso(monthDate(0, 3)), source: 'USER', createdAt: iso(monthDate(0, 3)) }
      ]
    },
    {
      id: id('employee-bonds'),
      accountId: id('obligacje'),
      name: 'Obligacje służbowe',
      currency: 'PLN',
      annualRateBps: 580,
      createdAt: iso(monthDate(10, 12)),
      contributions: [
        { id: id('employee-bonds-employer-1'), amountMinor: '250000', currency: 'PLN', contributionDate: iso(monthDate(9, 12)), source: 'EMPLOYER', createdAt: iso(monthDate(9, 12)) },
        { id: id('employee-bonds-employer-2'), amountMinor: '150000', currency: 'PLN', contributionDate: iso(monthDate(4, 12)), source: 'EMPLOYER', createdAt: iso(monthDate(4, 12)) },
        { id: id('employee-bonds-user-1'), amountMinor: '80000', currency: 'PLN', contributionDate: iso(monthDate(1, 12)), source: 'USER', createdAt: iso(monthDate(1, 12)) }
      ]
    }
  ]), iso(now));
  setting.run('portfolio_allocation_targets_v1', JSON.stringify([
    { classKey: 'CASH_BANKS', name: 'Gotówka i banki', targetPct: 20, updatedAt: iso(now) },
    { classKey: 'INVESTMENT_PORTFOLIO', name: 'Portfel inwestycyjny', targetPct: 35, updatedAt: iso(now) },
    { classKey: 'GOVERNMENT_BONDS', name: 'Obligacje skarbowe', targetPct: 25, updatedAt: iso(now) },
    { classKey: 'BANK_DEPOSITS', name: 'Lokaty bankowe', targetPct: 20, updatedAt: iso(now) }
  ]), iso(now));
  setting.run('dashboard_settings_v1', JSON.stringify({ mode: 'LAST_MONTHS', months: 12, dateFrom: null, dateTo: null, positionRiskProfile: 'BALANCED', refreshOnStartup: false, attentionCenter: { recurringPayments: true, investmentAnalysis: true, deposits: true, bonds: true, liabilities: true, dataQuality: true, budgetsAndGoals: true } }), iso(now));
  setting.run(`portfolio.lastImport.${id('broker')}`, JSON.stringify({ fileName: 'broker-demo.xlsx', importedAt: iso(monthDate(0, Math.max(1, now.getUTCDate() - 1))), importedCount: 18, skippedCount: 0 }), iso(now));

  const categorizationRule = raw.prepare('INSERT INTO "CategorizationRule" ("id","priority","field","matchType","pattern","categoryId","isLearned","isEnabled","hitCount","createdAt","updatedAt") VALUES (?,?,?,?,?,?,?,?,?,?,?)');
  categorizationRule.run(id('rule-market'), 10, 'COUNTERPARTY', 'CONTAINS', 'MARKET DEMO', id('cat-zakupy'), 0, 1, 14, iso(now), iso(now));
  categorizationRule.run(id('rule-bistro'), 10, 'COUNTERPARTY', 'CONTAINS', 'BISTRO DEMO', id('cat-jedzenie'), 1, 1, 8, iso(now), iso(now));
  categorizationRule.run(id('rule-netflix'), 10, 'COUNTERPARTY', 'CONTAINS', 'NETFLIX INTERNATIONAL', id('cat-subskrypcje'), 1, 0, 1, iso(now), iso(now));
}

function encryptPassphrase(passphrase: string, password: string): PortableBackupPayload['key'] {
  const salt = randomBytes(16);
  const key = scryptSync(password, salt, 32);
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(passphrase, 'utf8'), cipher.final()]);
  return {
    kdf: 'scrypt',
    salt: salt.toString('base64'),
    iv: iv.toString('base64'),
    authTag: cipher.getAuthTag().toString('base64'),
    ciphertext: ciphertext.toString('base64')
  };
}

function decodePortableDatabase(base64: string): Buffer {
  if (typeof base64 !== 'string' || base64.length === 0) {
    throw new Error('Przenośny backup nie zawiera bazy danych.');
  }
  const maxBase64Length = Math.ceil(MAX_PORTABLE_DATABASE_BYTES / 3) * 4 + 4;
  if (base64.length > maxBase64Length) {
    throw new Error('Baza danych w backupie jest zbyt duża. Maksymalny rozmiar to 180 MB.');
  }
  const database = Buffer.from(base64, 'base64');
  if (database.length === 0) throw new Error('Przenośny backup nie zawiera prawidłowej bazy danych.');
  if (database.length > MAX_PORTABLE_DATABASE_BYTES) {
    throw new Error('Baza danych w backupie jest zbyt duża. Maksymalny rozmiar to 180 MB.');
  }
  return database;
}

function decryptPassphrase(payload: PortableBackupPayload['key'], password: string): string {
  if (payload.kdf !== 'scrypt') throw new Error('Ten format zabezpieczenia backupu nie jest obsługiwany.');
  const salt = decodePortableKeyField(payload.salt, 16);
  const iv = decodePortableKeyField(payload.iv, 12);
  const authTag = decodePortableKeyField(payload.authTag, 16);
  const ciphertext = decodePortableKeyField(payload.ciphertext, undefined, 4096);
  try {
    const key = scryptSync(password, salt, 32);
    const decipher = createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(authTag);
    return Buffer.concat([
      decipher.update(ciphertext),
      decipher.final()
    ]).toString('utf8');
  } catch {
    throw new Error('Nie udało się otworzyć backupu. Sprawdź hasło eksportu.');
  }
}

function decodePortableKeyField(value: unknown, exactBytes?: number, maxBytes = exactBytes ?? 4096): Buffer {
  if (typeof value !== 'string' || value.length === 0 || value.length > Math.ceil(maxBytes / 3) * 4 + 4) {
    throw new Error('Backup ma nieprawidłowy format zabezpieczenia.');
  }
  const decoded = Buffer.from(value, 'base64');
  if (decoded.length === 0 || decoded.length > maxBytes || (exactBytes !== undefined && decoded.length !== exactBytes)) {
    throw new Error('Backup ma nieprawidłowy format zabezpieczenia.');
  }
  return decoded;
}

function ensureDir(filePath: string): void {
  const dir = dirname(filePath);
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
}
