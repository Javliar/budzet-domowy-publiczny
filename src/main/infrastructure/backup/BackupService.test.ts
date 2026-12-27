import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, truncateSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BackupService, undoKindOf, undoPointsToKeep } from './BackupService';
import * as snapshots from '../persistence/databaseSnapshot';

const directories: string[] = [];

afterEach(() => {
  vi.restoreAllMocks();
  for (const directory of directories.splice(0)) rmSync(directory, { recursive: true, force: true });
});

describe('bezpieczny import przenośnego backupu', () => {
  it('wyjaśnia uszkodzony JSON bez pokazywania technicznego wyjątku parsera',()=>{
    const directory=mkdtempSync(join(tmpdir(),'budzet-backup-'));directories.push(directory);
    const source=join(directory,'bad.tbbackup');writeFileSync(source,'{"db":');
    const service=new BackupService(join(directory,'active.db'),join(directory,'backups'));
    expect(()=>service.preparePortableBackupForCommit(source,'testowe-haslo')).toThrow('Nie można odczytać kopii.');
  });
  it('odrzuca JSON null czytelnym komunikatem',()=>{
    const directory=mkdtempSync(join(tmpdir(),'budzet-backup-'));directories.push(directory);
    const source=join(directory,'bad.tbbackup');writeFileSync(source,'null');
    expect(()=>new BackupService(join(directory,'active.db'),join(directory,'backups')).preparePortableBackupForCommit(source,'testowe-haslo')).toThrow('Nieprawidłowy format przenośnego backupu');
  });
  it('nadal eksportuje zwykły przenośny backup', () => {
    // Payload unit test. Actual encrypted/WAL snapshots run under Electron in test:release-safety.
    vi.spyOn(snapshots, 'snapshotDatabase').mockImplementation((source, target) => copyFileSync(source, target));
    vi.spyOn(BackupService.prototype as any, 'assertValidDatabaseFile').mockImplementation(() => {});
    const directory = mkdtempSync(join(tmpdir(), 'budzet-backup-'));
    directories.push(directory);
    const database = join(directory, 'active.db');
    const target = join(directory, 'kopia.tbbackup');
    writeFileSync(database, 'mała baza testowa');
    const service = new BackupService(database, join(directory, 'backups'));

    service.exportPortableBackup(target, 'klucz-bazy', 'bezpieczne-haslo');

    const payload = JSON.parse(readFileSync(target, 'utf8')) as { app: string; db: { base64: string } };
    expect(payload.app).toBe('twoj-budzet');
    expect(Buffer.from(payload.db.base64, 'base64').toString('utf8')).toBe('mała baza testowa');
  });

  it('przekazuje mały plik do zwykłej kontroli formatu', () => {
    const directory = mkdtempSync(join(tmpdir(), 'budzet-backup-'));
    directories.push(directory);
    const source = join(directory, 'maly.tbbackup');
    writeFileSync(source, '{}');
    const service = new BackupService(join(directory, 'active.db'), join(directory, 'backups'));

    expect(() => service.preparePortableBackupForCommit(source, 'bezpieczne-haslo'))
      .toThrow('Nieprawidłowy format przenośnego backupu');
  });

  it('odrzuca nieprawidłowe parametry zabezpieczenia przed próbą odszyfrowania', () => {
    vi.spyOn(snapshots, 'snapshotDatabase').mockImplementation((source, target) => copyFileSync(source, target));
    vi.spyOn(BackupService.prototype as any, 'assertValidDatabaseFile').mockImplementation(() => {});
    const directory = mkdtempSync(join(tmpdir(), 'budzet-backup-'));
    directories.push(directory);
    const database = join(directory, 'active.db');
    const source = join(directory, 'uszkodzony-klucz.tbbackup');
    writeFileSync(database, 'mała baza testowa');
    const service = new BackupService(database, join(directory, 'backups'));
    service.exportPortableBackup(source, 'klucz-bazy', 'bezpieczne-haslo');
    const payload = JSON.parse(readFileSync(source, 'utf8')) as { key: { salt: string } };
    payload.key.salt = Buffer.alloc(17).toString('base64');
    writeFileSync(source, JSON.stringify(payload));

    expect(() => service.preparePortableBackupForCommit(source, 'bezpieczne-haslo'))
      .toThrow('Backup ma nieprawidłowy format zabezpieczenia.');
  });

  it('odrzuca plik przekraczający bezpieczny limit przed wczytaniem go do pamięci', () => {
    const directory = mkdtempSync(join(tmpdir(), 'budzet-backup-'));
    directories.push(directory);
    const source = join(directory, 'zbyt-duzy.tbbackup');
    writeFileSync(source, '');
    truncateSync(source, 256 * 1024 * 1024 + 1);
    const service = new BackupService(join(directory, 'active.db'), join(directory, 'backups'));

    expect(() => service.preparePortableBackupForCommit(source, 'bezpieczne-haslo'))
      .toThrow('Wybrany backup jest zbyt duży. Maksymalny rozmiar to 256 MB.');
  });
});

