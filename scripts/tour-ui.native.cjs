// Samouczek „co gdzie jest”: ukryte okno Electron, pusty katalog danych, wymyślony profil.
// Przechodzi z kreatora przez wszystkie kroki w trzech rozmiarach okna i sprawdza, że każdy krok podświetla
// prawdziwy element, dymek mieści się w oknie i go nie zasłania, a samouczek nie zmienia danych.
// Uruchomienie: npm run build && npm run test:tour-ui
const { app, BrowserWindow } = require('electron');
app.disableHardwareAcceleration();
const fs = require('node:fs'), path = require('node:path');
const root = process.env.RELEASE_SAFETY_ROOT, dir = process.env.RELEASE_SAFETY_DIR;
if (!root || !dir) throw Error('Uruchom npm run test:tour-ui.');
const errors = [], checks = [], states = [];
const finish = () => { const passed = errors.length === 0; fs.writeFileSync(path.join(dir, 'result.json'), JSON.stringify({ passed, states, checks, errors }, null, 2)); app.exit(passed ? 0 : 1); };
process.on('uncaughtException', (error) => { errors.push(error.stack); finish(); });
delete process.env.ELECTRON_RENDERER_URL;
const originalGetPath = app.getPath.bind(app);
app.getPath = (name) => name === 'appData' ? dir : originalGetPath(name);
app.getAppPath = () => root;
BrowserWindow.prototype.show = function () {};
app.on('web-contents-created', (_, contents) => {
  contents.on('console-message', (_event, level, message) => { if (level >= 3) errors.push('console: ' + message); });
});
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
setTimeout(() => { errors.push('Przekroczony czas testu'); finish(); }, 200000);

const stepsFile = path.join(dir, 'tourSteps.cjs');
require('esbuild').buildSync({ entryPoints: [path.join(root, 'src/renderer/src/shell/tour/tourSteps.ts')], outfile: stepsFile, bundle: true, platform: 'node', format: 'cjs', jsx: 'automatic', alias: { '@shared': path.join(root, 'src/shared') } });
const { TOUR_STEPS, TOUR_CHAPTERS } = require(stepsFile);
// Cofnij pojawia się dopiero po pierwszej operacji, a tutaj nic jeszcze nie zaimportowano ani nie usunięto.
const NOT_YET = ['undo'];
// Elementy menu bocznego i górnego paska, których w wąskim oknie nie ma (opisuje je dopisek w dymku).
const WIDE_ONLY = /^(nav|nav-\d+|refresh|profile-menu|sidebar-toggle|settings|undo)$/;

