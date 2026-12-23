'use strict';
// Rooktest: start de echte app in demomodus, loopt alle schermen na en controleert of alles het doet.
// Voor na een Electron-update; GitHub draait hem ook op een echte Windows-pc en Mac (test.yml).
//
//   npm run test:app            resultaat en schermafbeeldingen in dist-smoke/
//
// Gebruikt een tijdelijke map voor instellingen en logboeken: je eigen widget merkt er niets van.

const { app, BrowserWindow, clipboard, dialog, session, shell } = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');

const OUT = path.resolve(process.env.SMOKE_OUT || path.join(__dirname, '..', '..', 'dist-smoke'));
const LIMIT_MS = 90e3;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------- eigen omgeving, vóór main.js laadt ----------
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'claude-meter-rook-'));
const claudeDir = path.join(tmp, 'claude');
const logDir = path.join(claudeDir, 'projects', 'proef');
fs.mkdirSync(logDir, { recursive: true });
fs.writeFileSync(path.join(logDir, 's.jsonl'), `${JSON.stringify({
  type: 'assistant', timestamp: new Date(Date.now() - 3600e3).toISOString(), cwd: path.join(tmp, 'Proefmap'), requestId: 'r1',
  message: { id: 'm1', model: 'claude-sonnet-5', usage: { input_tokens: 100000, output_tokens: 20000 } },
})}\n`);
process.env.CLAUDE_CONFIG_DIR = claudeDir;
process.env.ELECTRON_ENABLE_SECURITY_WARNINGS = 'true'; // op Linux toont Electron ze anders niet
app.setPath('appData', path.join(tmp, 'appdata'));
if (!process.argv.includes('--demo')) process.argv.push('--demo');
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });

const results = [];
const complaints = []; // fouten en waarschuwingen uit venster en hoofdproces
const check = (name, ok, detail = '') => {
  results.push({ name, ok: Boolean(ok), detail: String(detail) });
  console.log(`${ok ? 'ok  ' : 'FOUT'} ${name}${detail === '' ? '' : ` (${detail})`}`);
};

function finish() {
  check('geen fouten of waarschuwingen', complaints.length === 0, complaints.join(' | '));
  const failed = results.filter((r) => !r.ok).length;
  const versions = { electron: process.versions.electron, chrome: process.versions.chrome, node: process.versions.node, os: `${process.platform} ${os.release()}` };
  fs.writeFileSync(path.join(OUT, 'resultaat.json'), JSON.stringify({ versions, failed, results }, null, 2));
  console.log(`Electron ${versions.electron} op ${versions.os}: ${results.length - failed} goed, ${failed} fout`);
  app.exit(failed ? 1 : 0);
}

process.on('uncaughtException', (e) => complaints.push(`hoofdproces: ${e.stack || e}`));
process.on('unhandledRejection', (e) => complaints.push(`hoofdproces: ${(e && e.stack) || e}`));
app.on('web-contents-created', (_e, wc) => {
  wc.on('console-message', (e) => ['warning', 'error'].includes(e.level) && complaints.push(`venster ${wc.getURL().slice(0, 60)}: ${e.message}`));
  wc.on('preload-error', (_ev, file, e) => complaints.push(`preload: ${e.message}`));
  wc.on('render-process-gone', (_ev, d) => complaints.push(`venster gestopt: ${d.reason}`));
});
setTimeout(() => { check(`klaar binnen ${LIMIT_MS / 1000} s`, false); finish(); }, LIMIT_MS);

// Vóór main.js: het ophalen van een woordenboek (bij Google) begint meteen bij het eerste venster.
app.whenReady().then(() => {
  session.defaultSession.on('spellcheck-dictionary-download-begin', (_e, lang) => complaints.push(`haalt een woordenboek op (${lang})`));
});

require('../../main.js');

