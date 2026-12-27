import { join } from 'node:path';
import { existsSync } from 'node:fs';
import { app, BrowserWindow, dialog, shell, type Session } from 'electron';
import { createIPCHandler } from 'electron-trpc/main';
import { resolvePaths } from './config/paths';
import { AppContext, buildContainer } from './container';
import { BackupService } from './infrastructure/backup/BackupService';
import { rekeyDatabase, snapshotDatabase } from './infrastructure/persistence/databaseSnapshot';
import { AppAuthGate } from './infrastructure/security/AppAuthGate';
import { KeyManager } from './infrastructure/security/KeyManager';
import { normalizeExternalUrl } from './infrastructure/security/externalUrl';
import { developmentRendererUrl } from './infrastructure/security/rendererLocation';
import { diagnosticCode } from './infrastructure/security/diagnostics';
import { appRouter } from './ipc/router';

let container: AppContext | null = null;
let ipc: ReturnType<typeof createIPCHandler> | null = null;
let scheduledBackupTimer: NodeJS.Timeout | null = null;
const auth = new AppAuthGate();
let keyManager: KeyManager | null = null;
const configuredSessions = new WeakSet<Session>();

const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "frame-ancestors 'none'",
  "form-action 'self'"
].join('; ');

function configureSessionSecurity(session: Session): void {
  if (configuredSessions.has(session)) return;
  configuredSessions.add(session);
  // No screen in this application requires camera, microphone or location access.
  session.setPermissionRequestHandler((_webContents, _permission, callback) => callback(false));
  session.setPermissionCheckHandler(() => false);
  if (!app.isPackaged) return;
  session.webRequest.onHeadersReceived((details, callback) => {
    callback({
      responseHeaders: {
        ...details.responseHeaders,
        'Content-Security-Policy': [CONTENT_SECURITY_POLICY]
      }
    });
  });
}

function configureAppIdentity(): void {
  app.setName('Budżet Domowy');
  app.setPath('userData', join(app.getPath('appData'), 'budzet-domowy-2'));
}

function resolveAppIconPath(): string | undefined {
  const candidates = [
    app.isPackaged ? join(process.resourcesPath, 'icon.png') : join(app.getAppPath(), 'resources', 'icon.png'),
    join(__dirname, '../../resources/icon.png')
  ];
  return candidates.find((candidate) => existsSync(candidate));
}

function createWindow(): BrowserWindow {
  const icon = resolveAppIconPath();
  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 1024,
    minHeight: 680,
    show: false,
    autoHideMenuBar: true,
    backgroundColor: '#0b0f14',
    title: 'Budżet Domowy',
    ...(icon ? { icon } : {}),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      // Renderer has no direct Node, filesystem, or network access.
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false
    }
  });
  configureSessionSecurity(win.webContents.session);
  win.webContents.on('will-attach-webview', (event) => event.preventDefault());

  win.on('ready-to-show', () => win.show());

  const openExternalUrl = (value: string): void => {
    const url = normalizeExternalUrl(value);
    if (!url) {
      console.warn('Zablokowano próbę otwarcia nieobsługiwanego adresu.');
      return;
    }
    void shell.openExternal(url).catch((error) => console.warn('Nie udało się otworzyć linku w przeglądarce:', diagnosticCode(error)));
  };

  win.webContents.setWindowOpenHandler(({ url }) => {
    openExternalUrl(url);
    return { action: 'deny' };
  });

  win.webContents.on('will-navigate', (event, url) => {
    // Przełączenie profilu przeładowuje renderer, aby wyczyścić dane poprzedniego
    // profilu z pamięci interfejsu. Electron zgłasza takie przeładowanie jako
    // nawigację, mimo że pozostajemy w dokładnie tym samym dokumencie aplikacji.
    if (url === win.webContents.getURL()) return;
    event.preventDefault();
    openExternalUrl(url);
  });
  const webContentsId = win.webContents.id;
  win.webContents.once('destroyed', () => auth.forget(webContentsId));

  const devRendererUrl=developmentRendererUrl(app.isPackaged,process.env.ELECTRON_RENDERER_URL);
  if (devRendererUrl) {
    void win.loadURL(devRendererUrl);
  } else {
    void win.loadFile(join(__dirname, '../renderer/index.html'));
  }
  return win;
}

function runScheduledBackupCheck(): void {
  if (!container) return;
  try {
    container.db.raw.pragma('wal_checkpoint(TRUNCATE)');
    container.backups.createScheduledBackupIfDue();
  } catch (error) {
    console.warn('Nie udało się wykonać cyklicznego backupu:', diagnosticCode(error));
  }
}

function startScheduledBackups(): void {
  if (scheduledBackupTimer) clearInterval(scheduledBackupTimer);
  runScheduledBackupCheck();
  scheduledBackupTimer = setInterval(runScheduledBackupCheck, 60 * 60 * 1000);
}