describe('usuwanie starych kopii', () => {
  const setup = () => {
    const directory = mkdtempSync(join(tmpdir(), 'retencja-')); directories.push(directory);
    const backups = join(directory, 'backups'); mkdirSync(backups, { recursive: true });
    const day = 86_400_000, now = Date.now();
    const files = ['domowy-portfel-a.db', 'domowy-portfel-b.db', 'przed-przywroceniem-c.db', 'domowy-portfel-d.db', 'demo-wizualizacje-domowy-portfel.db'];
    files.forEach((name, i) => { const p = join(backups, name); writeFileSync(p, 'x'); const t = new Date(now - (i === 4 ? 900 : i * 100) * day); utimesSync(p, t, t); });
    return { service: new BackupService(join(directory, 'active.db'), backups), backups, now };
  };
  it('zostaw N najnowszych — demo i najnowsza nietknięte', () => {
    const { service } = setup();
    expect(service.retentionCandidates({ mode: 'KEEP_LAST', keepLast: 2, maxAgeDays: 180 }).map(b => b.fileName)).toEqual(['przed-przywroceniem-c.db', 'domowy-portfel-d.db']);
  });
  it('starsze niż X dni; wyłączona zasada nic nie usuwa', () => {
    const { service } = setup();
    expect(service.retentionCandidates({ mode: 'MAX_AGE', keepLast: 10, maxAgeDays: 150 }).map(b => b.fileName)).toEqual(['przed-przywroceniem-c.db', 'domowy-portfel-d.db']);
    expect(service.retentionCandidates({ mode: 'OFF', keepLast: 1, maxAgeDays: 7 })).toEqual([]);
  });
  it('zapisana zasada usuwa pliki i nie zmienia terminu kopii cyklicznej', () => {
    const { service } = setup();
    service.updateSchedule('WEEKLY');
    service.updateRetention({ mode: 'KEEP_LAST', keepLast: 1, maxAgeDays: 180 });
    const before = service.getSchedule().lastBackupAt;
    expect(service.applyRetention().deleted).toHaveLength(3);
    expect(service.listBackups().map(b => b.fileName).sort()).toEqual(['demo-wizualizacje-domowy-portfel.db', 'domowy-portfel-a.db']);
    expect(service.getSchedule().lastBackupAt).toBe(before);
    expect(service.getSchedule().retention?.mode).toBe('KEEP_LAST');
  });
  it('najnowsza kopia zostaje nawet przy bardzo krótkim wieku', () => {
    const { service } = setup();
    expect(service.retentionCandidates({ mode: 'MAX_AGE', keepLast: 1, maxAgeDays: 7 }, Date.now() + 10_000 * 86_400_000).map(b => b.fileName)).not.toContain('domowy-portfel-a.db');
  });
});

