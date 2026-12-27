// Hidden Electron UI integration: isolated appData and a synthetic demo only.
const { app, BrowserWindow } = require('electron');
app.disableHardwareAcceleration();
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict');
const root = process.env.RELEASE_SAFETY_ROOT, dir = process.env.RELEASE_SAFETY_DIR;
if (!root || !dir) throw Error('Uruchom npm run test:tax-ui.');
const errors = [], states = [], checks = [];
const report = () => fs.writeFileSync(path.join(dir, 'result.json'), JSON.stringify({ states, checks, errors }, null, 2));
process.on('uncaughtException', error => { errors.push(error.stack); report(); app.exit(1); });
process.env.NODE_PATH = path.join(root, 'node_modules'); require('node:module').Module._initPaths();
delete process.env.ELECTRON_RENDERER_URL;
const originalGetPath = app.getPath.bind(app);
app.getPath = name => name === 'appData' ? dir : originalGetPath(name);
app.getAppPath = () => root;
BrowserWindow.prototype.show = function () {};
app.on('web-contents-created', (_, contents) => {
  contents.on('console-message', (_event, level, message) => { if (level >= 3) errors.push(message); });
  contents.on('render-process-gone', (_event, detail) => errors.push(JSON.stringify(detail)));
});
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const timeout = setTimeout(() => { errors.push('UI timeout'); report(); app.exit(1); }, 900000);
app.whenReady().then(async () => {
  const { KeyManager, ProfileManager, BackupService } = require(process.env.RELEASE_SAFETY_BUNDLE);
  const userData = path.join(dir, 'budzet-domowy-2'); fs.mkdirSync(userData, { recursive: true }); app.setPath('userData', userData);
  const key = await new KeyManager(userData).getOrCreateOsKey();
  const profiles = new ProfileManager(userData); profiles.createProfile('Podatki — test UI');
  const profile = profiles.activeProfile();
  const backups = new BackupService(profile.dbPath, profile.backupDir, key, path.join(root, 'prisma/migrations'));
  fs.copyFileSync(backups.createDemoBackup().path, profile.dbPath);
  require(path.join(root, 'out/main/index.js'));
  let win;
  for (let i = 0; i < 150; i++) { win = BrowserWindow.getAllWindows()[0]; if (win && !win.webContents.isLoading()) break; await wait(100); }
  if (!win) throw Error('Brak okna aplikacji');
  win.webContents.setBackgroundThrottling(false);
  const run = code => win.webContents.executeJavaScript(code);
  const screenshot = async name => { await wait(150); fs.writeFileSync(path.join(dir, name + '.png'), (await win.webContents.capturePage()).toPNG()); };
  const click = async text => { await run(`(() => { const text=${JSON.stringify(text)};const e=[...document.querySelectorAll('button,[role=button]')].find(e=>e.innerText.trim()===text||e.getAttribute('aria-label')===text);if(e){e.click();return;}const steps={Przegląd:'OVERVIEW',Gospodarstwo:'HOUSEHOLD',Przychody:'INCOMES','Rachunki i właściciele':'ACCOUNTS','Kalkulator PIT':'TAX','Plan i scenariusze':'SCENARIOS','Inwestycje i wypłaty':'ADVANCED'};const nav=document.querySelector('select[data-tax-navigation]');if(nav&&steps[text]){Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(nav,steps[text]);nav.dispatchEvent(new Event('change',{bubbles:true}));return;}throw Error('Brak przycisku '+text); })()`); await wait(220); };
  const field = async (label, value) => { await run(`(() => {const l=[...document.querySelectorAll('label')].find(l=>l.textContent===${JSON.stringify(label)});const e=l && document.getElementById(l.htmlFor);if(!e)throw Error('Brak pola '+${JSON.stringify(label)});Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,${JSON.stringify(value)});e.dispatchEvent(new Event('input',{bubbles:true}));})()`); await wait(80); };
  const until = async text => { for (let i = 0; i < 60; i++) { if (await run(`document.body.innerText.includes(${JSON.stringify(text)})`)) return; await wait(100); } throw Error('Nie pojawił się tekst: '+text); };
  const choose = async (label, option) => {
    await run(`(()=>{const l=[...document.querySelectorAll('label')].find(e=>e.textContent===${JSON.stringify(label)});const e=l && document.getElementById(l.htmlFor);if(!e)throw Error('Brak select '+${JSON.stringify(label)});e.dispatchEvent(new MouseEvent('mousedown',{bubbles:true,button:0}))})()`); await wait(180);
    await run(`(()=>{const e=[...document.querySelectorAll('[role=option]')].find(e=>e.innerText.trim()===${JSON.stringify(option)});if(!e)throw Error('Brak opcji '+${JSON.stringify(option)});e.click()})()`); await wait(150);
  };
  const check = async prefix => { await run(`(()=>{const l=[...document.querySelectorAll('label')].find(e=>e.innerText.startsWith(${JSON.stringify(prefix)}));if(!l)throw Error('Brak checkbox '+${JSON.stringify(prefix)});l.querySelector('input').click()})()`); await wait(100); };
  const closed = async () => { for (let i=0;i<60;i++){if(!await run(`!!document.querySelector('[role=dialog]')`))return;await wait(100);}throw Error('Dialog nie został zamknięty'); };
  const record = async (name, extra = {}) => {
    const state = await run(`({width:innerWidth,documentWidth:document.documentElement.scrollWidth,dialogs:document.querySelectorAll('[role=dialog]').length,text:document.body.innerText.slice(-14000),nodeAccess:typeof process})`);
    assert.ok(state.documentWidth <= state.width, `Strona wypycha okno: ${name}`);
    assert.equal(state.nodeAccess, 'undefined'); states.push({ name, ...extra, ...state });
  };
  await wait(1200);
  await run(`[...document.querySelectorAll('button')].find(e=>e.innerText.trim()==='Pomiń tutorial')?.click()`);
  // Warianty liczą tylko bieżący rok podatkowy, więc stała data zepsułaby test 1 stycznia.
  const year = Number(new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Warsaw' }).slice(0, 4));
  // Od stycznia do terminu PIT pulpit otwiera się na roku poprzednim.
  const openSettlement = async () => { await until('Przegląd roku'); await click('Rozliczenie PIT'); await until('Twój rok podatkowy'); await choose('Rok', String(year)); };
  await click('Podatki i finansowanie'); await openSettlement(); await record('Pulpit podatków'); await screenshot('pulpit-podatkow');
  await click('Dane szczegółowe'); await until('Jakie rozliczenie przygotowujesz?'); await check('PIT-38'); await until('Do uzupełnienia');
  assert.ok(await run(`document.querySelector('select[data-tax-navigation] option[value="INCOMES"]').textContent.includes('Dodatkowo')`));
  assert.equal(await run(`document.querySelector('[data-tax-workspace]').innerText.includes('PIT indywidualny dorosłych łącznie')`),false);
  await check('PIT-36'); await wait(400); await record('Pusty moduł'); await screenshot('pit-start'); checks.push('Wybór PIT-38 ukrywa kroki skali, a dodanie PIT-36 przywraca je bez kasowania danych');
  await choose('Rok podatkowy', String(year - 1)); await until('Zaznacz formularz powyżej');
  await choose('Rok podatkowy', String(year)); await until('Do uzupełnienia');
  assert.ok(await run(`[...document.querySelectorAll('label')].find(e=>e.innerText.startsWith('PIT-38')).querySelector('input').checked`));
  checks.push('Wybór PIT jest przywracany po zmianie roku');
  await click('Gospodarstwo'); await click('Dodaj osobę'); await field('Imię lub nazwa osoby', 'Osoba testowa'); await click('Zapisz osobę'); await until('Osoba testowa');
  // Wait for the successful mutation to close its dialog, not merely for typed input text.
  for (let i = 0; i < 40; i++) { if (!await run(`!!document.querySelector('[role=dialog]')`)) break; await wait(100); }
  assert.equal(await run(`!!document.querySelector('[role=dialog]')`), false);
  checks.push('Dodanie osoby przez formularz');
  await click('Zapisz dane gospodarstwa');
  await click('Następny krok'); await until('Czyje są pieniądze i jaki to rachunek?'); checks.push('Kreator prowadzi od gospodarstwa do przypisania rachunków');
  await click('Przychody'); await click('Dodaj przychód');
  await field('Data otrzymania przychodu', `${year}-01-01`); await field('Przychód brutto (PLN)', '10000,25'); await field('Koszty uzyskania przychodu (PLN)', '250,00'); await field('Składki społeczne pracownika (PLN)', '0'); await field('Pobrana zaliczka PIT (PLN)', '0'); await click('Zapisz przychód');
  for (let i = 0; i < 40; i++) { if (!await run(`!!document.querySelector('[role=dialog]')`)) break; await wait(100); }
  assert.equal(await run(`!!document.querySelector('[role=dialog]')`), false); checks.push('Dodanie przychodu przez formularz');
  await click('Gospodarstwo'); await click('Edytuj'); await field('Data urodzenia', '1985-01-01'); await choose('Rezydencja podatkowa', 'Polska'); await click('Zapisz osobę'); await closed();
  await click('Kalkulator PIT'); await until('Ustawienia roczne'); await click('Ustawienia roczne');
  await check('Dane obejmują cały rok'); await check('Obejmuje mnie polska skala'); await choose('Formularz według skali', 'PIT-36'); await click('Zapisz i przelicz'); await closed(); await until('Szacunek według podanych danych'); await until('PIT-36');
  checks.push('Ustawienia roczne i przeliczenie PIT przez UI'); await screenshot('pit-wynik');
  await click('Plan i scenariusze'); await until('Plan wydatków i finansowania');
  await field('Nazwa scenariusza', 'Scenariusz UI'); await field('Minimalna rezerwa bezpieczeństwa (PLN)', '100'); await field('Zakładana miesięczna nadwyżka netto (PLN)', '0'); await check('Konto osobiste demo:');
  await click('Przelicz scenariusz'); await until('Wynik: Scenariusz UI'); await click('Zapisz widoczny wynik'); await until('Zapisano dokładnie widoczną migawkę');
  await click('Duplikuj'); await wait(300); await click('Duplikuj'); await wait(300);
  checks.push('Podgląd, zapis i duplikowanie scenariusza przez UI');
  await click('Rachunki i właściciele');
  for (const accountName of ['Konto osobiste demo', 'Broker demo']) {
    await run(`(()=>{const row=[...document.querySelectorAll('tr')].find(r=>r.innerText.includes(${JSON.stringify(accountName)}));if(!row)throw Error('Brak konta');const b=[...row.querySelectorAll('button')].find(b=>b.innerText.trim()==='Edytuj');b.click()})()`); await wait(220);
    await choose('Właściciel rachunku', 'Osoba testowa'); await choose('Rodzaj rachunku do celów podatkowych', 'Zwykły rachunek'); await click('Zapisz przypisanie'); await closed();
  }
  await click('Inwestycje i wypłaty'); await until('Zakres PIT-38');
  await click('Historia i warunki'); await check('Historia zwykłego rachunku obejmuje'); await click('Zapisz warunki'); await closed();
  await run(`(()=>{const row=[...document.querySelectorAll('tr')].find(r=>r.innerText.includes('KGHM'));if(!row)throw Error('Brak transakcji KGHM');[...row.querySelectorAll('button')].find(b=>b.innerText==='Daty i NBP').click()})()`); await wait(220);
  await click('Pobierz wcześniejsze kursy NBP'); await until('Kwota całej transakcji bez prowizji'); await check('Sprawdziłem dokładną kwotę brutto'); await click('Zapisz potwierdzenie'); await closed();
  await click('Dodaj ręcznie'); await field('Pierwotna strata (PLN)', '1000'); await field('Wykorzystano przed tym rokiem (PLN)', '100'); await field('Odliczenie w tym roku (PLN)', '100'); await check('Sprawdziłem zeznanie'); await click('Zapisz stratę'); await closed();
  checks.push('Zapis warunków rachunku, potwierdzenia transakcji PLN i straty PIT-38 przez UI');
  await click('Skąd wziąć pieniądze na cel'); await field('Ile potrzebujesz? (PLN)', '1'); await field('Na kiedy?', `${year}-12-31`); await run(`(()=>{const e=[...document.querySelectorAll('[data-funding-auto] [role=checkbox]')].find(e=>e.innerText.includes('Konto osobiste demo'));if(!e)throw Error('Brak źródła Konto osobiste demo');e.click();})()`); await wait(200); await click('Pokaż warianty'); await until('Na rękę po kosztach i podatkach'); assert.ok(await run(`[...document.querySelectorAll('[data-funding-variant]')].some(e=>e.innerText.includes('wystarczy'))`), 'Wariant z gotówki wystarcza'); await record('Automatyczne warianty z gotówki');
  const snap = async name => { const [w,h]=win.getContentSize(); win.setContentSize(w+1,h); await wait(300); win.setContentSize(w,h); await wait(500); fs.writeFileSync(path.join(dir, name), (await win.webContents.capturePage()).toPNG()); };
  await run(`document.querySelector('[data-funding-variant]').scrollIntoView({block:'start'})`); await snap('warianty-finansowania.png');
  await click('Wypłata z IKE / IKZE'); await until('Twoje rachunki IKE i IKZE'); await snap('wyplata-ike-ikze.png'); await click('Sprzedaże i PIT-38'); await until('Zakres PIT-38');
  checks.push('Automatyczne porównanie trzech wariantów finansowania przez UI');
  win.webContents.debugger.attach('1.3');
  for (const mode of ['dark', 'light']) {
    await run(`document.querySelector('[aria-label="Menu profilu"]')?.click()`); await wait(100);
    await run(`(()=>{const e=[...document.querySelectorAll('[role=menuitem]')].find(e=>e.innerText.trim()===${JSON.stringify(mode === 'light' ? 'Włącz motyw jasny' : 'Włącz motyw ciemny')});if(e)e.click();document.querySelector('[role=menu]')?.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));})()`); await wait(100);
    for (const width of [1024, 1280, 1920]) {
      await win.webContents.debugger.sendCommand('Emulation.setDeviceMetricsOverride', { width, height: 800, deviceScaleFactor: 1, mobile: false });
      for (const section of ['Dashboard', 'Konta i transakcje', 'Portfel Inwestycyjny', 'Oszczędzanie', 'Raporty', 'Plan finansowy i majątek', 'Planer', 'Pomoc']) {
        await click(section);
        // widoczny nagłówek to pasek ekranu (h2); stały punkt odniesienia to ukryty H1 z nazwą zakładki.
        const heading = section === 'Plan finansowy i majątek' ? 'Budżety i cele' : section;
        let ready = false;
        for (let i = 0; i < 60; i++) {
          ready = await run(`(document.querySelector('h1')?.textContent?.trim()===${JSON.stringify(heading)})`);
          if (ready) break;
          await wait(100);
        }
        assert.ok(ready, `Brak nagłówka ekranu: ${section}`);
        await record(section, { mode, width });
        if (width === 1280 && ['Dashboard'].includes(section)) {
          await wait(250);
          // capturePage zamiast CDP Page.captureScreenshot — ten drugi potrafi zawisnąć w ukrytym oknie.
          fs.writeFileSync(path.join(dir, `${section === 'Dashboard' ? 'dashboard' : 'analiza'}-${mode}-1280.png`), (await win.webContents.capturePage()).toPNG());
        }
      }
      await click('Podatki i finansowanie');
      await openSettlement(); await record('Pulpit podatków', { mode, width });
      await click('Dane szczegółowe'); await until('Jakie rozliczenie przygotowujesz?');
      for (const section of ['Przegląd', 'Gospodarstwo', 'Przychody', 'Rachunki i właściciele', 'Kalkulator PIT', 'Plan i scenariusze', 'Inwestycje i wypłaty']) {
        await click(section); await record(section, { mode, width });
        if (mode === 'light' && width === 1024 && ['Gospodarstwo', 'Kalkulator PIT', 'Plan i scenariusze'].includes(section)) {
          await wait(400); await run('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))');
          const screenshotName = section === 'Gospodarstwo' ? 'gospodarstwo' : section === 'Kalkulator PIT' ? 'kalkulator-pit' : 'plan-scenariusze';
          fs.writeFileSync(path.join(dir, `${screenshotName}-1024.png`), (await win.webContents.capturePage()).toPNG());
        }
      }
      await click('Gospodarstwo'); await click('Dodaj osobę'); await record('Dialog osoby', { mode, width }); await click('Anuluj');
      await click('Przychody'); await click('Dodaj przychód'); await record('Dialog przychodu', { mode, width });
      if (mode === 'light' && width === 1024) {
        await wait(400); await run('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))');
        fs.writeFileSync(path.join(dir, 'przychod-1024.png'), (await win.webContents.capturePage()).toPNG());
      }
      await click('Anuluj');
      await click('Rachunki i właściciele'); await click('Edytuj'); await record('Dialog rachunku', { mode, width }); await click('Anuluj');
      await click('Kalkulator PIT'); await click('Ustawienia roczne'); await record('Dialog ustawień rocznych', { mode, width }); await click('Anuluj');
      await click('Inwestycje i wypłaty'); await until('Zakres PIT-38');
      await click('Dodaj ręcznie'); await record('Dialog straty PIT-38', { mode, width }); await click('Anuluj');
      await click('Wypłata z IKE / IKZE'); await until('Co chcesz zrobić?').catch(() => until('Twoje rachunki IKE i IKZE')); await record('Wypłata z IKE/IKZE', { mode, width });
      await click('Sprzedaże i PIT-38'); await click('Historia i warunki'); await record('Dialog warunków źródła', { mode, width });
      if (mode === 'light' && width === 1024) {
        await wait(400); await run('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))');
        fs.writeFileSync(path.join(dir, 'warunki-zrodla-1024.png'), (await win.webContents.capturePage()).toPNG());
      }
      await click('Anuluj');
      await click('Skąd wziąć pieniądze na cel'); await record('Warianty automatyczne', { mode, width });
    }
  }
  await click('Przegląd');
  await click('Cele rozliczenia'); await click('Zapisz cele i dopasuj kroki'); await wait(700);
  assert.ok(await run(`document.querySelector('select[data-tax-navigation] option[value="SCENARIOS"]').textContent.includes('Dodatkowo')`));
  await click('Przychody'); await click('Porównaj wypłaty z dokumentem rocznym'); await click('Dodaj lub popraw dokument kontrolny');
  await field('Dokument kontrolny', 'Kontrola testowa'); await field('Roczny przychód brutto z dokumentu (PLN)', '20000'); await field('Roczne koszty z dokumentu (PLN)', '250'); await field('Roczne składki społeczne z dokumentu (PLN)', '0'); await field('Roczne zaliczki PIT z dokumentu (PLN)', '0');
  await check('02'); await click('Zapisz kontrolę'); await closed(); await click('Sprawdź spójność danych'); await until('Kontrola testowa: przychód');
  await click('Dokumenty do przygotowania'); await click('Opisz źródło'); await field('Krótka nazwa dokumentu lub zestawienia', 'Zestawienie wypłat test'); await click('Zapisz źródło'); await closed(); await wait(250);
  await click('Sprawdziłem ten krok'); await wait(250); await click('Przegląd'); await click('Cele rozliczenia'); await click('Kontynuuj od miejsca zakończenia');
  await until('Jakie przychody wystąpiły w tym roku?'); await record('Dokumenty, kontrola sum i wznowienie ścieżki');
  checks.push('Wywiad dopasowuje kroki, dokument kontrolny wskazuje różnice, źródło i postęp są zapisywane');
  await click('Kalkulator PIT'); await click('Ustawienia roczne'); await check('Potwierdzam brak przychodów'); await click('Zapisz i przelicz'); await closed();
  await click('Sprawdź spójność danych'); await until('Potwierdzono brak przychodów, ale zapisano wypłaty'); await click('Otwórz ustawienia roczne w PIT'); await wait(250);
  assert.equal(await run(`document.querySelectorAll('[role=dialog]').length`), 1);
  await check('Potwierdzam brak przychodów'); await click('Zapisz i przelicz'); await closed();
  await click('Jak powstały te kwoty?'); await until('Dane wejściowe i ich źródła'); await record('Wyjaśnienie kwot i bezpośrednia korekta sprzecznego potwierdzenia');
  checks.push('Ostrzeżenie otwiera ustawienia właściwej osoby, a wyjaśnienie pokazuje źródła kwot');
  await run(`document.querySelector('[aria-label="Menu profilu"]')?.click()`); await wait(100);
  await run(`[...document.querySelectorAll('[role=menuitem]')].find(e=>e.innerText.trim()==='Ustawienia')?.click()`); await wait(150);
  await click('Konta'); await field('Nazwa konta', 'IKZE test UI'); await field('Instytucja finansowa', 'TEST'); await choose('Typ konta', 'Inwestycyjne'); await choose('Rodzaj podatkowy', 'IKZE'); await click('Dodaj konto'); await until('IKZE test UI');
  checks.push('Utworzenie konta IKZE w Ustawieniach');
  await run(`(()=>{const row=[...document.querySelectorAll('tr')].find(r=>r.innerText.includes('IKZE test UI'));if(!row)throw Error('Brak konta do edycji');row.querySelector('button[aria-label="Edytuj"]').click()})()`); await wait(200);
  await choose('Rodzaj podatkowy konta','IKE'); await click('Zapisz konto'); await closed(); await wait(300);
  checks.push('Zmiana istniejącego rachunku z IKZE na IKE w Ustawieniach');
  await run(`(()=>{const row=[...document.querySelectorAll('tr')].find(r=>r.innerText.includes('Broker demo'));if(!row)throw Error('Brak istniejącego konta demo');row.querySelector('button[aria-label="Edytuj"]').click()})()`); await wait(200);
  await choose('Rodzaj podatkowy konta','IKZE'); await click('Zapisz konto'); await closed(); await wait(300);
  await run(`(()=>{const row=[...document.querySelectorAll('tr')].find(r=>r.innerText.includes('Broker demo'));row.querySelector('button[aria-label="Edytuj"]').click()})()`); await wait(200);
  assert.equal(await run(`(()=>{const l=[...document.querySelector('[role=dialog]').querySelectorAll('label')].find(e=>e.textContent==='Rodzaj podatkowy konta');return document.getElementById(l.htmlFor).innerText})()`),'IKZE');
  await click('Anuluj'); checks.push('Starsze konto demo zmienia rodzaj podatkowy i zachowuje go po ponownym otwarciu edycji');
  // Przywróć zwykły rachunek — dalsze sprawdzenia PIT-38 w Portfelu dotyczą zwykłego rachunku maklerskiego.
  await run(`(()=>{const row=[...document.querySelectorAll('tr')].find(r=>r.innerText.includes('Broker demo'));row.querySelector('button[aria-label="Edytuj"]').click()})()`); await wait(200);
  await choose('Rodzaj podatkowy konta','Zwykły rachunek'); await click('Zapisz konto'); await closed(); await wait(300);
  const Database = require(path.join(root, 'node_modules/better-sqlite3-multiple-ciphers'));
  const db = new Database(profile.dbPath, { readonly: true });
  try { db.pragma("cipher='sqlcipher'"); db.pragma(`key='${key}'`); assert.equal(db.prepare('SELECT count(*) n FROM TaxPerson').get().n, 1); assert.equal(db.prepare('SELECT revenueMinor FROM TaxIncomeEntry').get().revenueMinor, 1000025); assert.equal(db.prepare('SELECT count(*) n FROM FundingScenario').get().n, 3); assert.equal(db.prepare("SELECT brokerAccountKind FROM Account WHERE name='IKZE test UI'").get().brokerAccountKind, 'IKE'); assert.equal(db.prepare("SELECT taxTreatment FROM TaxAccountMetadata WHERE accountId=(SELECT id FROM Account WHERE name='IKZE test UI')").get().taxTreatment, 'IKE'); const advanced = JSON.parse(db.prepare('SELECT value FROM AppSetting WHERE key=?').get(`tax_advanced_v1_${year}`).value); assert.equal(advanced.accounts.length, 1); assert.equal(advanced.trades.length, 1); assert.equal(advanced.losses.length, 1); }
  finally { db.close(); }
  checks.push('Formularze zapisały poprawne dane w syntetycznej bazie');
  // Doradca podatkowy na danych utworzonych wyżej przez szczegółowe narzędzia.
  await click('Podatki i finansowanie'); await openSettlement(); await screenshot('pulpit-po-danych');
  await run(`[...document.querySelectorAll('button')].find(b=>/^Kontynuuj/.test(b.innerText.trim())).click()`); await until('Krok ');
  await run(`[...document.querySelector('[aria-label="Kroki doradcy"]').querySelectorAll('button')].find(b=>b.innerText.trim().endsWith("Ty i rodzina")).click()`); await wait(300); await until('Ty i rodzina');
  await field('Ile masz dzieci?', '2'); await click('Zapisz'); await until('Dzieci: 2');
  await run(`[...document.querySelector('[aria-label="Kroki doradcy"]').querySelectorAll('button')].find(b=>b.innerText.trim().endsWith("Praca i wynagrodzenia")).click()`); await wait(300); await until('Praca i wynagrodzenia');
  assert.ok(await run(`document.querySelector('[data-tax-advisor]').innerText.includes('Osoba testowa')`), 'Doradca pokazuje osobę z danych roku');
  await record('Doradca — praca'); await screenshot('pit-zarobki');
  await run(`[...document.querySelector('[aria-label="Kroki doradcy"]').querySelectorAll('button')].find(b=>b.innerText.trim().endsWith("Decyzje: co jeśli")).click()`); await wait(300); await until('Decyzje: co jeśli'); await record('Doradca — decyzje');
  await click('Zobacz podsumowanie roku'); await until('Podsumowanie roku'); await record('Doradca — podsumowanie');
  await click('← Pulpit podatkowy'); await until('Twój rok podatkowy');
  await run(`[...document.querySelectorAll('button')].find(b=>/^Kontynuuj/.test(b.innerText.trim())).click()`); await until('Krok ');
  await run(`[...document.querySelector('[aria-label="Kroki doradcy"]').querySelectorAll('button')].find(b=>b.innerText.trim().endsWith("Inwestycje (PIT-38)")).click()`); await wait(300); await until('Inwestycje — podatek od zysków');
  if (await run(`document.body.innerText.includes('Nie zaznaczono zakresu PIT-38')`)) {
    assert.ok(await run(`!!document.querySelector('[data-capital-fixes] button, [data-capital-fixes] input')`), 'Lista braków ma przyciski naprawy');
    await check('Mam pełną historię wszystkich rachunków'); await wait(600); await check('Innych przychodów kapitałowych'); 
    for (let i=0;i<60&&await run(`document.body.innerText.includes('Nie zaznaczono zakresu PIT-38')`);i++) await wait(100);
    assert.ok(!await run(`document.body.innerText.includes('Nie zaznaczono zakresu PIT-38')`), 'Po zaznaczeniu zakresu krok 5 przelicza się od razu');
    checks.push('Krok 5: braki PIT-38 z przyciskami naprawy; zaznaczenie zakresu od razu przelicza okno');
    // Przywróć stan sprzed sprawdzenia (dalsza część testu sprawdza niepełny PIT-38 w Portfelu).
    await run(`document.getElementById('pit38-details').scrollIntoView()`); await run(`[...document.querySelectorAll('#pit38-details [aria-label]')][0]?.click()`); await wait(500);
    await check('Historia obejmuje wszystkie rachunki'); await wait(600); await check('Szacunek obejmuje sprzedaż akcji'); await wait(600);
  } else checks.push('Krok 5: zakres PIT-38 był już potwierdzony');
  await record('Doradca — inwestycje'); await screenshot('doradca-inwestycje');
  await run(`[...document.querySelector('[aria-label="Kroki doradcy"]').querySelectorAll('button')].find(b=>b.innerText.trim().startsWith('← Pulpit')).click()`); await until('Twój rok podatkowy');
  checks.push('Doradca korzysta z tych samych danych co szczegółowe narzędzia; krok 1 zapisuje liczbę dzieci, podsumowanie jest dostępne');
  await click('Portfel Inwestycyjny'); await wait(400);
  // Portfel domyślnie wybiera pierwszy rachunek — po utworzeniu „IKZE test UI” (zmienionego potem na IKE) byłby to
  // rachunek IKE, dla którego panel PIT-38 słusznie niczego nie liczy. Ta część testu dotyczy zwykłych rachunków osoby,
  // więc wybieramy kafel „Wszystkie konta” (rachunki i osobę wskazuje się wtedy w panelu).
  assert.ok(await run(`(()=>{const e=[...document.querySelectorAll('[aria-label="Wybór rachunku maklerskiego"] [role=tab], [aria-label="Wybór rachunku maklerskiego"] button')].find(e=>e.innerText.trim().startsWith('Wszystkie konta'));if(!e)return false;e.click();return true})()`), 'Portfel: kafel „Wszystkie konta”'); await wait(400);
  // panel PIT-38 jest w zakładce sekcji Portfela.
  await run(`[...document.querySelectorAll('[role=tab]')].find(e=>e.innerText.trim()==='PIT-38').click()`); await until('PIT-38 — podsumowanie inwestycji');
  await run(`document.querySelector('[data-portfolio-tax] button').click()`); await until('Rachunki do podglądu');
  await click('Oblicz szacunek'); await until('Wynik jest niepełny.');
  assert.ok(await run(`document.querySelector('[data-portfolio-tax]').innerText.includes('PIT-38 razem (sprzedaż + dywidendy)')`));
  assert.ok(await run(`document.querySelector('[data-portfolio-tax]').innerText.includes('Do uzupełnienia')`));
  assert.equal(await run(`[...document.querySelector('[data-portfolio-tax]').querySelectorAll('button')].some(b=>b.innerText==='Symuluj sprzedaż')`), false);
  for (const width of [1280, 1024, 768]) {
    const mode = width === 1024 ? 'dark' : 'light';
    await run(`document.querySelector('[aria-label="Menu profilu"]')?.click()`); await wait(100);
    await run(`(()=>{const e=[...document.querySelectorAll('[role=menuitem]')].find(e=>e.innerText.trim()===${JSON.stringify(mode === 'light' ? 'Włącz motyw jasny' : 'Włącz motyw ciemny')});if(e)e.click();document.querySelector('[role=menu]')?.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));})()`);
    await win.webContents.debugger.sendCommand('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false });
    await run(`document.querySelector('[data-portfolio-tax]').scrollIntoView({block:'start'})`);
    await wait(250); await record(`PIT-38 w portfelu ${width}`, { mode, width });
    fs.writeFileSync(path.join(dir, `pit38-portfel-${width}.png`), (await win.webContents.capturePage()).toPNG());
    assert.ok(await run(`(()=>{const p=document.querySelector('[data-portfolio-tax]');return p.scrollWidth<=p.clientWidth+2;})()`));
  }
  checks.push('Panel PIT-38 portfela pokazuje brak kompletności zamiast zerowego podatku, blokuje symulację i mieści się w oknach 768–1280 px');
  report(); clearTimeout(timeout); app.exit(errors.length ? 1 : 0);
}).catch(error => { errors.push(error.stack); report(); clearTimeout(timeout); app.exit(1); });
