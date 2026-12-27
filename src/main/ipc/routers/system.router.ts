import { existsSync, mkdirSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { dirname, extname, join, resolve } from 'node:path';
import { app, dialog } from 'electron';
import argon2 from 'argon2';
import { z } from 'zod';
import { protectedProcedure, publicProcedure, router } from '../trpc';
import type { DatabaseLocationDto, DbStatusDto, ProfileDto, ProfileListDto, SecurityStatusDto } from '@shared/types/dto';
import { BackupService } from '../../infrastructure/backup/BackupService';
import { rekeyDatabase, snapshotDatabase } from '../../infrastructure/persistence/databaseSnapshot';

const APP_PASSWORD_SETTING_KEY = 'app_password_hash_v1';

async function getPasswordHash(ctx: { db: { prisma: { appSetting: { findUnique: Function } } } }): Promise<string | null> {
  const setting = await ctx.db.prisma.appSetting.findUnique({ where: { key: APP_PASSWORD_SETTING_KEY } });
  return typeof setting?.value === 'string' ? setting.value : null;
}

function databaseLocationDto(ctx: {
  profiles: { activeProfile(): { id: string; name: string } };
  dbPath: string;
  backupDir: string;
}): DatabaseLocationDto {
  const profile = ctx.profiles.activeProfile();
  return {
    profileId: profile.id,
    profileName: profile.name,
    dbPath: ctx.dbPath,
    backupDir: ctx.backupDir
  };
}

export const systemRouter = router({
  ping: publicProcedure.query(() => ({ message: 'pong', time: new Date().toISOString() })),

  appInfo: publicProcedure.query(() => ({
    name: 'Budżet Domowy',
    version: app.getVersion(),
    electron: process.versions.electron,
    node: process.versions.node
  })),

  dbStatus: protectedProcedure.query(({ ctx }): DbStatusDto => ({
    ready: true,
    encrypted: true,
    appliedMigrations: ctx.db.appliedMigrations,
    schemaVersion: ctx.db.appliedMigrations.at(-1) ?? null
  })),

  databaseLocation: protectedProcedure.query(({ ctx }): DatabaseLocationDto => databaseLocationDto(ctx)),

  chooseDatabasePath: protectedProcedure.input(z.object({
    mode: z.enum(['MOVE_CURRENT', 'USE_EXISTING'])
  })).mutation(async ({ ctx, input }): Promise<DatabaseLocationDto & { restartRequired: true }> => {
    const selected = input.mode === 'MOVE_CURRENT'
      ? await dialog.showSaveDialog({
        title: 'Wybierz nową lokalizację bazy danych',
        defaultPath: ctx.dbPath,
        filters: [{ name: 'Baza danych Budżet Domowy', extensions: ['db'] }]
      })
      : await dialog.showOpenDialog({
        title: 'Wybierz istniejącą bazę danych',
        properties: ['openFile'],
        filters: [{ name: 'Baza danych Budżet Domowy', extensions: ['db'] }]
      });

    const targetPath = 'filePath' in selected ? selected.filePath : selected.filePaths[0];
    if (selected.canceled || !targetPath) throw new Error('Anulowano wybór lokalizacji bazy');

    let target = resolve(targetPath);
    if (extname(target).toLowerCase() !== '.db') throw new Error('Baza danych musi mieć rozszerzenie .db');
    if (target.toLowerCase() === resolve(ctx.dbPath).toLowerCase()) throw new Error('Wybrana lokalizacja jest już aktywna');

    if (input.mode === 'MOVE_CURRENT') {
      mkdirSync(dirname(target), { recursive: true });
      // Do not overwrite an existing database or its WAL during relocation.
      snapshotDatabase(ctx.dbPath, target, ctx.dbPassphrase);
    } else if (!existsSync(target)) {
      throw new Error('Nie znaleziono wskazanego pliku bazy');
    }

    const legacyRoot = resolve(join(app.getPath('appData'), 'twoj-budzet')).toLowerCase();
    if (input.mode === 'USE_EXISTING' && (target.toLowerCase() === legacyRoot || target.toLowerCase().startsWith(`${legacyRoot}\\`))) {
      if (!ctx.keyManager) throw new Error('Brak menedżera klucza bazy');
      const legacyPassphrase = ctx.keyManager.findOsKeyForDatabase(target);
      if (!legacyPassphrase) throw new Error('Nie znaleziono klucza szyfrowania poprzedniej aplikacji');
      const importedTarget = join(dirname(ctx.dbPath), `imported-twoj-budzet-${randomUUID()}.db`);
      const importer = new BackupService(importedTarget, join(app.getPath('userData'), 'backups'), legacyPassphrase);
      importer.restoreExternalBackup(target);
      rekeyDatabase(importedTarget, legacyPassphrase, ctx.dbPassphrase);
      target = importedTarget;
    }

    ctx.backups.validateExternalBackup(target);
    const profile = ctx.profiles.updateActiveProfileDatabasePath(target);
    return {
      profileId: profile.id,
      profileName: profile.name,
      dbPath: profile.dbPath,
      backupDir: profile.backupDir,
      restartRequired: true
    };
  }),

  securityStatus: publicProcedure.query(async ({ ctx }): Promise<SecurityStatusDto> => ({
    passwordEnabled: Boolean(await getPasswordHash(ctx))
  })),

  profiles: protectedProcedure.query(({ ctx }): ProfileListDto => ctx.profiles.listProfiles()),

  createProfile: protectedProcedure.input(z.object({ name: z.string().trim().min(1).max(80) })).mutation(({ ctx, input }): ProfileDto => {
    return ctx.profiles.createProfile(input.name);
  }),

  switchProfile: protectedProcedure.input(z.object({ id: z.string().min(1) })).mutation(async ({ ctx, input }): Promise<ProfileListDto & { restartRequired: false }> => {
    if (!ctx.switchActiveProfile) throw new Error('Nie można teraz przełączyć profilu');
    return { ...(await ctx.switchActiveProfile(input.id, ctx.webContentsId)), restartRequired: false };
  }),

  renameProfile: protectedProcedure.input(z.object({ id: z.string().min(1), name: z.string().trim().min(1).max(80) })).mutation(({ ctx, input }): ProfileListDto => {
    return ctx.profiles.renameProfile(input.id, input.name);
  }),

  deleteProfile: protectedProcedure.input(z.object({ id: z.string().min(1) })).mutation(({ ctx, input }): ProfileListDto => ctx.profiles.deleteProfile(input.id)),

  setAppPassword: protectedProcedure.input(z.object({ password: z.string().min(6).max(256).refine((value) => value.trim().length > 0, 'Hasło nie może składać się z samych spacji.') })).mutation(async ({ ctx, input }): Promise<SecurityStatusDto> => {
    const hash = await argon2.hash(input.password, { type: argon2.argon2id });
    await ctx.db.prisma.appSetting.upsert({
      where: { key: APP_PASSWORD_SETTING_KEY },
      create: { key: APP_PASSWORD_SETTING_KEY, value: hash },
      update: { value: hash, updatedAt: new Date() }
    });
    if (typeof ctx.webContentsId === 'number') ctx.auth.unlock(ctx.webContentsId);
    return { passwordEnabled: true };
  }),

  clearAppPassword: protectedProcedure.input(z.object({ password: z.string().min(1).max(256) })).mutation(async ({ ctx, input }): Promise<SecurityStatusDto> => {
    ctx.auth.assertPasswordAttemptAllowed(ctx.webContentsId);
    const hash = await getPasswordHash(ctx);
    if (!hash || !(await argon2.verify(hash, input.password))) {
      ctx.auth.recordFailedPasswordAttempt(ctx.webContentsId);
      throw new Error('Niepoprawne hasło');
    }
    if (typeof ctx.webContentsId === 'number') ctx.auth.unlock(ctx.webContentsId);
    await ctx.db.prisma.appSetting.delete({ where: { key: APP_PASSWORD_SETTING_KEY } });
    return { passwordEnabled: false };
  }),

  unlockApp: publicProcedure.input(z.object({ password: z.string().min(1).max(256) })).mutation(async ({ ctx, input }): Promise<{ unlocked: true }> => {
    ctx.auth.assertPasswordAttemptAllowed(ctx.webContentsId);
    const hash = await getPasswordHash(ctx);
    if (!hash) {
      if (typeof ctx.webContentsId === 'number') ctx.auth.unlock(ctx.webContentsId);
      return { unlocked: true };
    }
    if (!(await argon2.verify(hash, input.password))) {
      ctx.auth.recordFailedPasswordAttempt(ctx.webContentsId);
      throw new Error('Niepoprawne hasło');
    }
    if (typeof ctx.webContentsId === 'number') ctx.auth.unlock(ctx.webContentsId);
    return { unlocked: true };
  })
});
