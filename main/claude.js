'use strict';
// Alles rond de Claude-app en Claude Code: meestarten, inloggen, de app openen, logboeken nakijken.

const { app, shell } = require('electron');
const fs = require('fs');
const { spawn, execFile } = require('child_process');
const hook = require('../scripts/hook');
const { describeLogs } = require('../lib/projects');
const { writeLoginScript } = require('../lib/login');
const { DEMO, IS_MAC, IS_WINDOWS, config, saveConfig, logEvent, userFile } = require('./context');
const { updateTray } = require('./tray');
const { refreshIn } = require('./measure');

// ---------- meestarten met Claude Code (hook) ----------

// Commando voor de Claude Code-hook: de geïnstalleerde app, of in de ontwikkelversie bin/launch.js.
function hookCommand() {
  if (!app.isPackaged) return undefined; // standaardcommando van scripts/hook.js
  return `"${process.execPath.replace(/\\/g, '/')}" --launch --${hook.MARKER}`;
}

function setHookEnabled(enable) {
  try {
    hook.setHook(enable, hookCommand());
  } catch {
    // settings.json onleesbaar: niets veranderen
  }
  updateTray();
}

// Geïnstalleerde app, eerste keer: meteen meestarten met Claude Code (uit te zetten in het menu).
function offerHook() {
  if (!app.isPackaged || config.hookOffered || !hook.claudeCodeInstalled()) return;
  config.hookOffered = true;
  saveConfig();
  setHookEnabled(true);
}

// ---------- Claude-app meeopenen ----------

// Windows: de AppID van de Claude-app opzoeken (eenmalig, daarna bewaard).
function findClaudeAppId() {
  if (config.claudeAppId || !IS_WINDOWS) return Promise.resolve(config.claudeAppId);
  return new Promise((resolve) => {
    const ps = spawn('powershell.exe', ['-NoProfile', '-Command', "(Get-StartApps | Where-Object { $_.Name -eq 'Claude' } | Select-Object -First 1).AppID"], {
      windowsHide: true,
    });
    let out = '';
    ps.stdout.on('data', (d) => (out += d));
    ps.on('error', () => resolve(null));
    ps.on('exit', () => {
      config.claudeAppId = out.trim() || null;
      saveConfig();
      resolve(config.claudeAppId);
    });
  });
}

// Gestart door de hook van Claude Code: dan ben je daar aan het werk.
const startedByClaude = (argv) => argv.includes(`--${hook.MARKER}`);

// Via de oude snelkoppeling "Claude + Meter" (--with-claude=<AppID>) of de instelling, maar niet
// als Claude Code ons start (dan draait Claude al).
async function openClaudeApp(argv) {
  const arg = argv.find((a) => a.startsWith('--with-claude'));
  if (!arg && (!config.openClaude || startedByClaude(argv))) return;
  const appId = (arg && arg.split('=')[1]) || (await findClaudeAppId());
  let cmd = null;
  if (IS_WINDOWS && appId) cmd = ['explorer.exe', [`shell:AppsFolder\\${appId}`]];
  else if (IS_MAC) cmd = ['open', ['-a', 'Claude']];
  if (!cmd) return;
  const child = spawn(cmd[0], cmd[1], { detached: true, stdio: 'ignore' });
  child.on('error', () => {});
  child.unref();
}

// ---------- inloggen en logboeken ----------

// Knop Inloggen: script uit lib/login.js openen in Terminal (Mac) of een opdrachtvenster (Windows).
function openLogin() {
  if (DEMO) return;
  let file;
  try {
    file = writeLoginScript(app.getPath('userData'), process.platform);
  } catch {
    return; // niet te schrijven: de melding noemt ook het commando om zelf te typen
  }
  if (!file) return;
  if (IS_MAC) execFile('open', ['-a', 'Terminal', file], () => {});
  else shell.openPath(file);
  logEvent('inloggen', 'Inlogvenster geopend via de knop Inloggen');
  // Over 30 s kijken of het inloggen gelukt is (daarna gewoon elke minuut tot het lukt).
  refreshIn(30 * 1000);
}

async function openLogCheck() {
  const file = userFile('logboek-controle.txt');
  try {
    fs.writeFileSync(file, await describeLogs());
    shell.openPath(file);
  } catch {
    // niet kritiek
  }
}

// Een vroege ontwikkelversie (okt. 2026) zette de widget in de Windows-autostart. Die regel
// wees naar de broncodemap; we halen alleen Run-waarden weg die daarnaar verwijzen.
function removeLegacyLoginItem() {
  if (DEMO || !IS_WINDOWS) return;
  const key = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run';
  execFile('reg', ['query', key], { windowsHide: true }, (err, stdout) => {
    if (err) return;
    for (const line of stdout.split(/\r?\n/)) {
      const m = /^\s{4}(.+?)\s{4}REG_\w+\s{4}(.*)$/.exec(line);
      if (m && /claude-interactive-viewer/i.test(m[2])) {
        execFile('reg', ['delete', key, '/v', m[1], '/f'], { windowsHide: true }, () => {});
      }
    }
  });
}

module.exports = {
  setHookEnabled, offerHook, hookStatus: hook.hookStatus, hookAvailable: hook.claudeCodeInstalled,
  startedByClaude, openClaudeApp, openLogin, openLogCheck, removeLegacyLoginItem,
};
