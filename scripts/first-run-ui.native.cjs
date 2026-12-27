// Pierwsze uruchomienie na czystej instalacji: ukryte okno Electron, pusty katalog danych, wymyślone dane.
// Przechodzi wszystkie miejsca, w których coś się zakłada: profil i konto w kreatorze, import w kreatorze,
// kolejny profil, konto i hasło w Ustawieniach. Każdy krok najpierw z błędnymi, potem z poprawnymi danymi.
// Uruchomienie: npm run build && npm run test:first-run-ui
const { app, BrowserWindow } = require('electron');
app.disableHardwareAcceleration();
const fs = require('node:fs'), path = require('node:path');
const root = process.env.RELEASE_SAFETY_ROOT, dir = process.env.RELEASE_SAFETY_DIR;
if (!root || !dir) throw Error('Uruchom npm run test:first-run-ui.');
const errors = [], checks = [], states = [];
const report = (passed = false) => fs.writeFileSync(path.join(dir, 'result.json'), JSON.stringify({ passed, states, checks, errors }, null, 2));
const finish = (passed) => { report(passed); app.exit(passed ? 0 : 1); };
process.on('uncaughtException', (error) => { errors.push(error.stack); finish(false); });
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
setTimeout(() => { errors.push('Przekroczony czas testu'); finish(false); }, 150000);

const BANK_CSV = [
  '"Data operacji","Data waluty","Typ transakcji","Kwota","Waluta","Saldo po transakcji","Opis transakcji"',
  '"2026-10-05","2026-10-05","Płatność kartą","-45.20","PLN","1954.80","Tytuł: Zakupy spożywcze"',
  '"2026-10-01","2026-10-01","Przelew na konto","2000.00","PLN","2000.00","Tytuł: Wynagrodzenie demo"'
].join('\n');

