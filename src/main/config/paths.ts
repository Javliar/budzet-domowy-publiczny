import { app } from 'electron';
import { join } from 'node:path';
import { ProfileManager } from '../infrastructure/profiles/ProfileManager';

export interface AppPaths {
  userData: string;
  dbPath: string;
  backupDir: string;
  migrationsDir: string;
}

/** Ścieżki runtime: baza w userData; migracje z resources (prod) lub prisma/ (dev). */
export function resolvePaths(): AppPaths {
  const userData = app.getPath('userData');
  const activeProfile = new ProfileManager(userData).activeProfile();
  return {
    userData,
    dbPath: activeProfile.dbPath,
    backupDir: activeProfile.backupDir,
    migrationsDir: app.isPackaged
      ? join(process.resourcesPath, 'migrations')
      : join(app.getAppPath(), 'prisma', 'migrations')
  };
}
