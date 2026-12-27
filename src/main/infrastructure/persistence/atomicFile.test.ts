import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { atomicWriteFile, readRecoverableJson, writeRecoverableJson } from './atomicFile';

const directories: string[] = [];
const valid = (v: unknown): v is { version: number } => !!v && typeof v === 'object' && typeof (v as any).version === 'number';
const fixture = () => { const dir = mkdtempSync(join(tmpdir(), 'atomic-')); directories.push(dir); return join(dir, 'settings.json'); };
afterEach(() => { for (const dir of directories.splice(0)) rmSync(dir, { recursive: true, force: true }); });
describe('atomowy zapis ustawień', () => {
  it('podmienia cały plik i nie pozostawia plików roboczych', () => {
    const file = fixture(); atomicWriteFile(file, 'pierwsza'); atomicWriteFile(file, 'druga');
    expect(readFileSync(file, 'utf8')).toBe('druga');
    expect(readdirSync(join(file, '..'))).toEqual(['settings.json']);
  });
  it('odzyskuje ostatnią kompletną wersję po uszkodzeniu głównego pliku', () => {
    const file = fixture(); writeRecoverableJson(file, { version: 1 }, valid); writeRecoverableJson(file, { version: 2 }, valid);
    writeFileSync(file, '{'); expect(readRecoverableJson(file, valid)).toEqual({ version: 2 });
    expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual({ version: 2 });
  });
  it('nie nadpisuje uszkodzonych ustawień pustą konfiguracją', () => {
    const file = fixture(); writeFileSync(file, '{');
    expect(() => writeRecoverableJson(file, { version: 3 }, valid)).toThrow('Zachowano pliki danych');
    expect(readFileSync(file, 'utf8')).toBe('{');
  });
});
