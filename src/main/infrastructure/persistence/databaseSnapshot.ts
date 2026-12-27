import Database from 'better-sqlite3-multiple-ciphers';
import { closeSync, existsSync, fsyncSync, openSync, unlinkSync } from 'node:fs';
import { atomicCopyFile } from './atomicFile';

/** VACUUM INTO reads a consistent SQLite snapshot, including committed WAL pages.
 * SQLite3MC preserves the source cipher/key. Never use raw .db copies on a live WAL database.
 */
export function snapshotDatabase(source: string, target: string, passphrase: string): void {
  if (existsSync(target)) throw new Error('Plik kopii już istnieje. Wybierz inną nazwę.');
  const db = new Database(source, { fileMustExist: true });
  try {
    db.pragma("cipher='sqlcipher'");
    db.pragma(`key='${passphrase.replace(/'/g, "''")}'`);
    db.pragma('busy_timeout=5000');
    db.exec(`VACUUM INTO '${target.replace(/'/g, "''")}'`);
    const fd = openSync(target, 'r+');
    try { fsyncSync(fd); } finally { closeSync(fd); }
  } catch (error) {
    // VACUUM can leave a partial destination on an I/O error.
    if (existsSync(target)) unlinkSync(target);
    throw error;
  } finally { db.close(); }
}

export function rekeyDatabase(path: string, oldKey: string, newKey: string): void {
  if (oldKey === newKey) return;
  const db = new Database(path, { fileMustExist: true });
  try {
    db.pragma("cipher='sqlcipher'");
    db.pragma(`key='${oldKey.replace(/'/g, "''")}'`);
    db.pragma('journal_mode=DELETE');
    db.pragma(`rekey='${newKey.replace(/'/g, "''")}'`);
    db.exec('SELECT count(*) FROM sqlite_master');
  } finally { db.close(); }
}

export { atomicCopyFile };