describe('cofanie ostatniej operacji', () => {
  const setup = () => {
    const directory = mkdtempSync(join(tmpdir(), 'cofnij-')); directories.push(directory);
    const db = join(directory, 'active.db'); writeFileSync(db, 'stan-0');
    vi.spyOn(snapshots, 'snapshotDatabase').mockImplementation((source, target) => copyFileSync(source, target));
    return { service: new BackupService(db, join(directory, 'backups'), 'klucz'), db };
  };
  it('trzyma 10 ostatnich operacji i usuwa pliki starszych', () => {
    const { service, db } = setup();
    const ids = Array.from({ length: 12 }, (_, i) => { writeFileSync(db, `stan-${i}`); return service.createUndoPoint(`Usunięcie ${i}`).id; });
    const points = service.listUndoPoints();
    expect(points).toHaveLength(10);
    expect(points.map((p) => p.id)).toEqual(ids.slice(2).reverse());
    expect(service.listBackups().filter((b) => b.fileName.startsWith('przed-operacja-'))).toHaveLength(10);
  });
  it('kopie sprzed importu są trzymane osobno: drobne operacje ich nie wypychają, a importów zostają 3', () => {
    const { service } = setup();
    const imports = [1, 2, 3, 4].map((n) => service.createUndoPoint(`Import wyciągu ${n}`, 'IMPORT').id);
    for (let i = 0; i < 15; i++) service.createUndoPoint(`Usunięcie transakcji ${i}`);
    const points = service.listUndoPoints();
    expect(points.filter((p) => p.kind === 'IMPORT').map((p) => p.id)).toEqual(imports.slice(1).reverse());
    expect(points.filter((p) => p.kind === 'OPERATION')).toHaveLength(10);
    expect(points).toHaveLength(13);
    expect(service.listBackups().filter((b) => b.fileName.startsWith('przed-operacja-'))).toHaveLength(13);
  });
  it('punkty ze starszej wersji (bez rodzaju) rozpoznaje po etykiecie', () => {
    expect(undoKindOf({ label: 'Import XTB: plik.xlsx' })).toBe('IMPORT');
    expect(undoKindOf({ label: 'Reset danych' })).toBe('OPERATION');
    expect(undoKindOf({ label: 'Import kategorii', kind: 'OPERATION' })).toBe('OPERATION');
    const p = (id: string, label: string) => ({ id, label, createdAt: '2026-12-17T10:00:00Z', fileName: `przed-operacja-${id}.db` });
    const all = [...Array.from({ length: 11 }, (_, i) => p(`o${i}`, `Usunięcie ${i}`)), p('i1', 'Import wyciągu: a.csv')];
    const { keep, drop } = undoPointsToKeep(all);
    expect(keep.map((x) => x.id)).toEqual([...Array.from({ length: 10 }, (_, i) => `o${i}`), 'i1']);
    expect(drop.map((x) => x.id)).toEqual(['o10']);
  });
  it('odrzuca w dzienniku nieznany rodzaj i obce nazwy plików', () => {
    const { service } = setup();
    const ok = service.createUndoPoint('Usunięcie konta');
    const journal = join(dirname(service.listBackups().find((b) => b.fileName === ok.fileName)!.path), 'undo-journal.json');
    writeFileSync(journal, JSON.stringify([{ ...ok, kind: 'COŚ' }, { id: 'x', label: 'zły', createdAt: 'x', fileName: '../active.db' }]));
    expect(service.listUndoPoints()).toEqual([{ id: ok.id, label: ok.label, createdAt: ok.createdAt, fileName: ok.fileName }]);
  });
  it('nieudana operacja usuwa swój punkt; zasada kopii nie usuwa punktów cofnięcia', () => {
    const { service } = setup();
    const keep = service.createUndoPoint('Import A');
    const drop = service.createUndoPoint('Import B');
    service.discardUndoPoint(drop.id);
    expect(service.listUndoPoints().map((p) => p.id)).toEqual([keep.id]);
    expect(service.retentionCandidates({ mode: 'KEEP_LAST', keepLast: 1, maxAgeDays: 180 }).map((b) => b.fileName)).not.toContain(keep.fileName);
  });
  it('cofa tylko najnowszą operację i zdejmuje ją z listy', () => {
    const { service } = setup();
    service.createUndoPoint('Import A'); const b = service.createUndoPoint('Import B');
    const restore = vi.spyOn(service, 'restoreBackup').mockReturnValue({ restoredFrom: {} as any, safetyBackup: {} as any, restartRequired: true } as any);
    expect(() => service.undoLast('inny')).toThrow('zmieniła się');
    const result = service.undoLast(b.id);
    expect(result.undone.label).toBe('Import B');
    expect(restore.mock.calls[0]![0]).toContain(b.fileName);
    expect(service.listUndoPoints().map((p) => p.label)).toEqual(['Import A']);
  });
  it('cofa do starszego punktu: przywraca jego kopię, zdejmuje go z nowszymi, starsze zostają', () => {
    const { service } = setup();
    const a = service.createUndoPoint('Import A', 'IMPORT');
    const b = service.createUndoPoint('Import B', 'IMPORT');
    const c = service.createUndoPoint('Usunięcie C');
    const d = service.createUndoPoint('Usunięcie D');
    const restore = vi.spyOn(service, 'restoreBackup').mockReturnValue({ restoredFrom: {} as any, safetyBackup: {} as any, restartRequired: true } as any);
    const result = service.undoTo(b.id);
    expect(restore.mock.calls[0]![0]).toContain(b.fileName);
    expect(result.undone.id).toBe(b.id);
    expect(result.alsoUndone.map((p) => p.id)).toEqual([d.id, c.id]);
    expect(service.listUndoPoints().map((p) => p.id)).toEqual([a.id]);
    expect(service.listBackups().filter((x) => x.fileName.startsWith('przed-operacja-')).map((x) => x.fileName)).toEqual([a.fileName]);
    expect(() => service.undoTo(b.id)).toThrow('nie ma już na liście');
  });
  it('nie cofa, gdy od otwarcia okna doszła nowsza operacja', () => {
    const { service } = setup();
    const a = service.createUndoPoint('Usunięcie A');
    const restore = vi.spyOn(service, 'restoreBackup');
    service.createUndoPoint('Zastosowanie reguł');
    expect(() => service.undoTo(a.id, a.id)).toThrow('Lista operacji zmieniła się');
    expect(restore).not.toHaveBeenCalled();
    expect(service.listUndoPoints()).toHaveLength(2);
  });
  it('gdy przywrócenie się nie uda, dziennik i pliki punktów zostają', () => {
    const { service } = setup();
    const a = service.createUndoPoint('Import A', 'IMPORT');
    const b = service.createUndoPoint('Usunięcie B');
    vi.spyOn(service, 'restoreBackup').mockImplementation(() => { throw new Error('kopia uszkodzona'); });
    expect(() => service.undoTo(a.id, b.id)).toThrow('kopia uszkodzona');
    expect(service.listUndoPoints().map((p) => p.id)).toEqual([b.id, a.id]);
    expect(service.listBackups().filter((x) => x.fileName.startsWith('przed-operacja-'))).toHaveLength(2);
  });
  it('duże operacje (czyszczenie, reset) mają własny limit 3 — drobne usunięcia ich nie wypychają', () => {
    const { service } = setup();
    const major = [1, 2, 3, 4].map((n) => service.createUndoPoint(`Reset ${n}`, 'MAJOR').id);
    const imp = service.createUndoPoint('Import X', 'IMPORT').id;
    for (let i = 0; i < 12; i++) service.createUndoPoint(`Usunięcie ${i}`);
    const points = service.listUndoPoints();
    expect(points.filter((p) => p.kind === 'MAJOR').map((p) => p.id)).toEqual(major.slice(1).reverse());
    expect(points.filter((p) => p.kind === 'IMPORT').map((p) => p.id)).toEqual([imp]);
    expect(points.filter((p) => p.kind === 'OPERATION')).toHaveLength(10);
  });
});
