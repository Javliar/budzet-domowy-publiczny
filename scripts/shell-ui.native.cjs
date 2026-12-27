// Test interfejsu całej aplikacji: ukryte okno Electron, izolowane appData i syntetyczna baza demo.
// Nigdy nie dotyka danych użytkownika. Uruchomienie: npm run build && npm run test:ui
// Sprawdza każdą zakładkę w obu motywach i trzech szerokościach okna: brak poziomego wypchnięcia strony
// (z listą winnych elementów), brak błędów konsoli, brak dostępu do Node w rendererze, Ctrl+K,
// kolejność kafli kont i podpowiedzi. Zapisuje zrzuty ekranu do katalogu raportu.
const { app, BrowserWindow } = require('electron');
app.disableHardwareAcceleration();
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict');
const root = process.env.RELEASE_SAFETY_ROOT, dir = process.env.RELEASE_SAFETY_DIR;
if (!root || !dir) throw Error('Uruchom npm run test:ui.');
const errors = [], states = [], checks = [], overflows = [];
const report = (passed = false) => fs.writeFileSync(path.join(dir, 'result.json'), JSON.stringify({ passed, states, checks, overflows, errors }, null, 2));
process.on('uncaughtException', (error) => { errors.push(error.stack); report(); app.exit(1); });
process.env.NODE_PATH = path.join(root, 'node_modules'); require('node:module').Module._initPaths();
delete process.env.ELECTRON_RENDERER_URL;
const originalGetPath = app.getPath.bind(app);
app.getPath = (name) => name === 'appData' ? dir : originalGetPath(name);
app.getAppPath = () => root;
BrowserWindow.prototype.show = function () {};
app.on('web-contents-created', (_, contents) => {
  contents.on('console-message', (_event, level, message) => { if (level >= 3) errors.push('console: ' + message); });
  contents.on('render-process-gone', (_event, detail) => errors.push(JSON.stringify(detail)));
});
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const timeout = setTimeout(() => { errors.push('UI timeout'); report(); app.exit(1); }, 420000);

const TABS = ['Dashboard', 'Konta i transakcje', 'Planer', 'Portfel Inwestycyjny', 'Oszczędzanie', 'Plan finansowy i majątek', 'Raporty', 'Podatki i finansowanie', 'Kredyty', 'Pomoc'];
const WIDTHS = [1024, 1280, 1920];