app.whenReady().then(async () => {
  require(path.join(root, 'out/main/index.js'));
  let win;
  for (let i = 0; i < 200; i++) { win = BrowserWindow.getAllWindows()[0]; if (win && !win.webContents.isLoading()) break; await wait(100); }
  if (!win) throw Error('Brak okna aplikacji');
  win.webContents.setBackgroundThrottling(false);
  const run = (code) => win.webContents.executeJavaScript(code);
  const check = (name, ok, detail = '') => { if (ok) checks.push('OK ' + name); else { checks.push(`BŁĄD ${name}: ${detail}`); errors.push(`${name}: ${detail}`); } };
  const until = async (code, label) => { for (let i = 0; i < 80; i++) { if (await run(code)) return true; await wait(100); } check('doczekano: ' + label, false, (await run('document.body.innerText')).slice(-300)); return false; };
  const button = (label) => `[...(document.querySelector('[data-guided-tour],[role=dialog]') ?? document).querySelectorAll('button')].find(e=>(e.getAttribute('aria-label')||e.innerText).trim().startsWith(${JSON.stringify(label)}))`;
  const click = async (label) => { await run(`(()=>{const b=${button(label)};if(!b)throw Error('Brak przycisku '+${JSON.stringify(label)});b.click()})()`); await wait(180); };
  const fill = async (label, value) => { await run(`(()=>{const l=[...document.querySelectorAll('[role=dialog] label')].find(l=>l.innerText.replace(' *','').trim()===${JSON.stringify(label)});const i=document.getElementById(l.htmlFor);Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(i,${JSON.stringify(value)});i.dispatchEvent(new Event('input',{bubbles:true}))})()`); await wait(80); };
  const wizardStep = (n) => until(`(document.querySelector('[role=dialog] h2')?.innerText ?? '').includes('krok ${n} z 4')`, 'krok kreatora ' + n);
  const query = (pathName) => run(`new Promise((resolve)=>{const id=Math.floor(Math.random()*1e9);window.electronTRPC.onMessage((m)=>{if(m.id===id)resolve(m.error?{error:m.error.message}:m.result?.data)});window.electronTRPC.sendMessage({method:'request',operation:{id,type:'query',path:${JSON.stringify(pathName)},input:null}})})`);
  const key = async (keyCode) => { win.webContents.sendInputEvent({ type: 'keyDown', keyCode }); win.webContents.sendInputEvent({ type: 'keyUp', keyCode }); await wait(350); };
  const current = () => run(`document.querySelector('[data-guided-tour]')?.dataset.guidedTour ?? null`);
  // Pierwsza klatka ukrytego okna bywa nieaktualna.
  const shot = async (name) => { await wait(300); await win.webContents.capturePage(); await wait(200); fs.writeFileSync(path.join(dir, name + '.png'), (await win.webContents.capturePage()).toPNG()); };
  const resize = async ([width, height]) => { win.setContentSize(width, height); await wait(500); };
  // Budżet, konta i reguły przed i po samouczku mają być identyczne.
  const snapshot = async () => JSON.stringify(await Promise.all(['system.profiles', 'banking.listAccounts', 'banking.listCategories', 'finance.dashboardSettings', 'system.backupSchedule'].map(query)));

  // 1. Kreator prowadzi do samouczka i sam już nie wraca.
  // Mniejszą szerokość niż minimalna daje w praktyce powiększenie widoku (Ctrl i +).
  win.setMinimumSize(400, 400);
  await resize([1600, 1000]);
  await wizardStep(1); await fill('Nazwa profilu', 'Zmyślona Osoba'); await click('Utwórz profil i przejdź dalej');
  await wizardStep(2); await fill('Nazwa konta', 'Konto demo'); await fill('Instytucja finansowa', 'Bank Demo'); await click('Utwórz konto i przejdź dalej');
  await wizardStep(3); await click('Pomiń na razie');
  await wizardStep(4); await shot('kreator-krok-4');
  const before = await snapshot();
  await click('Zobacz, co gdzie jest');
  check('kreator otwiera spis treści samouczka', (await current()) === 'contents', String(await current()));
  const contents = await run(`document.querySelector('[data-guided-tour]').innerText`);
  check('spis treści ma wszystkie rozdziały', TOUR_CHAPTERS.every((chapter) => contents.includes(chapter.title)), contents);
  await shot('spis-tresci');

  // 2. Każdy krok, trzy rozmiary okna.
  const inspect = (names) => run(`(()=>{
    const seen=(name)=>[...document.querySelectorAll('[data-tour="'+name+'"]')].some(e=>{const r=e.getBoundingClientRect();return r.width>0&&r.height>0&&r.bottom>0&&r.top<innerHeight&&r.right>0&&r.left<innerWidth&&e.checkVisibility({visibilityProperty:true})});
    const card=document.querySelector('[data-guided-tour] .MuiPaper-root'),c=card.getBoundingClientRect();
    const marks=[...document.querySelectorAll('[data-tour-highlight]')].map(e=>{const r={left:+e.getAttribute('x'),top:+e.getAttribute('y'),width:+e.getAttribute('width'),height:+e.getAttribute('height')};
      const covered=Math.max(0,Math.min(c.right,r.left+r.width)-Math.max(c.left,r.left))*Math.max(0,Math.min(c.bottom,r.top+r.height)-Math.max(c.top,r.top));return {...r,covered:covered/(r.width*r.height)}});
    return {id:document.querySelector('[data-guided-tour]').dataset.guidedTour,title:card.querySelector('h2').innerText,missing:${JSON.stringify(names)}.filter(n=>!seen(n)),marks,
      inside:c.left>=0&&c.top>=0&&c.right<=innerWidth&&c.bottom<=innerHeight,scroll:card.scrollHeight>card.clientHeight+1,focus:document.activeElement?.innerText,hash:location.hash,text:card.innerText}})()`);
  for (const [label, size] of [['szerokie', [1600, 1000]], ['laptop', [1180, 700]], ['wąskie', [760, 760]]]) {
    await resize(size); const narrow = size[0] < 900;
    if ((await current()) !== 'contents') await click('Spis treści');
    await click('Zacznij od początku');
    const problems = [], covered = [];
    for (const [index, step] of TOUR_STEPS.entries()) {
      const names = step.targets.filter((name) => !NOT_YET.includes(name) && !(narrow && WIDE_ONLY.test(name)));
      let view; for (let i = 0; i < 30; i++) { await wait(120); view = await inspect(names); if (view.marks.length >= Math.max(1, names.length) && !view.missing.length) break; }
      if (view.id !== step.id) problems.push(`${step.id}: pokazano ${view.id}`);
      if (view.missing.length) problems.push(`${step.id}: nie widać ${view.missing.join(', ')}`);
      if (!view.marks.length) problems.push(`${step.id}: nic nie jest podświetlone`);
      if (!view.inside) problems.push(`${step.id}: dymek wychodzi poza okno`);
      if (view.scroll) problems.push(`${step.id}: treść dymka nie mieści się`);
      if (narrow !== view.text.includes(step.narrowHint ?? '\u0000') && step.narrowHint) problems.push(`${step.id}: dopisek o wąskim oknie`);
      for (const mark of view.marks) if (mark.covered > 0.5) covered.push(`${step.id} ${Math.round(mark.covered * 100)}%`);
      if (index < TOUR_STEPS.length - 1) await click('Dalej');
    }
    check(`${label}: ${TOUR_STEPS.length} kroków z widocznym celem`, problems.length === 0, problems.join(' | '));
    check(`${label}: dymek nie zasłania celu`, covered.length === 0, covered.join(' | '));
    states.push(label);
  }

  // 3. Koniec, klawiatura, ponowne uruchomienie.
  await resize([1600, 1000]);
  await click('Zakończ');
  check('Zakończ zamyka samouczek i zostawia ekran', (await current()) === null && (await run('location.hash')) === '#/ustawienia/profile', await run('location.hash'));
  check('samouczek nie zmienił danych', before === await snapshot(), 'dane przed i po są różne');
  await run(`location.hash='#/pomoc'`); await until(`!!${button('Uruchom samouczek')}`, 'przycisk w Pomocy'); await click('Uruchom samouczek');
  check('Pomoc uruchamia samouczek ponownie', (await current()) === 'contents');
  await click('Zacznij od początku'); await key('Right'); await key('Right'); await key('Left');
  check('strzałki przechodzą między krokami', (await current()) === TOUR_STEPS[1].id, String(await current()));
  check('fokus zostaje na przycisku Dalej', (await run('document.activeElement.innerText')) === 'Dalej', await run('document.activeElement.outerHTML.slice(0,200)'));
  await key('Escape'); check('Esc zamyka samouczek', (await current()) === null);
  await run(`location.hash='#/ustawienia/o-programie'`); await until(`!!${button('Uruchom samouczek')}`, 'przycisk w O programie');
  check('O programie: opis powstania', (await run('document.body.innerText')).includes('Aplikacja została stworzona przy pomocy Codex oraz Claude Code.'), 'brak zdania'); await shot('o-programie');
  await click('Uruchom samouczek'); check('O programie uruchamia samouczek ponownie', (await current()) === 'contents'); await click('Zamknij');
  win.webContents.reload(); await wait(700); await until(`!!document.querySelector('nav')`, 'przeładowanie'); await wait(1200);
  check('po ponownym uruchomieniu nic się samo nie otwiera', !(await run(`!!document.querySelector('[role=dialog],[data-guided-tour]')`)));
  finish();
}).catch((error) => { errors.push(error.stack || String(error)); finish(); });
