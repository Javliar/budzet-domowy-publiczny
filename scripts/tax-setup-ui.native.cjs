// Ścieżka podatkowa (pulpit roku + PIT-37 w 4 krokach), izolowany syntetyczny profil.
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict');
const root = process.env.RELEASE_SAFETY_ROOT, dir = process.env.RELEASE_SAFETY_DIR;
if (!root || !dir) throw Error('Uruchom test przez test-release-safety.cjs --tax-setup-ui');
app.disableHardwareAcceleration();
const states = [], checks = [], errors = [];
const report = () => fs.writeFileSync(path.join(dir, 'result.json'), JSON.stringify({ states, checks, errors }, null, 2));
process.env.NODE_PATH = path.join(root, 'node_modules'); require('node:module').Module._initPaths();
delete process.env.ELECTRON_RENDERER_URL;
const getPath = app.getPath.bind(app); app.getPath = name => name === 'appData' ? dir : getPath(name); app.getAppPath = () => root;
BrowserWindow.prototype.show = function () {};
app.on('web-contents-created', (_, contents) => {
  contents.on('console-message', (_e, level, message) => { if (level >= 3) errors.push(message); });
  contents.on('render-process-gone', (_, detail) => errors.push(JSON.stringify(detail)));
});
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const timeout = setTimeout(() => { errors.push('UI timeout'); report(); app.exit(1); }, 900000);
app.whenReady().then(async () => {
  const { KeyManager, ProfileManager, BackupService } = require(process.env.RELEASE_SAFETY_BUNDLE);
  const userData = path.join(dir, 'budzet-domowy-2'); fs.mkdirSync(userData, { recursive: true }); app.setPath('userData', userData);
  const key = await new KeyManager(userData).getOrCreateOsKey();
  const profiles = new ProfileManager(userData); profiles.createProfile('Ścieżka PIT — test'); const profile = profiles.activeProfile();
  const backups = new BackupService(profile.dbPath, profile.backupDir, key, path.join(root, 'prisma/migrations'));
  fs.copyFileSync(backups.createDemoBackup().path, profile.dbPath);
  require(path.join(root, 'out/main/index.js'));
  let win;
  for (let i=0;i<150;i++){win=BrowserWindow.getAllWindows()[0];if(win&&!win.webContents.isLoading())break;await wait(100);}
  assert.ok(win); win.webContents.setBackgroundThrottling(false);
  const run = code => win.webContents.executeJavaScript(code);
  const until = async text => { for(let i=0;i<80;i++){if(await run(`document.body.innerText.includes(${JSON.stringify(text)})`))return;await wait(100);}throw Error('Brak tekstu: '+text); };
  const click = async text => { await run(`(()=>{const e=[...document.querySelectorAll('button,[role=button]')].find(e=>e.innerText.trim()===${JSON.stringify(text)}||e.getAttribute('aria-label')===${JSON.stringify(text)});if(!e)throw Error('Brak przycisku '+${JSON.stringify(text)});e.click()})()`);await wait(150); };
  const field = async(label,value) => { await run(`(()=>{const l=[...document.querySelectorAll('label')].find(l=>l.textContent===${JSON.stringify(label)}),e=l&&document.getElementById(l.htmlFor);if(!e)throw Error('Brak pola');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,${JSON.stringify(value)});e.dispatchEvent(new Event('input',{bubbles:true}));})()`);await wait(80); };
  const check = async prefix => { await run(`(()=>{const l=[...document.querySelectorAll('label')].find(e=>e.innerText.startsWith(${JSON.stringify(prefix)}));if(!l)throw Error('Brak wyboru');l.querySelector('input').click()})()`);await wait(100); };
  const record = async (name, extra={}) => {
    const s=await run(`({width:innerWidth,documentWidth:document.documentElement.scrollWidth,nodeAccess:typeof process,text:(document.querySelector('[data-tax-advisor]')||document.querySelector('[data-tax-advisor-home]')||document.querySelector('[data-year-summary]'))?.innerText})`);
    assert.ok(s.documentWidth<=s.width,'Poziome wypchnięcie strony: '+name); assert.equal(s.nodeAccess,'undefined'); states.push({name,...extra,...s}); report();
  };
  const choose = async (label, option) => {
    await run(`(()=>{const l=[...document.querySelectorAll('label')].find(e=>e.textContent===${JSON.stringify(label)});const e=l && document.getElementById(l.htmlFor);if(!e)throw Error('Brak select '+${JSON.stringify(label)});e.dispatchEvent(new MouseEvent('mousedown',{bubbles:true,button:0}))})()`); await wait(180);
    await run(`(()=>{const e=[...document.querySelectorAll('[role=option]')].find(e=>e.innerText.trim()===${JSON.stringify(option)});if(!e)throw Error('Brak opcji '+${JSON.stringify(option)});e.click()})()`); await wait(150);
  };
  const closed = async () => { for (let i=0;i<60;i++){if(!await run(`!!document.querySelector('[role=dialog]')`))return;await wait(100);}throw Error('Dialog nie został zamknięty: '+await run("document.querySelector('[role=dialog]')?.innerText.slice(-500)+' | values: '+[...document.querySelectorAll('[role=dialog] input')].map(i=>i.value).join(',')")); };
  await wait(1000); await run(`[...document.querySelectorAll('button')].find(e=>e.innerText.trim()==='Pomiń tutorial')?.click()`);
  // Doradca podatkowy: pulpit → 6 kroków → podsumowanie roku (makiety „Doradca podatkowy”).
  const snap = async name => { const [w,h]=win.getContentSize(); win.setContentSize(w+1,h); await wait(250); win.setContentSize(w,h); await wait(450); fs.writeFileSync(path.join(dir,name),(await win.webContents.capturePage()).toPNG()); };
  const text = sel => run(`(document.querySelector(${JSON.stringify(sel)})?.innerText||'').replace(/[\\s\\u00a0\\u202f]/g,'')`);
  const aria = async (label, value) => { await run(`(()=>{const e=document.querySelector('input[aria-label="${label}"]');if(!e)throw Error('Brak pola '+${JSON.stringify(label)});Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,${JSON.stringify(value)});e.dispatchEvent(new Event('input',{bubbles:true}));})()`); await wait(150); };
  const dialogDigits = async () => (await run("document.querySelector('[role=dialog]').innerText")).replace(/[\s  ]/g, '');
  await until('Podatki i finansowanie'); await click('Podatki i finansowanie'); await until('Przegląd roku'); await click('Rozliczenie PIT'); await until('Twój rok podatkowy');
  assert.ok(await run(`!!document.querySelector('[data-tax-advisor-home]')`), 'Pulpit doradcy');
  await click('Kontynuuj: krok 1 z 6'); await until('Ty i rodzina');
  await field('Twoje imię','Anna testowa'); await field('Data urodzenia','1985-01-01'); await choose('Gdzie rozliczasz podatki?','Polska'); await field('Ile masz dzieci?','3');
  await click('Zapisz'); await until('Dzieci: 3');
  checks.push('Krok 1: dane osoby i liczba dzieci zapisują się; ulga na dzieci widoczna');
  await click('Dalej: praca i wynagrodzenia'); await until('Praca i wynagrodzenia'); await until('Dodaj PIT-11');
  await click('Dodaj PIT-11'); await until('Płatnik (pracodawca, zleceniodawca)');
  await field('Płatnik (pracodawca, zleceniodawca)','Firma testowa'); await field('Przychód (PLN)','17000'); await field('Koszty uzyskania przychodu (PLN)','250'); await field('Składki na ubezpieczenia społeczne (PLN)','2000'); await field('Pobrana zaliczka na podatek (PLN)','1200');
  await click('Zapisz PIT-11'); await closed(); await until('PIT-11 · Firma testowa');
  checks.push('Krok 2: PIT-11 zapisuje się jako jeden roczny wpis');
  await click('Pensje brutto z miesięcy'); await until('Szybkie wypełnienie');
  await field('Pracodawca','Firma prognoza'); await field('Ta sama pensja brutto (PLN)','10000'); await click('Wpisz do grudnia'); await until('Rok razem');
  { const d = await dialogDigits(); assert.ok(d.includes('8460,00'), 'Zaliczki 8 460 zł dla 10 000 zł brutto z PIT-2'); assert.ok(d.includes('120000,00'), 'Przychód 120 000 zł'); }
  await snap('prognoza-miesiace.png');
  await click('Zapisz prognozę'); await closed(); await until('Prognoza z pensji · Firma prognoza');
  await click('Popraw miesiące'); await until('Popraw prognozę');
  await aria('Premia brutto — Grudzień','5000'); await wait(300);
  { const d = await dialogDigits(); assert.ok(d.includes('125000,00'), 'Po dodaniu premii przychód 125 000 zł'); }
  await click('Zapisz poprawki'); await closed(); await until('brutto 125');
  await click('Popraw miesiące'); await until('Popraw prognozę'); await click('Usuń prognozę'); await closed();
  for (let i=0;i<40&&await run(`document.body.innerText.includes('Prognoza z pensji · Firma prognoza')`);i++) await wait(100);
  assert.ok(!await run(`document.body.innerText.includes('Prognoza z pensji · Firma prognoza')`), 'Prognozę można usunąć');
  checks.push('Krok 2: prognoza z miesięcy — zapis, poprawa (premia w grudniu → 125 000 zł) i usunięcie');
  await click('Z wpływów na konto'); await until('Wynagrodzenie z wpływów na konto'); await snap('wplywy-na-konto.png'); await click('Anuluj'); await closed();
  await check('To wszystkie miejsca pracy'); await wait(500);
  await click('Dalej: ulgi i odliczenia'); await until('Ulgi i odliczenia'); await until('Ulga dla młodych: nie dotyczy');
  await check('Rozliczam się według skali'); for (let i=0;i<50&&!(await text('[data-live-panel]')).includes('+4550,00');i++) await wait(100);
  assert.ok((await text('[data-live-panel]')).includes('+4550,00'), 'Panel „Twój podatek teraz”: zwrot 4 550 zł (zaliczka 1 200 zł + niewykorzystana ulga na 3 dzieci do wysokości składek)');
  checks.push('Krok 3: po potwierdzeniu zakresu panel na żywo pokazuje zwrot 4 550 zł (z niewykorzystaną ulgą na dzieci)');
  // Zlecenie: brak „Potwierdź, że zlecenia…” ma pole naprawy przy samym komunikacie.
  await run(`[...document.querySelector('[aria-label="Kroki doradcy"]').querySelectorAll('button')].find(b=>b.innerText.trim().endsWith("Praca i wynagrodzenia")).click()`); await wait(300); await until('Pensje brutto z miesięcy');
  await click('Pensje brutto z miesięcy'); await until('Szybkie wypełnienie');
  await choose('Rodzaj umowy','Umowa zlecenia'); await field('Zleceniodawca','Zlecenie test'); await field('Ta sama pensja brutto (PLN)','2000'); await click('Wpisz do grudnia'); await until('Rok razem');
  await click('Zapisz prognozę'); await closed(); await until('Prognoza z pensji · Zlecenie test');
  await run(`[...document.querySelector('[aria-label="Kroki doradcy"]').querySelectorAll('button')].find(b=>b.innerText.trim().endsWith("Ulgi i odliczenia")).click()`); await wait(300); await until('Potwierdź, że zlecenia są rozliczane według skali');
  assert.ok(await run(`!!document.querySelector('[data-pit-fixes] input[type=checkbox]')`), 'Brak zleceń ma pole naprawy');
  await check('Moje umowy zlecenia są rozliczane według skali');
  for (let i=0;i<60&&await run(`document.body.innerText.includes('Potwierdź, że zlecenia są rozliczane według skali')`);i++) await wait(100);
  assert.ok(!await run(`document.body.innerText.includes('Potwierdź, że zlecenia są rozliczane według skali')`), 'Po zaznaczeniu brak znika');
  checks.push('Krok 3: brak przy zleceniach naprawiany polem przy komunikacie — wynik wraca');
  await run(`[...document.querySelector('[aria-label="Kroki doradcy"]').querySelectorAll('button')].find(b=>b.innerText.trim().endsWith("Praca i wynagrodzenia")).click()`); await wait(300); await until('Prognoza z pensji · Zlecenie test');
  await click('Popraw miesiące'); await until('Popraw prognozę'); await click('Usuń prognozę'); await closed();
  for (let i=0;i<40&&await run(`document.body.innerText.includes('Prognoza z pensji · Zlecenie test')`);i++) await wait(100);
  await run(`[...document.querySelector('[aria-label="Kroki doradcy"]').querySelectorAll('button')].find(b=>b.innerText.trim().endsWith("Ulgi i odliczenia")).click()`); await wait(300); await until('Ulgi i odliczenia');
  await click('Dalej: IKE, IKZE, PPK'); await until('wpłaty i limity');
  await click('Dalej: inwestycje (PIT-38)'); await until('podatek od zysków');
  await click('Dalej: decyzje: co jeśli'); await until('Decyzje: co jeśli');
  await click('Zobacz podsumowanie roku'); await until('Podsumowanie roku 2026');
  { const t = await text('[data-year-summary]'); assert.ok(t.includes('17000,00') && t.includes('4550,00'), 'Podsumowanie: brutto 17 000 i zwrot 4 550 zł'); }
  checks.push('Podsumowanie roku: tabela PIT-37, netto, terminy, dokumenty');
  { const wide = await run(`[...document.querySelectorAll('[data-year-summary] table')].filter(t => { let p = t.parentElement; while (p && !p.classList.contains('MuiCard-root')) { if (getComputedStyle(p).overflowX === 'auto') return false; p = p.parentElement; } return p && t.getBoundingClientRect().right > p.getBoundingClientRect().right + 1; }).map(t => t.innerText.slice(0, 60))`);
    assert.deepEqual(wide, [], 'Podsumowanie: tabele mieszczą się w kartach'); checks.push('Podsumowanie roku: tabele mieszczą się w kartach'); }
  { const bad = await run(`[...document.querySelectorAll('[data-pit38-table] tr')].map(tr => { const card = tr.closest('[data-pit38-summary]').getBoundingClientRect(); const cell = tr.lastElementChild.getBoundingClientRect(); const v = tr.lastElementChild.innerText.trim(); return !v || cell.right > card.right + 1 ? tr.innerText : null; }).filter(Boolean)`);
    assert.deepEqual(bad, [], 'PIT-38 w podsumowaniu: kwoty widoczne w karcie'); checks.push(`Podsumowanie roku: kwoty PIT-38 widoczne (${await run("document.querySelectorAll('[data-pit38-table] tr').length")} wierszy)`); }
  await click('← Pulpit podatkowy'); await until('Twój rok podatkowy');
  assert.ok((await text('[data-year-result]')).includes('+4550,00'), 'Pulpit: zwrot 4 550 zł');
  checks.push('Pulpit doradcy: wynik roku i lista kroków');
  // Spójność: ta sama kwota zwrotu, PIT-38 i bilansu na pulpicie, w panelu „Twój podatek teraz” i w podsumowaniu.
  const amounts = t => (t.match(/[+\u2212-]?\d+,\d{2}/g) || []).map(x => x.replace('\u2212', '-'));
  const home = amounts(await text('[data-year-result]'));
  await run(`[...document.querySelectorAll('button')].find(b=>/^Kontynuuj/.test(b.innerText.trim())).click()`); await until('Krok ');
  const live = amounts(await text('[data-live-panel]'));
  await run(`[...document.querySelector('[aria-label="Kroki doradcy"]').querySelectorAll('button')].find(b=>b.innerText.trim()==='Podsumowanie roku').click()`); await until('Podsumowanie roku 2026');
  const summary = amounts(await text('[data-year-summary]'));
  const table = await text('[data-pit37-table]');
  assert.equal(home[0], live[0], 'PIT-37: pulpit = panel (' + home[0] + ' / ' + live[0] + ')');
  assert.equal(home[home.length - 1], live[live.length - 1], 'Bilans: pulpit = panel');
  assert.ok(summary.includes(home[0]), 'PIT-37: pulpit = nagłówek podsumowania');
  assert.ok(table.includes(home[0].replace(/^[+-]/, '')), 'PIT-37: pulpit = tabela zeznania');
  await click('← Pulpit podatkowy'); await until('Twój rok podatkowy');
  checks.push('Spójność: zwrot PIT-37 i bilans identyczne na pulpicie, w panelu na żywo, w podsumowaniu i w tabeli zeznania (' + home[0] + ' zł)');
  win.webContents.debugger.attach('1.3');
  for(const mode of ['dark','light']) {
    await run(`document.querySelector('[aria-label="Menu profilu"]').click()`);await wait(100);
    await run(`(()=>{const e=[...document.querySelectorAll('[role=menuitem]')].find(e=>e.innerText.trim()===${JSON.stringify(mode==='light'?'Włącz motyw jasny':'Włącz motyw ciemny')});if(e)e.click();document.querySelector('[role=menu]')?.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));})()`);await wait(150);
    for(const width of [1024,1280,1920]) {
      await win.webContents.debugger.sendCommand('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:false});
      await until('Twój rok podatkowy'); await record('Pulpit doradcy',{mode,width});
      if (width===1280) await snap(`doradca-pulpit-${mode}.png`);
      await run(`[...document.querySelectorAll('button')].find(b=>/^Kontynuuj/.test(b.innerText.trim())).click()`); await wait(200);
      await until('Krok ');
      for (let index=1; index<=6; index++) {
        await run(`[...document.querySelector('[aria-label="Kroki doradcy"]').querySelectorAll('button')].find(b=>b.innerText.trim().endsWith(${JSON.stringify(['','Ty i rodzina','Praca i wynagrodzenia','Ulgi i odliczenia','IKE, IKZE, PPK','Inwestycje (PIT-38)','Decyzje: co jeśli'][index])})).click()`); await wait(350);
        await until(`Krok ${index} z 6`); await record(`Doradca krok ${index}`,{mode,width});
        if (width===1280) await snap(`doradca-krok${index}-${mode}.png`);
      }
      await click('Zobacz podsumowanie roku'); await until('Podsumowanie roku 2026'); await record('Podsumowanie roku',{mode,width});
      if (width===1280) await snap(`doradca-podsumowanie-${mode}.png`);
      await click('← Pulpit podatkowy'); await until('Twój rok podatkowy');
    }
  }
  checks.push('Pulpit, 6 kroków i podsumowanie mieszczą się w 1024/1280/1920 w obu motywach');
  // Osoba przed 26. urodzinami: ulga dla młodych liczona automatycznie w kroku 3.
  await win.webContents.debugger.sendCommand('Emulation.setDeviceMetricsOverride',{width:1280,height:900,deviceScaleFactor:1,mobile:false});
  await run(`[...document.querySelectorAll('button')].find(b=>/^Kontynuuj/.test(b.innerText.trim())).click()`); await wait(200);
  await until('Krok '); await run(`[...document.querySelector('[aria-label="Kroki doradcy"]').querySelectorAll('button')].find(b=>b.innerText.trim().endsWith('Ty i rodzina')).click()`); await until('Ty i rodzina');
  await field('Data urodzenia','2001-03-01'); await click('Zapisz'); await until('ulga dla młodych do');
  await run(`[...document.querySelector('[aria-label="Kroki doradcy"]').querySelectorAll('button')].find(b=>b.innerText.trim().endsWith('Ulgi i odliczenia')).click()`); await until('Ulga dla młodych — liczona automatycznie');
  assert.ok((await text('[data-youth="auto"]')).includes('17000,00'), 'Ulga dla młodych: zwolnione 17 000 zł');
  await snap('doradca-mlodzi.png');
  checks.push('Osoba przed 26 r.ż.: ulga dla młodych liczona automatycznie (17 000 zł zwolnione)');
  const Database=require(path.join(root,'node_modules/better-sqlite3-multiple-ciphers')),db=new Database(profile.dbPath,{readonly:true});
  try {db.pragma("cipher='sqlcipher'");db.pragma(`key='${key}'`);const rows=db.prepare('SELECT revenueMinor, advancesMinor, receivedOn, note, evidence FROM TaxIncomeEntry').all();assert.equal(rows.length,1);assert.equal(rows[0].revenueMinor,1700000);assert.equal(rows[0].advancesMinor,120000);const today=new Date().toISOString().slice(0,10);assert.ok(rows[0].receivedOn.startsWith('2026-')&&rows[0].receivedOn<=today,'Data wpisu w roku i nie z przyszłości: '+rows[0].receivedOn);assert.ok(rows[0].note.startsWith('PIT-11'));assert.equal(rows[0].evidence,'DOCUMENT');const state=JSON.parse(db.prepare("SELECT value FROM AppSetting WHERE key='tax_setup_v1_2026'").get().value);assert.equal(state.childrenCount,3);}
  finally{db.close();}
  checks.push('W bazie jeden wpis PIT-11 (z dokumentu, data nie z przyszłości), bez multiplikowania przychodów; liczba dzieci zapisana');
  // OKI: karta szacunku musi być dostępna z doradcy (po przebudowie doradcy przestała być gdziekolwiek pokazywana).
  const steps = async name => { await run(`[...document.querySelectorAll('button')].find(b=>/^Kontynuuj/.test(b.innerText.trim())).click()`); await until('Krok '); await run(`[...document.querySelector('[aria-label="Kroki doradcy"]').querySelectorAll('button')].find(b=>b.innerText.trim().endsWith(${JSON.stringify(name)})).click()`); await until('wpłaty i limity'); };
  const reopen = async () => { win.webContents.reload(); await until('Podatki i finansowanie'); await click('Podatki i finansowanie'); await until('Przegląd roku'); await click('Rozliczenie PIT'); await until('Twój rok podatkowy'); };
  { const live=new Database(profile.dbPath);
    try { live.pragma("cipher='sqlcipher'"); live.pragma(`key='${key}'`); const person=live.prepare('SELECT id FROM TaxPerson').get(), broker=live.prepare("SELECT accountId FROM Position WHERE status='OPEN' LIMIT 1").get();
      live.prepare("INSERT INTO TaxAccountMetadata (accountId, ownerId, taxTreatment, updatedAt) VALUES (?, ?, 'OKI', ?) ON CONFLICT(accountId) DO UPDATE SET ownerId=excluded.ownerId, taxTreatment='OKI'").run(broker.accountId, person.id, new Date().toISOString()); }
    finally { live.close(); } }
  await reopen(); await steps('IKE, IKZE, PPK'); await until('OKI — podatek od wartości aktywów za 2027 r.');
  assert.ok((await text('[data-oki-estimate]')).includes('(0,85%)'), 'OKI: stawka 2027 z ustawy');
  assert.ok(!await run(`!!document.querySelector('[data-oki-year-params]')`), 'OKI 2027: nie ma czego uzupełniać');
  for (const width of [1024,1280,1920]) { await win.webContents.debugger.sendCommand('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:false}); await wait(250); await record('OKI 2027',{width});
    assert.deepEqual(await run(`[...document.querySelectorAll('[data-oki-estimate] .MuiCard-root, [data-oki-estimate] .MuiTypography-root')].filter(e=>e.scrollWidth>e.clientWidth+1&&e.clientWidth>0&&getComputedStyle(e).display!=='inline').map(e=>e.innerText.slice(0,40))`), [], 'OKI: kwoty mieszczą się w kafelkach'); }
  await win.webContents.debugger.sendCommand('Emulation.setDeviceMetricsOverride',{width:1280,height:900,deviceScaleFactor:1,mobile:false});
  await run("document.querySelector('[data-oki-estimate]').scrollIntoView()"); await wait(300); await snap('doradca-oki-2027.png');
  await run("document.querySelector('[data-oki-estimate] ul').scrollIntoView()"); await snap('doradca-oki-aktywa.png');
  checks.push('Krok 4: karta OKI za 2027 r. ze stawką 0,85% widoczna i mieści się w 1024/1280/1920');
  report();clearTimeout(timeout);app.exit(errors.length?1:0);
}).catch(error=>{errors.push(error.stack);report();clearTimeout(timeout);app.exit(1);});