// ---------- de controles ----------
app.whenReady().then(async () => {
  let win;
  for (let i = 0; i < 100 && !(win && win.isVisible()); i++) { await wait(100); [win] = BrowserWindow.getAllWindows(); }
  check('venster verschijnt', win && win.isVisible());
  const js = (code) => win.webContents.executeJavaScript(code);
  const shot = async (name) => fs.writeFileSync(path.join(OUT, `${name}.png`), (await win.webContents.capturePage()).toPNG());
  const size = () => { const b = win.getBounds(); return `${b.width}x${b.height}`; };
  // Echte muisklik, zoals de gebruiker: gaat ook door de sleepherkenning van de pil heen.
  const click = async (selector) => {
    const p = await js(`(() => { const r = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
    const at = { x: Math.round(p.x), y: Math.round(p.y) };
    win.webContents.sendInputEvent({ type: 'mouseMove', ...at });
    win.webContents.sendInputEvent({ type: 'mouseDown', button: 'left', clickCount: 1, ...at });
    win.webContents.sendInputEvent({ type: 'mouseUp', button: 'left', clickCount: 1, ...at });
    await wait(700);
  };

  // Echte toetsaanslag, zodat ook de volgorde van Tab en de focus meetellen.
  const press = async (keyCode) => {
    win.webContents.sendInputEvent({ type: 'keyDown', keyCode });
    if (keyCode === 'Enter') win.webContents.sendInputEvent({ type: 'char', keyCode: '\r' });
    win.webContents.sendInputEvent({ type: 'keyUp', keyCode });
    await wait(500);
  };
  const focused = () => js(`(() => { const e = document.activeElement; return e.id || e.dataset.view || (e.dataset.path ? 'map' : e.tagName); })()`);

  await wait(1500);
  check('pil heeft de juiste maat', size() === '216x64', size());
  const pill = await js(`document.getElementById('pill').innerText`);
  check('pil toont percentages', /\d+\s*%/.test(pill), pill.replace(/\s+/g, ' ').trim());
  await shot('1-pil');

  await click('#pill');
  check('klik op de pil opent het paneel', size() === '340x560', size());
  // De langste gewone tekst naast het abonnement: niet afgekapt en niet onder de knoppen door.
  const head = await js(`(() => {
    const u = document.getElementById('updated'), old = u.textContent;
    u.textContent = '59 min geleden';
    const r = { room: Math.round(document.querySelector('.actions').getBoundingClientRect().x - u.getBoundingClientRect().right), cut: u.scrollWidth > u.clientWidth };
    u.textContent = old;
    return r;
  })()`);
  check('bovenbalk: tekst past naast de knoppen', head.room >= 4 && !head.cut, `${head.room} px over, afgekapt: ${head.cut}`);
  for (const [i, view] of ['limits', 'trend', 'projects', 'tips'].entries()) {
    await click(`.tab[data-view="${view}"]`);
    const r = await js(`(() => { const v = document.querySelector('.view[data-view="${view}"]'); return { shown: !v.hidden && v.offsetHeight > 0, text: v.innerText.length, svg: v.querySelectorAll('svg').length }; })()`);
    check(`tabblad ${view}`, r.shown && r.text > 40, `${r.text} tekens, ${r.svg} svg`);
    await shot(`${i + 2}-${view}`);
  }
  await click('#btn-settings');
  check('instellingen openen', await js(`!document.querySelector('.view[data-view="settings"]').hidden`));
  await shot('6-instellingen');

  // Standaard is donker, dus licht bewijst dat de instelling echt verandert en wordt opgeslagen.
  await js(`window.widget.setTheme('light')`);
  await wait(500);
  const saved = JSON.parse(fs.readFileSync(path.join(app.getPath('userData'), 'widget.json'), 'utf8'));
  check('instelling wordt bewaard', saved.theme === 'light', saved.theme);
  await shot('7-licht');

  await js(`window.widget.copyText('Claude Meter rooktest')`);
  const copied = await clipboard.readText();
  check('kopiëren naar het klembord', copied === 'Claude Meter rooktest', copied);

  shell.showItemInFolder = () => {};
  for (const [kind, start] of [['csv', '\ufeff'], ['pdf', '%PDF-']]) {
    const file = path.join(OUT, `export.${kind}`);
    dialog.showSaveDialog = async () => ({ canceled: false, filePath: file });
    const r = await js(`window.widget.exportReport('${kind}')`);
    const content = r.ok ? fs.readFileSync(file, 'utf8') : '';
    check(`export naar ${kind}`, content.startsWith(start) && content.length > 500, `${content.length} tekens`);
  }

  // Zonder muis: inklappen, weer openen, naar Mappen en een map openklappen.
  win.focus();
  await wait(300);
  await press('Escape');
  check('Esc klapt in, focus op de pil', size() === '216x64' && (await focused()) === 'pill', `${size()}, ${await focused()}`);
  await shot('8-pil-focus');
  await press('Enter');
  check('Enter opent het paneel', size() === '340x560', `${size()}, ${await focused()}`);
  await press('Enter'); // het tandwiel heeft de focus: terug uit de instellingen
  await js(`document.querySelector('.tab[data-view="projects"]').focus()`);
  await press('Enter');
  await wait(500);
  for (let i = 0; i < 8 && (await focused()) !== 'map'; i++) await press('Tab');
  await press('Enter');
  const folder = await js(`(() => { const p = document.querySelector('.proj'); return { open: p.classList.contains('open'), aria: p.querySelector('.proj-top').getAttribute('aria-expanded') }; })()`);
  check('map openen met Tab en Enter', (await focused()) === 'map' && folder.open && folder.aria === 'true', `${await focused()}, open: ${folder.open}`);
  await shot('9-map-focus');

  await js(`window.widget.hide()`);
  await wait(500);
  check('verbergen', !win.isVisible());
  app.emit(process.platform === 'darwin' ? 'activate' : 'second-instance', {}, []);
  await wait(500);
  check('weer tonen', win.isVisible() && size() === '216x64', size());
  finish();
}).catch((e) => { check('rooktest', false, e.stack || e); finish(); });
