// Start z uszkodzonym plikiem danych: program ma zapytać o kopię, a nie zniknąć bez słowa ani skasować pliku.
// Uruchomienie: npm run build && npm run test:damaged-start (DAMAGED_START_BACKUP=bad sprawdza wybór złej kopii).
const { app, BrowserWindow, dialog } = require('electron');
app.disableHardwareAcceleration();
const fs = require('node:fs'), path = require('node:path');
const root = process.env.RELEASE_SAFETY_ROOT, dir = process.env.RELEASE_SAFETY_DIR, key = process.env.TWOJ_BUDZET_DB_KEY;
if (!root || !dir || !key) throw Error('Uruchom npm run test:damaged-start z ustawionym testowym TWOJ_BUDZET_DB_KEY.');
const badBackup = process.env.DAMAGED_START_BACKUP === 'bad';
const errors = [], checks = [], dialogs = [];
const check = (name, ok, detail = '') => { checks.push(`${ok ? 'OK' : 'BŁĄD'} ${name}`); if (!ok) errors.push(`${name}: ${detail}`); };
let finished = false;
const finish = () => { if (finished) return; finished = true; fs.writeFileSync(path.join(dir, 'result.json'), JSON.stringify({ passed: !errors.length, states: dialogs, checks, errors }, null, 2)); app.exit(errors.length ? 1 : 0); };
process.on('uncaughtException', (error) => { errors.push(error.stack); finish(); });
setTimeout(() => { errors.push('Przekroczony czas testu'); finish(); }, 60000);
delete process.env.ELECTRON_RENDERER_URL;
const originalGetPath = app.getPath.bind(app);
app.getPath = (name) => name === 'appData' ? dir : originalGetPath(name);
app.getAppPath = () => root;
BrowserWindow.prototype.show = function () {};
process.env.NODE_PATH = path.join(root, 'node_modules');
require('node:module').Module._initPaths();
const { BackupService } = require(process.env.RELEASE_SAFETY_BUNDLE);
const DAMAGED = 'to nie jest baza danych'.repeat(500);

app.whenReady().then(async () => {
  const userData = path.join(dir, 'budzet-domowy-2'), database = path.join(userData, 'twoj-budzet.db');
  fs.mkdirSync(userData, { recursive: true });
  const good = new BackupService(path.join(dir, 'zrodlo.db'), path.join(dir, 'kopie'), key, path.join(root, 'prisma/migrations')).createDemoBackup().path;
  const bad = path.join(dir, 'zla-kopia.db'); fs.writeFileSync(bad, 'to też nie jest baza');
  fs.writeFileSync(database, DAMAGED);
  dialog.showMessageBox = async (options) => { dialogs.push(options.message + ' ' + options.detail); return { response: 0 }; };
  dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [badBackup ? bad : good] });
  app.quit = () => {
    check('zła kopia: program mówi, że się nie udało', dialogs.some((text) => text.includes('Nie udało się przywrócić')), dialogs.join(' | '));
    check('zła kopia: uszkodzony plik zostaje bez zmian', fs.readFileSync(database, 'utf8') === DAMAGED);
    finish();
  };
  require(path.join(root, 'out/main/index.js'));
  let win;
  for (let i = 0; i < 300 && !win; i++) { await new Promise((resolve) => setTimeout(resolve, 100)); win = BrowserWindow.getAllWindows()[0]; }
  if (badBackup) return check('zła kopia: okno się nie otwiera', !win);
  check('program pyta o kopię', dialogs[0]?.includes('Nie udało się załadować bazy danych'), dialogs.join(' | '));
  check('dobra kopia: okno się otwiera', Boolean(win), dialogs.join(' | '));
  const kept = [userData, path.join(userData, 'backups')].filter(fs.existsSync).flatMap((folder) => fs.readdirSync(folder).map((name) => path.join(folder, name)))
    .some((file) => fs.statSync(file).isFile() && file !== database && fs.readFileSync(file, 'utf8') === DAMAGED);
  check('dobra kopia: uszkodzony plik zachowany obok', kept);
  finish();
});
