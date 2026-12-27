import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { ProfileManager } from './ProfileManager';

const directories: string[] = [];

afterEach(() => {
  for (const directory of directories.splice(0)) rmSync(directory, { recursive: true, force: true });
});

describe('ProfileManager — pierwsze uruchomienie', () => {
  it('odzyskuje listę profili zamiast tworzyć nowy profil po uszkodzeniu pliku', () => {
    const directory = mkdtempSync(join(tmpdir(), 'budzet-profile-')); directories.push(directory);
    const manager = new ProfileManager(directory); manager.createProfile('Ania'); manager.createProfile('Drugi');
    const before = manager.listProfiles();
    writeFileSync(join(directory, 'profiles', 'profiles.json'), '{');
    expect(manager.listProfiles()).toEqual(before);
  });
  it('nie zastępuje uszkodzonej listy bez kopii nową listą', () => {
    const directory = mkdtempSync(join(tmpdir(), 'budzet-profile-')); directories.push(directory);
    mkdirSync(join(directory, 'profiles'));
    const file = join(directory, 'profiles', 'profiles.json'); writeFileSync(file, 'null');
    expect(() => new ProfileManager(directory).listProfiles()).toThrow('Zachowano pliki danych');
    expect(readFileSync(file, 'utf8')).toBe('null');
  });
  it('nie pokazuje profilu domyślnego i promuje profil utworzony przez użytkownika', () => {
    const directory = mkdtempSync(join(tmpdir(), 'budzet-profile-'));
    directories.push(directory);
    const manager = new ProfileManager(directory);

    expect(manager.listProfiles()).toEqual({ activeProfileId: '', profiles: [] });

    const created = manager.createProfile('Ania');
    expect(created.name).toBe('Ania');
    expect(manager.listProfiles().profiles).toHaveLength(1);
    expect(manager.listProfiles().activeProfileId).toBe(created.id);

    const manifest = JSON.parse(readFileSync(join(directory, 'profiles', 'profiles.json'), 'utf8')) as { profiles: Array<{ id: string }> };
    expect(manifest.profiles.some((profile) => profile.id === '__setup__')).toBe(false);
  });

  it('nie pozwala założyć drugiego profilu o tej samej nazwie, także inną wielkością liter', () => {
    const directory = mkdtempSync(join(tmpdir(), 'budzet-profile-')); directories.push(directory);
    const manager = new ProfileManager(directory);
    manager.createProfile('Żaneta');
    expect(() => manager.createProfile(' żaneta ')).toThrow('Profil o tej nazwie już istnieje');
    expect(manager.listProfiles().profiles).toHaveLength(1);
    expect(manager.createProfile('Żaneta 2').name).toBe('Żaneta 2');
  });

  it('nie pozwala utworzyć profilu bez nazwy', () => {
    const directory = mkdtempSync(join(tmpdir(), 'budzet-profile-'));
    directories.push(directory);
    expect(() => new ProfileManager(directory).createProfile('   ')).toThrow('Nazwa profilu nie może być pusta');
  });

  it('usuwa wyłącznie katalog należący do wskazanego profilu', () => {
    const directory = mkdtempSync(join(tmpdir(), 'budzet-profile-'));
    directories.push(directory);
    const manager = new ProfileManager(directory);
    manager.createProfile('Aktywny');
    const removable = manager.createProfile('Do usunięcia');
    const removableDirectory = join(directory, 'profiles', removable.id);

    expect(existsSync(removableDirectory)).toBe(true);
    manager.deleteProfile(removable.id);
    expect(existsSync(removableDirectory)).toBe(false);
  });

  it('nie usuwa katalogu o nazwie tylko podobnej do folderu profili', () => {
    const directory = mkdtempSync(join(tmpdir(), 'budzet-profile-'));
    directories.push(directory);
    const manager = new ProfileManager(directory);
    manager.createProfile('Aktywny');
    const removable = manager.createProfile('Zewnętrzny');
    const externalDirectory = join(directory, 'profiles-backup');
    const externalDatabase = join(externalDirectory, 'zewnetrzna.db');
    const sentinel = join(externalDirectory, 'nie-usuwaj.txt');
    mkdirSync(externalDirectory, { recursive: true });
    writeFileSync(externalDatabase, 'db');
    writeFileSync(sentinel, 'ważne dane');

    const manifestPath = join(directory, 'profiles', 'profiles.json');
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as {
      profiles: Array<{ id: string; dbPath: string; backupDir: string }>;
    };
    const record = manifest.profiles.find((profile) => profile.id === removable.id);
    if (!record) throw new Error('Brak profilu testowego');
    record.dbPath = externalDatabase;
    record.backupDir = externalDirectory;
    writeFileSync(manifestPath, JSON.stringify(manifest), 'utf8');

    manager.deleteProfile(removable.id);
    expect(readFileSync(sentinel, 'utf8')).toBe('ważne dane');
  });
});