async function buildActiveProfileContainer(): Promise<AppContext> {
  const paths = resolvePaths();
  keyManager ??= new KeyManager(paths.userData);
  const activeKeyManager = keyManager;
  let passphrase = await activeKeyManager.getOrCreateOsKey();
  const build = (databasePassphrase: string): AppContext => buildContainer({
      dbPath: paths.dbPath,
      passphrase: databasePassphrase,
      migrationsDir: paths.migrationsDir,
      userData: paths.userData,
      backupDir: paths.backupDir,
      auth,
      keyManager: activeKeyManager
    });
  let next: AppContext;
  try {
    next = build(passphrase);
  } catch (primaryError) {
    const importedPassphrase = activeKeyManager.findOsKeyForDatabase(paths.dbPath);
    if (!importedPassphrase || importedPassphrase === passphrase) throw primaryError;
    // Adopt only this database; never rotate the installation-wide key.
    snapshotDatabase(paths.dbPath, `${paths.dbPath}.przed-zmiana-klucza-${Date.now()}.db`, importedPassphrase);
    rekeyDatabase(paths.dbPath, importedPassphrase, passphrase);
    next = build(passphrase);
  }
  next.switchActiveProfile = switchActiveProfile;
  await next.finance.ensureDefaultCategorizationDictionary();
  return next;
}

async function switchActiveProfile(id: string, webContentsId?: number): Promise<ReturnType<AppContext['profiles']['listProfiles']>> {
  if (!container) throw new Error('Aplikacja nie jest jeszcze gotowa');
  const previous = container;
  const previousProfileId = previous.profiles.activeProfile().id;
  previous.profiles.switchProfile(id);
  let next: AppContext;
  try {
    next = await buildActiveProfileContainer();
  } catch (error) {
    previous.profiles.switchProfile(previousProfileId);
    throw error;
  }
  container = next;
  auth.lockAll();
  startScheduledBackups();
  previous.db.close();
  return next.profiles.listProfiles();
}

async function bootstrap(): Promise<void> {
  configureAppIdentity();
  container = await buildActiveProfileContainer();
  startScheduledBackups();

  const win = createWindow();
  ipc = createIPCHandler({
    router: appRouter,
    windows: [win],
    createContext: async ({ event }) => ({
      ...(container as AppContext),
      webContentsId: event.sender.id
    })
  });
}

async function recoverFromDatabaseLoadError(error: unknown): Promise<boolean> {
  console.error('Bootstrap nie powiódł się:', diagnosticCode(error));
  if (scheduledBackupTimer) clearInterval(scheduledBackupTimer);
  scheduledBackupTimer = null;
  container?.db.close();
  container = null;

  configureAppIdentity();
  const paths = resolvePaths();
  const response = await dialog.showMessageBox({
    type: 'error',
    buttons: ['Wybierz backup', 'Zamknij aplikację'],
    defaultId: 0,
    cancelId: 1,
    title: 'Nie udało się załadować bazy danych',
    message: 'Nie udało się załadować bazy danych.',
    detail:
      'Możesz wskazać plik backupu .db. Przywrócenie backupu nadpisze aktualną bazę danych, a przed nadpisaniem aplikacja utworzy kopię awaryjną obecnego pliku bazy.'
  });

  if (response.response !== 0) return false;

  const selected = await dialog.showOpenDialog({
    title: 'Wybierz backup bazy danych',
    defaultPath: join(paths.userData, 'backups'),
    properties: ['openFile'],
    filters: [{ name: 'Backup bazy danych', extensions: ['db'] }]
  });

  if (selected.canceled || !selected.filePaths[0]) return false;

  try {
    const selectedDatabase = selected.filePaths[0];
    const keyManager = new KeyManager(paths.userData);
    const currentPassphrase = await keyManager.getOrCreateOsKey();
    const legacyPassphrase = keyManager.findOsKeyForDatabase(selectedDatabase);
    const candidates = Array.from(new Set([currentPassphrase, legacyPassphrase].filter((value): value is string => Boolean(value))));
    let restoredPassphrase: string | null = null;
    let lastRestoreError: unknown = null;
    for (const candidate of candidates) {
      try {
        const backups = new BackupService(paths.dbPath, paths.backupDir, candidate, paths.migrationsDir);
        backups.restoreExternalBackup(selectedDatabase);
        restoredPassphrase = candidate;
        break;
      } catch (candidateError) {
        lastRestoreError = candidateError;
      }
    }
    if (!restoredPassphrase) throw lastRestoreError ?? new Error('Nie znaleziono klucza pasującego do wybranej bazy.');
    if (restoredPassphrase !== currentPassphrase) rekeyDatabase(paths.dbPath, restoredPassphrase, currentPassphrase);
    await dialog.showMessageBox({
      type: 'info',
      title: 'Backup przywrócony',
      message: 'Backup został przywrócony.',
      detail: 'Aplikacja spróbuje teraz uruchomić się ponownie z wybraną bazą.'
    });
    await bootstrap();
    return true;
  } catch (restoreError) {
    console.error('Awaryjne przywracanie backupu nie powiodło się:', diagnosticCode(restoreError));
    await dialog.showMessageBox({
      type: 'error',
      title: 'Nie udało się przywrócić backupu',
      message: 'Nie udało się przywrócić wybranego backupu.',
      detail: restoreError instanceof Error ? restoreError.message : 'Nieznany błąd przywracania.'
    });
    return false;
  }
}

app.whenReady().then(bootstrap).catch(async (error) => {
  const recovered = await recoverFromDatabaseLoadError(error);
  if (!recovered) app.quit();
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    const win = createWindow();
    ipc?.attachWindow(win);
  }
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    if (scheduledBackupTimer) clearInterval(scheduledBackupTimer);
    container?.db.close();
    app.quit();
  }
});

app.on('before-quit', () => {
  if (scheduledBackupTimer) clearInterval(scheduledBackupTimer);
  container?.db.close();
});
