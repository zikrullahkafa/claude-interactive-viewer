'use strict';
// Claude Meter: start van de app. De onderdelen staan in main/ (Electron) en lib/ (zonder Electron, getest):
//   context    gedeelde instellingen, laatste stand, bestanden en foutenlogboek
//   window     venster: tonen, verbergen, pil ↔ paneel, volledig scherm     move      slepen
//   tray       icoon en menu in systeemvak of menubalk                      notify    meldingen
//   measure    limieten ophalen, bewaren en doorgeven                       update    nieuwe versies
//   settings   instellingen toepassen, sneltoets                            export    PDF en CSV
//   claude     Claude-app en Claude Code: meestarten, inloggen              ipc       vragen van de interface

const { app, globalShortcut, powerMonitor, session } = require('electron');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const hook = require('./scripts/hook');
const { IS_MAC, IS_WINDOWS, config, loadConfig, state, logEvent } = require('./main/context');
const { setHooks, createWindow, showWidget, redraw, applyFullscreenHide, stopFullscreenWatcher } = require('./main/window');
const { registerMove } = require('./main/move');
const { createTray, updateTray } = require('./main/tray');
const { refresh, refreshIfStale, refreshOnShow, refreshAfterWake } = require('./main/measure');
const { startUpdater, installUpdate } = require('./main/update');
const claude = require('./main/claude');
const { applySetting, startShortcut } = require('./main/settings');
const { registerIpc } = require('./main/ipc');

if (process.platform === 'linux') {
  app.commandLine.appendSwitch('enable-transparent-visuals');
}

// Zelfde gegevensmap voor de geïnstalleerde app en de ontwikkelversie (instellingen, metingen).
app.setPath('userData', path.join(app.getPath('appData'), 'claude-usage-widget'));

// Vanuit de Claude Code-hook: start mezelf los van de hook en stop meteen, zodat de hook niet wacht.
if (process.argv.includes('--launch')) {
  const child = spawn(process.execPath, process.argv.slice(1).filter((a) => a !== '--launch'), {
    detached: true,
    stdio: 'ignore',
  });
  child.unref();
  process.exit(0);
}

// Vanuit het Windows-verwijderprogramma: de Claude Code-hook weghalen en stoppen.
if (process.argv.includes('--remove-hook')) {
  try {
    hook.setHook(false);
  } catch {
    // settings.json onleesbaar: niets aan te doen
  }
  process.exit(0);
}

// Draait al: het eerste proces krijgt 'second-instance' en toont de widget; dit proces stopt.
const IS_PRIMARY = app.requestSingleInstanceLock();
if (!IS_PRIMARY) app.exit(0);

// Onverwachte fouten in het hoofdproces vastleggen in plaats van ze stil te laten verdwijnen.
for (const event of ['uncaughtException', 'unhandledRejection']) {
  process.on(event, (err) => logEvent('programma', `Onverwachte fout: ${err && err.stack ? err.stack.split('\n').slice(0, 2).join(' · ') : err}`));
}

setHooks({ onShow: refreshOnShow, onChange: updateTray });
registerMove({ onResized: updateTray });
registerIpc();

// Opnieuw starten (bureaubladicoon, Claude-hook) = weer tonen
app.on('second-instance', (_e, argv) => {
  showWidget({ focus: !claude.startedByClaude(argv) });
  claude.openClaudeApp(argv);
});
// macOS start geen tweede proces als je het icoon aanklikt, maar stuurt 'activate'.
app.on('activate', () => {
  if (app.isReady()) showWidget({ focus: true });
});
app.on('window-all-closed', (e) => e.preventDefault());
app.on('will-quit', () => {
  globalShortcut.unregisterAll();
  stopFullscreenWatcher();
});

if (IS_PRIMARY) app.whenReady().then(() => {
  // Geen spellingcontrole: anders haalt Electron bij het starten een woordenboek op bij Google.
  // (`spellcheck: false` op een venster houdt dat niet tegen.)
  session.defaultSession.setSpellCheckerLanguages([]);
  if (IS_MAC && app.dock) app.dock.hide();
  // Windows toont meldingen alleen met een AppUserModelId (gelijk aan de appId van de installatie).
  if (IS_WINDOWS) app.setAppUserModelId(app.isPackaged ? 'nl.zikrullahkafa.claudemeter' : process.execPath);
  loadConfig();
  logEvent('start', `Claude Meter ${app.getVersion()} gestart (${IS_MAC ? 'macOS' : IS_WINDOWS ? 'Windows' : process.platform} ${os.release()})`);
  state.usage = config.lastUsage; // direct iets tonen; verversen volgt
  claude.removeLegacyLoginItem();
  claude.offerHook();
  startUpdater();
  claude.openClaudeApp(process.argv);
  createTray({
    set: applySetting,
    refresh: () => refresh(true),
    refreshIfStale,
    installUpdate,
    openLogCheck: claude.openLogCheck,
    hookStatus: claude.hookStatus,
    hookAvailable: claude.hookAvailable,
  });
  createWindow();
  applyFullscreenHide();
  startShortcut();
  watchPower();
  refresh(false);
});

// Na de slaapstand of het ontgrendelen: timers hebben stilgestaan en het netwerk komt pas na een
// paar seconden terug. Daarom even wachten, dan verversen en het venster opnieuw laten tekenen.
function watchPower() {
  let timer = null;
  const wake = (what) => {
    logEvent('computer', what);
    clearTimeout(timer);
    timer = setTimeout(() => {
      redraw();
      refreshAfterWake();
    }, 8 * 1000);
  };
  powerMonitor.on('suspend', () => logEvent('computer', 'Slaapstand'));
  powerMonitor.on('resume', () => wake('Uit de slaapstand'));
  powerMonitor.on('unlock-screen', () => wake('Scherm ontgrendeld'));
}