app.whenReady().then(async () => {
  require(path.join(root, 'out/main/index.js'));
  let win;
  for (let i = 0; i < 200; i++) { win = BrowserWindow.getAllWindows()[0]; if (win && !win.webContents.isLoading()) break; await wait(100); }
  if (!win) throw Error('Brak okna aplikacji');
  win.webContents.setBackgroundThrottling(false);
  const run = (code) => win.webContents.executeJavaScript(code);
  const check = (name, ok, detail = '') => { checks.push(`${ok ? 'OK' : 'BŁĄD'} ${name}${ok || !detail ? '' : ': ' + detail}`); if (!ok) errors.push(`${name}: ${detail}`); };
  const until = async (code, label) => { for (let i = 0; i < 80; i++) { if (await run(code)) return true; await wait(100); } check('doczekano: ' + label, false, (await run('document.body.innerText')).slice(-400)); return false; };
  const shot = async (name) => { await wait(400); fs.writeFileSync(path.join(dir, name + '.png'), (await win.webContents.capturePage()).toPNG()); };
  const scope = `(document.querySelector('[role=dialog]') ?? document)`;
  const button = (label) => `[...${scope}.querySelectorAll('button,[role=tab]')].find(e=>(e.getAttribute('aria-label')||e.innerText).trim()===${JSON.stringify(label)})`;
  const click = async (label) => { await run(`(()=>{const b=${button(label)};if(!b)throw Error('Brak przycisku '+${JSON.stringify(label)});b.click()})()`); await wait(300); };
  const disabled = (label) => run(`${button(label)}.disabled`);
  const field = (label) => `(()=>{const l=[...${scope}.querySelectorAll('label')].find(l=>l.innerText.replace(' *','').trim()===${JSON.stringify(label)});return l&&document.getElementById(l.htmlFor)})()`;
  const fill = async (label, value) => { await run(`(()=>{const i=${field(label)};if(!i)throw Error('Brak pola '+${JSON.stringify(label)});Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(i,${JSON.stringify(value)});i.dispatchEvent(new Event('input',{bubbles:true}))})()`); await wait(80); };
  const choose = async (label, option) => {
    await run(`(()=>{const l=[...${scope}.querySelectorAll('label')].find(l=>l.innerText.trim()===${JSON.stringify(label)});const s=l.parentElement.querySelector('[role=combobox]');s.dispatchEvent(new MouseEvent('mousedown',{bubbles:true,button:0}))})()`);
    await until(`!!document.querySelector('[role=option]')`, 'lista ' + label);
    const options = await run(`[...document.querySelectorAll('[role=option]')].map(o=>o.innerText.trim())`);
    await run(`[...document.querySelectorAll('[role=option]')].find(o=>o.innerText.trim()===${JSON.stringify(option)})?.click()`); await wait(350);
    return options;
  };
  const alerts = () => run(`[...${scope}.querySelectorAll('[role=alert]')].map(a=>a.innerText.trim()).join(' | ')`);
  const heading = () => run(`document.querySelector('[role=dialog] h2')?.innerText ?? ''`);
  const step = async (n) => until(`(document.querySelector('[role=dialog] h2')?.innerText ?? '').includes('krok ${n} z 4')`, 'krok ' + n);
  // Komunikat ma być zdaniem po polsku, a nie surowym zapisem walidatora.
  const readable = (text, pattern) => pattern.test(text) && !/[{}[\]]|too_|invalid_|Expected/.test(text);
  const reload = async () => { win.webContents.reload(); await wait(700); await until(`!!document.querySelector('#root')?.children.length`, 'przeładowanie'); await wait(900); };
  const api = (pathName, input, kind = 'mutation') => run(`new Promise((resolve)=>{const id=Math.floor(Math.random()*1e9);window.electronTRPC.onMessage((m)=>{if(m.id===id)resolve(m.error?{error:m.error.message}:{data:m.result?.data})});window.electronTRPC.sendMessage({method:'request',operation:{id,type:${JSON.stringify(kind)},path:${JSON.stringify(pathName)},input:${JSON.stringify(input ?? null)}??undefined,context:{}}})})`);

  // 1. Kreator, krok 1: profil
  await step(1); await shot('1-profil');
  check('kreator: puste pole blokuje przycisk', await disabled('Utwórz profil i przejdź dalej'));
  await fill('Nazwa profilu', '    ');
  check('kreator: same spacje blokują przycisk', await disabled('Utwórz profil i przejdź dalej'));
  await fill('Nazwa profilu', 'x'.repeat(120)); await click('Utwórz profil i przejdź dalej'); await wait(500);
  check('kreator: za długa nazwa profilu', (await heading()).includes('krok 1') && readable(await alerts(), /80/), await alerts());
  await shot('1-profil-za-dlugi');
  await fill('Nazwa profilu', '  Żaneta Próbna  '); await click('Utwórz profil i przejdź dalej');
  await step(2);
  const created = (await api('system.profiles', undefined, 'query')).data;
  check('kreator: profil zapisany raz, bez spacji', created?.profiles.length === 1 && created.profiles[0].name === 'Żaneta Próbna', JSON.stringify(created?.profiles.map((p) => p.name)));
  const location = (await api('system.databaseLocation', undefined, 'query')).data;
  check('kreator: profil widoczny od razu w położeniu danych', location?.profileName === 'Żaneta Próbna', JSON.stringify(location?.profileName));

  // 2. Kreator, krok 2: konto
  await shot('2-konto');
  check('kreator: brak instytucji blokuje przycisk', await disabled('Utwórz konto i przejdź dalej'));
  await fill('Nazwa konta', '   '); await fill('Instytucja finansowa', 'Bank Demo');
  check('kreator: brak nazwy konta blokuje przycisk', await disabled('Utwórz konto i przejdź dalej'));
  await fill('Nazwa konta', 'K'.repeat(200)); await click('Utwórz konto i przejdź dalej'); await wait(500);
  check('kreator: za długa nazwa konta', (await heading()).includes('krok 2') && readable(await alerts(), /80/), await alerts());
  if ((await heading()).includes('krok 2')) {
    await choose('Typ konta', 'Inwestycyjne');
    const kinds = await choose('Rodzaj rachunku inwestycyjnego', 'IKE');
    check('kreator: lista rachunków zawiera PPK', kinds.includes('PPK'), kinds.join(', '));
    await choose('Typ konta', 'Konto osobiste');
    await fill('Nazwa konta', '  Konto demo '); await click('Utwórz konto i przejdź dalej');
  }
  await step(3); await shot('3-import');
  const accounts = (await api('banking.listAccounts', undefined, 'query')).data;
  check('kreator: jedno konto płatnicze', accounts?.length === 1 && accounts[0].name === 'Konto demo' && accounts[0].type === 'CHECKING' && accounts[0].institution === 'Bank Demo', JSON.stringify(accounts?.map((a) => [a.name.slice(0, 20), a.type, a.institution])));

  // 3. Zamknięcie programu w trakcie: kreator wraca do przerwanego kroku.
  await reload();
  check('kreator: po ponownym uruchomieniu wraca do kroku 3', (await heading()).includes('krok 3'), (await heading()) || 'kreator się nie pokazał');
  if (await heading()) await click('Przejdź do importu');

  // 4. Import wyciągu z kreatora: najpierw zły plik, potem dobry.
  await until(`${button('Importuj wyciąg')} && !${button('Importuj wyciąg')}.disabled`, 'konto wybrane do importu');
  await click('Importuj wyciąg');
  await until(`!!document.querySelector('input[type=file]')`, 'panel importu');
  await choose('Bank / parser', 'PKO_BP');
  const importFile = async (name, text) => { await run(`(()=>{const i=document.querySelector('input[type=file]');const d=new DataTransfer();d.items.add(new File([${JSON.stringify(text)}],${JSON.stringify(name)},{type:'text/csv'}));i.files=d.files;i.dispatchEvent(new Event('change',{bubbles:true}))})()`); await wait(1000); };
  await importFile('pusty.csv', '');
  const emptyFile = await run(`document.body.innerText`);
  check('import: pusty plik daje zrozumiały komunikat i nie da się go zatwierdzić', await disabled('Importuj').catch(() => true) && !/undefined|TypeError|Cannot read/.test(emptyFile), await alerts());
  states.push({ pustyPlik: await alerts() }); await shot('4-import-pusty');
  await importFile('wyciag-demo.csv', BANK_CSV); await shot('4-import-podglad');
  states.push({ podglad: (await alerts()).slice(0, 600) });
  await click('Importuj');
  await step(4); await shot('5-kategorie');
  const imported = (await api('banking.listTransactions', {}, 'query')).data;
  check('import: dwie transakcje', (imported?.items ?? imported?.transactions ?? imported)?.length === 2, JSON.stringify(imported).slice(0, 200));
  await click('Zakończ i sprawdź kategorie');
  await until(`location.hash === '#/ustawienia/kategorie'`, 'przejście do kategorii');
  await reload();
  check('kreator: po zakończeniu już się nie pokazuje', !(await heading()), await heading());

  // 5. Kolejne konta w Ustawieniach
  await run(`location.hash = '#/ustawienia/konta'`); await until(`!!${button('Dodaj konto')}`, 'formularz konta'); await wait(500);
  check('ustawienia: konto bez instytucji blokuje przycisk', await disabled('Dodaj konto'));
  await fill('Nazwa konta', 'M'.repeat(90)); await fill('Instytucja finansowa', 'Dom Maklerski Demo'); await click('Dodaj konto'); await wait(500);
  check('ustawienia: za długa nazwa konta', readable(await alerts(), /80/), await alerts());
  await fill('Nazwa konta', 'Maklerskie demo'); await choose('Typ konta', 'Inwestycyjne'); await choose('Rodzaj podatkowy', 'IKZE');
  await click('Dodaj konto'); await wait(900); await shot('6-konta');
  const all = (await api('banking.listAccounts', undefined, 'query')).data ?? [];
  check('ustawienia: rachunek maklerski IKZE dodany raz', all.length === 2 && all.some((a) => a.type === 'INVESTMENT' && a.taxTreatment === 'IKZE'), JSON.stringify(all.map((a) => [a.name.slice(0, 20), a.type, a.taxTreatment])));

  // 6. Hasło profilu
  await run(`location.hash = '#/ustawienia/profile'`); await until(`!!${button('Hasło profilu')}`, 'lista profili');
  await click('Hasło profilu');
  await fill('Nowe hasło', 'abc'); await fill('Powtórz hasło', 'abc');
  check('hasło: krótsze niż 6 znaków blokuje przycisk', await disabled('Zapisz hasło'));
  await fill('Nowe hasło', 'demo-haslo'); await fill('Powtórz hasło', 'inne-haslo');
  check('hasło: różne wpisy blokują przycisk', await disabled('Zapisz hasło'));
  await fill('Nowe hasło', '       '); await fill('Powtórz hasło', '       ');
  check('hasło: same spacje blokują przycisk', await disabled('Zapisz hasło'));
  check('hasło: same spacje odrzuca też program', /spacji/.test((await api('system.setAppPassword', { password: '       ' })).error ?? ''), 'przyjęto hasło ze spacji');
  await fill('Nowe hasło', 'demo-haslo'); await fill('Powtórz hasło', 'demo-haslo'); await click('Zapisz hasło'); await wait(900);
  check('hasło: zapisane', /zostało zapisane/.test(await alerts()), await alerts()); await shot('7-haslo');
  await reload(); await shot('8-blokada');
  check('blokada: dane schowane przed podaniem hasła', await run(`!!document.querySelector('input[type=password]') && !document.querySelector('nav')`));
  await fill('Hasło', 'zle-haslo'); await click('Odblokuj'); await wait(900);
  check('blokada: złe hasło', /Niepoprawne hasło/.test(await alerts()), await alerts());
  await fill('Hasło', 'demo-haslo'); await click('Odblokuj');
  await until(`!!${button('Hasło profilu')}`, 'odblokowanie');

  // 7. Drugi profil
  await fill('Nazwa profilu', '   '); check('profil: same spacje blokują przycisk', await disabled('Dodaj profil'));
  await fill('Nazwa profilu', 'żaneta próbna'); await click('Dodaj profil'); await wait(500);
  check('profil: taka sama nazwa odrzucona', /już istnieje/.test(await alerts()), await alerts());
  await fill('Nazwa profilu', 'Drugi profil'); await click('Dodaj profil'); await wait(700); await shot('9-profile');
  const list = (await api('system.profiles', undefined, 'query')).data?.profiles ?? [];
  check('profil: drugi dodany raz', list.length === 2, JSON.stringify(list.map((p) => p.name)));
  const second = list.find((p) => p.name === 'Drugi profil');
  if (second) {
    await run(`[...document.querySelectorAll('button')].filter(b=>b.getAttribute('aria-label')==='Przełącz').find(b=>!b.disabled).click()`);
    await wait(2500); await step(2); await shot('10-drugi-profil');
    check('drugi profil: pusty, bez danych pierwszego', ((await api('banking.listAccounts', undefined, 'query')).data ?? []).length === 0);
    check('drugi profil: bez hasła pierwszego', (await api('system.securityStatus', undefined, 'query')).data?.passwordEnabled === false);
    await click('Pomiń tutorial'); await reload();
    check('drugi profil: pominięty kreator nie wraca', !(await heading()), await heading());
  }
  finish(errors.length === 0);
}).catch((error) => { errors.push(error.stack || String(error)); finish(false); });
