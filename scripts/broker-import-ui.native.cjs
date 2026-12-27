// Import brokera z mapowaniem: słownik wartości operacji (+/-), ticker globalny i w wierszu. Izolowany syntetyczny profil.
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict');
const root = process.env.RELEASE_SAFETY_ROOT, dir = process.env.RELEASE_SAFETY_DIR;
if (!root || !dir) throw Error('Uruchom test przez test-release-safety.cjs --broker-ui');
app.disableHardwareAcceleration();
const checks = [], errors = [];
const report = () => fs.writeFileSync(path.join(dir, 'result.json'), JSON.stringify({ checks, errors }, null, 2));
process.env.NODE_PATH = path.join(root, 'node_modules'); require('node:module').Module._initPaths();
delete process.env.ELECTRON_RENDERER_URL;
const getPath = app.getPath.bind(app); app.getPath = name => name === 'appData' ? dir : getPath(name); app.getAppPath = () => root;
BrowserWindow.prototype.show = function () {};
app.on('web-contents-created', (_, contents) => {
  contents.on('console-message', (_e, level, message) => { if (level >= 3) errors.push(message); });
  contents.on('render-process-gone', (_, detail) => errors.push(JSON.stringify(detail)));
});
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const timeout = setTimeout(() => { errors.push('UI timeout'); report(); app.exit(1); }, 300000);
app.whenReady().then(async () => {
  const { KeyManager, ProfileManager, BackupService } = require(process.env.RELEASE_SAFETY_BUNDLE);
  const userData = path.join(dir, 'budzet-domowy-2'); fs.mkdirSync(userData, { recursive: true }); app.setPath('userData', userData);
  const key = await new KeyManager(userData).getOrCreateOsKey();
  const profiles = new ProfileManager(userData); profiles.createProfile('Import brokera — test'); const profile = profiles.activeProfile();
  const backups = new BackupService(profile.dbPath, profile.backupDir, key, path.join(root, 'prisma/migrations'));
  fs.copyFileSync(backups.createDemoBackup().path, profile.dbPath);
  require(path.join(root, 'out/main/index.js'));
  let win;
  for (let i = 0; i < 150; i++) { win = BrowserWindow.getAllWindows()[0]; if (win && !win.webContents.isLoading()) break; await wait(100); }
  assert.ok(win); win.webContents.setBackgroundThrottling(false); win.setContentSize(1440, 1000);
  const run = code => win.webContents.executeJavaScript(code);
  const until = async (expr, what) => { for (let i = 0; i < 100; i++) { if (await run(expr)) return; await wait(100); } throw Error('Brak: ' + what); };
  const click = async text => { await run(`(()=>{const e=[...document.querySelectorAll('button,[role=button]')].find(e=>e.innerText.trim()===${JSON.stringify(text)});if(!e)throw Error('Brak przycisku '+${JSON.stringify(text)});e.click();})()`); await wait(400); };
  const choose = async (label, option) => {
    await run(`(()=>{const l=[...document.querySelectorAll('label')].find(e=>e.textContent.trim()===${JSON.stringify(label)});const e=l&&document.getElementById(l.htmlFor);if(!e)throw Error('Brak select '+${JSON.stringify(label)});e.dispatchEvent(new MouseEvent('mousedown',{bubbles:true}));})()`); await wait(300);
    await run(`(()=>{const e=[...document.querySelectorAll('[role=option]')].find(e=>e.innerText.trim()===${JSON.stringify(option)});if(!e)throw Error('Brak opcji '+${JSON.stringify(option)});e.click();})()`); await wait(400);
  };
  const snap = async name => { const [w, h] = win.getContentSize(); win.setContentSize(w + 1, h); await wait(250); win.setContentSize(w, h); await wait(450); fs.writeFileSync(path.join(dir, name), (await win.webContents.capturePage()).toPNG()); };
  try {
    await wait(1000); await run(`[...document.querySelectorAll('button')].find(e=>e.innerText.trim()==='Pomiń tutorial')?.click()`);
    await run(`(()=>{const e=[...document.querySelectorAll('nav [role=button], nav a, nav button, [role=button]')].find(e=>e.innerText.trim()==='Portfel Inwestycyjny');e.click();})()`);
    await until(`document.querySelector('h1')?.textContent==='Portfel Inwestycyjny'`, 'Portfel'); await wait(800);
    await run(`(()=>{const e=[...document.querySelectorAll('[role=tab],button,[role=button]')].find(e=>e.innerText.includes('Broker demo'));if(!e)throw Error('Brak kafla Broker demo');e.click();})()`); await wait(800);
    await click('Importuj z brokera');
    await until(`document.body.innerText.includes('Dowolny CSV')`, 'panel importu');
    const csv = ['Data;Nazwa;Znak;Ilość;Cena', '2026-09-01;Spółka A;+;2;50,00', '2026-09-02;Spółka B;-;1;200,00', '2026-09-03;Spółka B;+;3;190,00', '2026-09-04;Spółka C;+;1;10,00'].join('\n');
    await run(`(()=>{const input=[...document.querySelectorAll('input[type=file]')].find(i=>(i.parentElement?.textContent||'').includes('Dowolny CSV'));const dt=new DataTransfer();dt.items.add(new File([${JSON.stringify(csv)}],'operacje.csv',{type:'text/csv'}));input.files=dt.files;input.dispatchEvent(new Event('change',{bubbles:true}));})()`);
    await until(`document.body.innerText.includes('Mapowanie kolumn brokera')`, 'mapowanie');
    await choose('Kupno/sprzedaż *', 'Znak'); await choose('Nazwa instrumentu', 'Nazwa');
    await until(`!!document.querySelector('[data-side-values]')`, 'słownik wartości');
    await choose('+', 'kupno (BUY)'); await choose('−', 'sprzedaż (SELL)');
    checks.push('Kolumna operacji: przypisano + = kupno, − = sprzedaż');
    await click('Odśwież podgląd'); await until(`!!document.querySelector('[data-global-ticker]')`, 'podgląd');
    await wait(600);
    // Ticker globalny i w wierszu.
    await run(`(()=>{const i=document.querySelector('[data-global-ticker] input');const set=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;set.call(i,'GLOB');i.dispatchEvent(new Event('input',{bubbles:true}));})()`);
    await run(`(()=>{const i=document.querySelector('input[aria-label="Ticker — wiersz 3"]');const set=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;set.call(i,'bbb');i.dispatchEvent(new Event('input',{bubbles:true}));})()`);
    await wait(300);
    await run(`(()=>{const b=[...document.querySelectorAll('button')].find(b=>b.innerText.trim()==='+1');if(!b)throw Error('Brak przycisku +1');b.click();})()`);
    await click('Odśwież podgląd'); await wait(1200);
    const rows = await run(`[...document.querySelectorAll('table')].pop() && [...[...document.querySelectorAll('table')].filter(t=>t.innerText.includes('Uwagi')).pop().querySelectorAll('tbody tr')].map(tr=>[tr.cells[2].querySelector('input')?.value||tr.cells[2].querySelector('input')?.placeholder||'',tr.cells[4].innerText.trim(),tr.cells[8].innerText.trim()])`);
    checks.push('Wiersze: ' + JSON.stringify(rows));
    assert.deepEqual(rows.map(r => r[1]), ['BUY', 'SELL', 'BUY', 'BUY'], 'Operacje ze słownika');
    assert.deepEqual(rows.map(r => r[0]), ['GLOB', 'BBB', 'BBB', 'GLOB'], 'Ticker globalny i w wierszach');
    assert.ok(rows.every(r => r[2] === '-'), 'Brak błędów w wierszach');
    await run(`document.querySelector('[data-side-values]').scrollIntoView({block:'start'})`); await snap('import-mapowanie.png');
    await run(`document.querySelector('[data-global-ticker]').scrollIntoView({block:'start'})`); await snap('import-podglad.png');
    checks.push('Ticker: globalny GLOB, wiersz 3 = BBB, przycisk +1 ustawił ten sam dla wiersza o tej samej nazwie');
    // Cofanie: przed importem nie ma punktu, po imporcie przycisk „Cofnij” w górnym pasku z nazwą pliku.
    assert.equal(await run(`!!document.querySelector('[data-undo-button]')`), false, 'Przed importem brak operacji do cofnięcia');
    await click('Importuj z mapowaniem');
    await until(`document.body.innerText.includes('Wynik importu brokera')`, 'wynik importu');
    await until(`!!document.querySelector('[data-undo-button]')`, 'przycisk Cofnij');
    assert.equal(await run(`document.querySelector('[data-undo-button]').getAttribute('aria-label')`), 'Cofnij: Import transakcji brokera: operacje.csv');
    await run(`document.querySelector('[data-undo-button]').click()`); await until(`document.body.innerText.includes('Cofnąć operację?')`, 'okno cofania');
    await snap('cofnij-okno.png'); await click('Anuluj');
    checks.push('Po imporcie: przycisk Cofnij z nazwą pliku i okno z ostrzeżeniem');
  } catch (e) { errors.push(String(e && e.stack || e)); try { await snap('blad.png'); errors.push((await run('document.body.innerText')).slice(0, 1500)); } catch {} }
  clearTimeout(timeout); report(); app.exit(errors.length ? 1 : 0);
});