app.whenReady().then(async () => {
  const { KeyManager, ProfileManager, BackupService } = require(process.env.RELEASE_SAFETY_BUNDLE);
  const userData = path.join(dir, 'budzet-domowy-2'); fs.mkdirSync(userData, { recursive: true }); app.setPath('userData', userData);
  const key = await new KeyManager(userData).getOrCreateOsKey();
  const profiles = new ProfileManager(userData); profiles.createProfile('Interfejs — test UI');
  const profile = profiles.activeProfile();
  const backups = new BackupService(profile.dbPath, profile.backupDir, key, path.join(root, 'prisma/migrations'));
  fs.copyFileSync(backups.createDemoBackup().path, profile.dbPath);
  require(path.join(root, 'out/main/index.js'));
  let win;
  for (let i = 0; i < 150; i++) { win = BrowserWindow.getAllWindows()[0]; if (win && !win.webContents.isLoading()) break; await wait(100); }
  if (!win) throw Error('Brak okna aplikacji');
  win.webContents.setBackgroundThrottling(false);
  const run = (code) => win.webContents.executeJavaScript(code);
  // 1,6 s na zakończenie animacji wykresów ECharts przed zrzutem.
  const screenshot = async (name) => { await wait(1600); fs.writeFileSync(path.join(dir, name.replace(/[^a-z0-9-]+/gi, '_') + '.png'), (await win.webContents.capturePage()).toPNG()); };
  const until = async (fn, label) => { for (let i = 0; i < 80; i++) { if (await run(fn)) return; await wait(100); } throw Error('Nie doczekano: ' + label); };
  const clickNav = async (label) => {
    await run(`(() => { const t=${JSON.stringify(label)}; const e=[...document.querySelectorAll('nav [role=button], nav a, nav button, [role=button]')].find(e=>e.innerText.trim()===t); if(!e) throw Error('Brak pozycji nawigacji '+t); e.click(); })()`);
    const expected = label === 'Plan finansowy i majątek' ? 'Budżety i cele' : label;
    await until(`document.querySelector('h1')?.textContent === ${JSON.stringify(expected)}`, 'nagłówek ' + expected);
    await wait(900);
  };
  // Elementy, których prawa krawędź wystaje poza okno (pomijamy elementy w kontenerach z przewijaniem poziomym).
  const findOverflow = () => run(`(() => {
    const w = innerWidth, out = [];
    for (const el of document.querySelectorAll('body *')) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.right <= w + 1) continue;
      let p = el.parentElement, scrolled = false;
      while (p && p !== document.body) { const s = getComputedStyle(p); if (/(auto|scroll|hidden)/.test(s.overflowX) && p.scrollWidth > p.clientWidth - 1 && p.getBoundingClientRect().right <= w + 1) { scrolled = true; break; } p = p.parentElement; }
      if (scrolled) continue;
      const parentOver = el.parentElement && el.parentElement.getBoundingClientRect().right > w + 1;
      if (parentOver) continue;
      out.push({ tag: el.tagName.toLowerCase(), cls: String(el.className).slice(0, 80), text: (el.innerText || '').trim().slice(0, 60), right: Math.round(r.right), width: Math.round(r.width) });
      if (out.length > 8) break;
    }
    return out;
  })()`);
  const record = async (name, extra = {}) => {
    const state = await run(`({width:innerWidth,documentWidth:document.documentElement.scrollWidth,text:document.body.innerText.slice(0,3000),nodeAccess:typeof process,h1:document.querySelector('h1')?.textContent})`);
    assert.equal(state.nodeAccess, 'undefined', 'Renderer ma dostęp do Node: ' + name);
    if (state.documentWidth > state.width) overflows.push({ name, width: state.width, documentWidth: state.documentWidth, elements: await findOverflow() });
    states.push({ name, ...extra, width: state.width, documentWidth: state.documentWidth, h1: state.h1, niepelnaWycena: state.text.includes('Niepełna wycena') });
  };

  await wait(1500);
  await run(`[...document.querySelectorAll('button')].find(e=>e.innerText.trim()==='Pomiń tutorial')?.click()`);
  await wait(400);

  for (const mode of ['dark', 'light']) {
    for (const width of WIDTHS) {
      win.setSize(width, 860); await wait(500);
      for (const tab of TABS) {
        await clickNav(tab);
        await record(`${mode} ${width} ${tab}`, { mode, width, tab });
        if (width === 1280) {
          await screenshot(`${mode}-${width}-${tab}`);
          const tall = await run('document.documentElement.scrollHeight > innerHeight + 200');
          if (tall) { await run('scrollTo(0, Math.round((document.documentElement.scrollHeight - innerHeight) / 2))'); await screenshot(`${mode}-${width}-${tab}-srodek`); await run('scrollTo(0, document.documentElement.scrollHeight)'); await screenshot(`${mode}-${width}-${tab}-dol`); await run('scrollTo(0, 0)'); }
        }
      }
    }
    // przełącz motyw przyciskiem w górnym pasku
    await run(`(() => { const b=[...document.querySelectorAll('button')].find(e=>/Włącz tryb (jasny|ciemny)/.test(e.getAttribute('aria-label')||'')); if(!b) throw Error('Brak przełącznika motywu'); b.click(); })()`);
    await wait(500);
  }
  checks.push(`Zakładki: ${TABS.length} × 2 motywy × ${WIDTHS.length} szerokości`);

  // Kredyty: kredyt demo z harmonogramem, zdarzenia i symulator nadpłaty.
  win.setSize(1280, 860); await wait(400);
  await clickNav('Kredyty');
  await wait(1200);
  const loanText = await run('document.body.innerText');
  assert.ok(loanText.includes('Zostało do spłaty') && loanText.includes('Hipoteka demo'), 'Kredyty: brak kredytu demo');
  assert.ok(await run('!!document.querySelector("[data-loan-schedule] tbody tr")'), 'Kredyty: pusty harmonogram');
  for (const label of ['Nadpłaty i zdarzenia', 'Symulator nadpłaty']) {
    await run(`[...document.querySelectorAll('button,[role=tab]')].find(e=>e.innerText.trim().startsWith(${JSON.stringify(label)}))?.click()`);
    await wait(600);
    if (label === 'Nadpłaty i zdarzenia') assert.ok(await run('!!document.querySelector("[data-loan-events] tbody tr")'), 'Kredyty: brak zdarzeń demo');
    if (label === 'Symulator nadpłaty') {
      await run(`(() => { const i=[...document.querySelectorAll('label')].find(l=>l.innerText.startsWith('Co miesiąc (zł)')); const input=document.getElementById(i.htmlFor); const set=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set; set.call(input,'500'); input.dispatchEvent(new Event('input',{bubbles:true})); })()`);
      await wait(500);
      assert.ok(await run('!!document.querySelector("[data-loan-variants]")'), 'Kredyty: symulator nie policzył wyniku');
    }
    await run(`document.querySelector('[data-loan-variants],[data-loan-events]')?.scrollIntoView({ block: 'center' })`);
    await screenshot(`1280-Kredyty-${label}`);
  }
  checks.push('Kredyty: harmonogram, zdarzenia i symulator nadpłaty');

  // Ustawienia: wszystkie sekcje z zakładek u góry, bez wypchnięcia strony.
  for (const width of [1280, 1024]) {
    win.setSize(width, 860); await wait(400);
    await run(`document.querySelector('button[aria-label="Ustawienia"]').click()`);
    await until(`document.querySelector('h1')?.textContent === 'Ustawienia'`, 'Ustawienia');
    const sections = await run(`[...document.querySelectorAll('[role=tablist][aria-label="Sekcje ustawień"] [role=tab]')].filter(e=>e.offsetParent).map(e=>e.querySelector('span')?.innerText || e.innerText)`);
    assert.equal(sections.length, 9, 'Liczba widocznych sekcji ustawień: ' + sections.length);
    for (const section of sections) {
      await run(`[...document.querySelectorAll('[role=tablist][aria-label="Sekcje ustawień"] [role=tab]')].filter(e=>e.offsetParent).find(e=>(e.querySelector('span')?.innerText || e.innerText)===${JSON.stringify(section)}).click()`);
      await wait(500);
      await record(`Ustawienia ${width} ${section}`, { width, tab: 'Ustawienia', section });
      if (width === 1280 && (section === 'Profile' || section === 'Backup i dane')) await screenshot(`light-${width}-Ustawienia-${section}`);
    }
  }
  checks.push('Ustawienia: 9 sekcji × 2 szerokości');

  // Ustawienia → Konta: rodzaj podatkowy (Zwykły / IKE / IKZE / PPK) dostępny z tabeli dla konta płatniczego.
  {
    const tabs = await run(`[...document.querySelectorAll('[role=tablist][aria-label="Sekcje ustawień"] [role=tab]')].filter(e=>e.offsetParent).map(e=>e.querySelector('span')?.innerText || e.innerText)`);
    const kontaTab = tabs.find((t) => /^Konta/.test(t));
    assert.ok(kontaTab, 'Brak sekcji Konta w Ustawieniach: ' + tabs.join(', '));
    await run(`[...document.querySelectorAll('[role=tablist][aria-label="Sekcje ustawień"] [role=tab]')].filter(e=>e.offsetParent).find(e=>(e.querySelector('span')?.innerText || e.innerText)===${JSON.stringify(kontaTab)}).click()`);
    await until(`!!document.querySelector('button[aria-label^="Zmień rodzaj podatkowy konta"]')`, 'przycisk rodzaju podatkowego');
    await run(`document.querySelector('button[aria-label^="Zmień rodzaj podatkowy konta"]').click()`);
    await until(`[...document.querySelectorAll('[role=dialog] label')].some(l=>l.textContent==='Rodzaj podatkowy konta')`, 'pole rodzaju podatkowego');
    await run(`(()=>{const l=[...document.querySelectorAll('[role=dialog] label')].find(e=>e.textContent==='Rodzaj podatkowy konta');document.getElementById(l.htmlFor).dispatchEvent(new MouseEvent('mousedown',{bubbles:true,button:0}));})()`);
    await until(`[...document.querySelectorAll('[role=option]')].some(o=>o.innerText.trim()==='PPK')`, 'opcja PPK');
    const options = await run(`[...document.querySelectorAll('[role=option]')].map(o=>o.innerText.trim())`);
    assert.deepEqual(options, ['Zwykły rachunek', 'IKE', 'IKZE', 'PPK', 'OKI (od 2027)']);
    // Zapis PPK przez prawdziwą trasę edycji konta (regresja: walidacja odrzucała 'PPK').
    await run(`[...document.querySelectorAll('[role=option]')].find(o=>o.innerText.trim()==='PPK').click()`); await wait(300);
    await run(`[...document.querySelectorAll('[role=dialog] button')].find(b=>b.innerText.trim()==='Zapisz konto').click()`);
    for (let i = 0; i < 60 && await run(`!!document.querySelector('[role=dialog]')`); i++) await wait(100);
    const dialogError = await run(`document.querySelector('[role=dialog] .MuiAlert-message')?.innerText ?? null`);
    assert.equal(dialogError, null, 'Błąd zapisu PPK: ' + dialogError);
    await until(`[...document.querySelectorAll('button[aria-label^="Zmień rodzaj podatkowy konta"]')].some(b=>b.innerText.trim()==='PPK')`, 'PPK w tabeli kont');
    checks.push('Ustawienia → Konta: rodzaj podatkowy z tabeli, opcje Zwykły/IKE/IKZE/PPK/OKI; zapis PPK przez edycję konta działa');
  }

  // Konta: podpowiedź pod kaflami, nie na nich.
  win.setSize(1280, 860); await wait(300);
  await clickNav('Konta i transakcje');
  const layout = await run(`(() => { const list=document.querySelector('[role=tablist][aria-label="Wybór konta"]'); const hint=[...document.querySelectorAll('p,span')].find(e=>e.innerText?.startsWith('Wybierz konto, aby')); return { list: list && list.getBoundingClientRect().bottom, hint: hint && hint.getBoundingClientRect().top, tiles: list ? [...list.children].map(c=>Math.round(c.getBoundingClientRect().height)) : [] }; })()`);
  if (layout.list && layout.hint) assert.ok(layout.hint >= layout.list - 0.5, `Podpowiedź nachodzi na kafle kont (${layout.hint} < ${layout.list})`);
  assert.ok(layout.tiles.every((h) => h >= 64), 'Kafle kont niższe niż 64 px: ' + layout.tiles.join(','));
  checks.push('Konta: podpowiedź pod kaflami, kafle ≥ 64 px');

  // Ctrl+K otwiera wyszukiwarkę, Esc zamyka.
  win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'K', modifiers: ['control'] }); await wait(300);
  await until(`!!document.querySelector('[role=dialog] input[aria-label="Szukaj zakładki lub akcji"]')`, 'wyszukiwarka Ctrl+K');
  win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' }); await wait(400);
  checks.push('Ctrl+K otwiera wyszukiwarkę');

  // Router: adres odpowiada zakładce.
  await clickNav('Raporty');
  assert.equal(await run('location.hash'), '#/raporty');
  checks.push('Router: #/raporty po wejściu w Raporty');

  clearTimeout(timeout);
  assert.deepEqual(overflows.map((o) => o.name), [], 'Poziome wypchnięcie strony');
  const consoleErrors = errors.filter((e) => e.startsWith('console:'));
  assert.deepEqual(consoleErrors, [], 'Błędy konsoli');
  report(true);
  app.exit(0);
}).catch((error) => { errors.push(error.stack || String(error)); report(); app.exit(1); });
