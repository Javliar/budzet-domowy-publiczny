import { closeSync, copyFileSync, existsSync, fsyncSync, mkdirSync, openSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { randomUUID } from 'node:crypto';

/** A failed write never truncates the last complete file. Temp files stay on the same volume. */
export function atomicWriteFile(path: string, contents: string | Buffer): void {
  mkdirSync(dirname(path), { recursive: true });
  const temp = `${path}.${randomUUID()}.tmp`;
  try {
    const fd = openSync(temp, 'wx', 0o600);
    try { writeFileSync(fd, contents); fsyncSync(fd); } finally { closeSync(fd); }
    renameSync(temp, path);
  } finally { if (existsSync(temp)) unlinkSync(temp); }
}

export function atomicCopyFile(source: string, target: string): void {
  mkdirSync(dirname(target), { recursive: true });
  const temp = `${target}.${randomUUID()}.tmp`;
  try {
    copyFileSync(source, temp);
    const fd = openSync(temp, 'r+');
    try { fsyncSync(fd); } finally { closeSync(fd); }
    renameSync(temp, target);
  } finally { if (existsSync(temp)) unlinkSync(temp); }
}

export function readRecoverableJson<T>(path: string, validate: (value: unknown) => value is T): T | null {
  for (const candidate of [path, `${path}.bak`]) {
    if (!existsSync(candidate)) continue;
    try {
      const bytes = readFileSync(candidate);
      const parsed: unknown = JSON.parse(bytes.toString('utf8'));
      if (!validate(parsed)) continue;
      if (candidate !== path) atomicWriteFile(path, bytes);
      return parsed;
    } catch { /* Try the last verified version; never recreate an existing broken manifest. */ }
  }
  if (existsSync(path) || existsSync(`${path}.bak`)) {
    throw new Error('Nie można odczytać ustawień. Zachowano pliki danych. Przywróć ich poprawną kopię zamiast tworzyć nowy profil.');
  }
  return null;
}

export function writeRecoverableJson<T>(path: string, value: T, validate: (value: unknown) => value is T): void {
  if (!validate(value)) throw new Error('Nieprawidłowe ustawienia — nie zapisano zmian.');
  readRecoverableJson(path, validate);
  // Store the new complete version as the recovery copy too. A crash between the two
  // replacements leaves either a valid previous state or a valid current state.
  atomicWriteFile(path, JSON.stringify(value, null, 2));
  atomicWriteFile(`${path}.bak`, JSON.stringify(value, null, 2));
}
