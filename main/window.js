'use strict';
// Het venster van de widget: maken, tonen en verbergen, pil ↔ paneel, formaat, en verbergen bij
// volledig scherm. Het rekenwerk staat in lib/geometry.js, het slepen in main/move.js.

const { BrowserWindow, screen } = require('electron');
const path = require('path');
const geo = require('../lib/geometry');
const fullscreen = require('../lib/fullscreen');
const { createReloadLimiter } = require('../lib/refresher');
const { config, saveConfig, logEvent, asset, ROOT, IS_MAC, IS_WINDOWS } = require('./context');

let win = null;
let expanded = false;
let anchor = { right: false, bottom: false }; // hoek waar het paneel aan vastzit
let pillPos = null;

// main.js vult in wat er verder moet gebeuren: onShow (zo nodig verversen), onChange (menu bijwerken).
let hooks = { onShow() {}, onChange() {} };
const setHooks = (h) => (hooks = { ...hooks, ...h });

const getWindow = () => win;
const isVisible = () => !!(win && win.isVisible());
const isExpanded = () => expanded;
const send = (channel, ...args) => win && win.webContents.send(channel, ...args);

const workArea = (point) => screen.getDisplayNearestPoint(point).workArea;
const clamp = (b) => geo.clampTo(b, workArea(geo.center(b)));
const currentZoom = () => (expanded ? geo.panelScale(config) : geo.pillScale(config));
const rememberPill = (b) => (config.position = pillPos = { x: b.x, y: b.y });
const applyOnTop = () => win && win.setAlwaysOnTop(config.alwaysOnTop, 'floating');

const reloadLimiter = createReloadLimiter(); // na een crash hooguit 3 keer per 10 min herladen

function createWindow() {
  pillPos = config.position || geo.defaultPillPos(config, screen.getPrimaryDisplay().workArea);
  const b = clamp({ ...pillPos, ...geo.pillSize(config) });
  pillPos = { x: b.x, y: b.y };

  win = new BrowserWindow({
    ...b,
    frame: false,
    transparent: true,
    resizable: false,
    maximizable: false,
    minimizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    hasShadow: false,
    alwaysOnTop: config.alwaysOnTop,
    show: false,
    backgroundColor: '#00000000',
    icon: asset('icon.png'),
    webPreferences: {
      preload: path.join(ROOT, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false, // verborgen niet afremmen, zodat hij bij tonen meteen goed tekent
    },
  });
  applyOnTop();
  if (IS_MAC) win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: !config.hideInFullscreen });
  win.webContents.on('did-finish-load', () => win.webContents.setZoomFactor(currentZoom()));
  // Ctrl/⌘ + plus/min/0 en Ctrl+scrollen zouden de inhoud los van het venster zoomen.
  // (Knijpen op het trackpad doet niets: dat staat in Electron standaard uit.)
  win.webContents.on('before-input-event', (e, input) => {
    if ((input.control || input.meta) && !input.alt && ['+', '-', '=', '0'].includes(input.key)) e.preventDefault();
  });
  win.loadFile(path.join(ROOT, 'renderer', 'index.html'));
  win.once('ready-to-show', () => win.showInactive());
  win.on('closed', () => (win = null));
  // Vastgelopen of gecrasht venster: vastleggen en (hooguit een paar keer) opnieuw laden,
  // zodat de widget niet leeg of bevroren blijft staan.
  win.on('unresponsive', () => logEvent('venster', 'Venster reageert niet meer'));
  win.on('responsive', () => logEvent('venster', 'Venster reageert weer'));
  win.webContents.on('render-process-gone', (_e, details) => {
    logEvent('venster', `Venster gestopt (${details.reason}, code ${details.exitCode})`);
    if (details.reason === 'clean-exit' || !win) return;
    if (!reloadLimiter.allow()) return logEvent('venster', 'Niet opnieuw geladen: te vaak achter elkaar gestopt. Sluit de app af en open hem opnieuw.');
    setTimeout(() => {
      if (!win) return;
      win.reload();
      logEvent('venster', 'Venster opnieuw geladen');
    }, 1000);
  });
}

// ---------- tonen en verbergen ----------

// `focus`: ook het toetsenbord naar de widget. Alleen als je hem zelf opent met een icoon; anders (sneltoets,
// Claude Code, melding) typ je gewoon door in het programma waar je mee bezig was.
function showWidget({ focus = false } = {}) {
  hiddenForFullscreen = false; // zelf getoond tijdens volledig scherm: straks niet vanzelf terugzetten
  if (!win) createWindow();
  else {
    // Terug op een zichtbaar scherm (bijv. nadat een tweede scherm is losgekoppeld).
    const b = clamp(win.getBounds());
    win.setBounds(b);
    if (!expanded) pillPos = { x: b.x, y: b.y };
    if (focus) win.show();
    else win.showInactive();
    // Windows vergeet na verbergen soms 'altijd bovenop': opnieuw zetten en naar voren halen,
    // anders verschijnt de widget achter andere vensters en lijkt hij weg.
    applyOnTop();
    win.moveTop();
    win.webContents.invalidate();
    send('shown'); // even helder, ook als hij doorzichtig in rust staat
  }
  hooks.onShow();
  hooks.onChange();
}

function hideWidget() {
  if (win) {
    if (expanded) {
      setExpanded(false);
      // Verbergen via sneltoets, systeemvak of menu: de interface moet ook terug naar de pil,
      // anders staat bij het weer tonen een afgekapt paneel in een pilgroot venster.
      send('force-collapse');
    }
    win.hide();
  }
  hooks.onChange();
}

const toggleWidget = () => (isVisible() ? hideWidget() : showWidget());

// Opnieuw tekenen (een doorzichtig venster blijft op de Mac na het ontwaken soms leeg staan).
const redraw = () => isVisible() && win.webContents.invalidate();

// ---------- pil ↔ paneel ----------

function setExpanded(value) {
  if (!win) return;
  if (value) {
    const pill = { ...pillPos, ...geo.pillSize(config) };
    const wa = workArea(pillPos);
    anchor = geo.anchorOf(pill, wa);
    win.webContents.setZoomFactor(geo.panelScale(config));
    const size = { width: geo.panelWidth(config), height: geo.panelWindowHeight(config, wa) };
    win.setBounds(clamp(geo.resizeFrom(pill, size, anchor)));
  } else {
    // Pil terug op de hoek waar het paneel aan vastzat (het paneel kan versleept zijn).
    const b = clamp(geo.resizeFrom(win.getBounds(), geo.pillSize(config), anchor));
    win.webContents.setZoomFactor(geo.pillScale(config));
    win.setBounds(b);
    rememberPill(b);
    saveConfig();
  }
  expanded = value;
}

// Nieuwe schalen toepassen en het venster aanpassen; de rechter- en onderrand blijven vast als
// de widget in die helft van het scherm staat.
function setScales(pillK, panelK) {
  config.pillScale = geo.clampNum(pillK, geo.PILL_RANGE);
  config.panelScale = geo.clampNum(panelK, geo.PANEL_RANGE);
  saveConfig();
  if (win) {
    const b = win.getBounds();
    const wa = workArea(b);
    win.webContents.setZoomFactor(currentZoom());
    if (!expanded) {
      const nb = clamp(geo.resizeFrom(b, geo.pillSize(config), geo.anchorOf(b, wa)));
      win.setBounds(nb);
      rememberPill(nb);
      saveConfig();
    } else {
      const size = { width: geo.panelWidth(config), height: geo.panelWindowHeight(config, wa) };
      win.setBounds(clamp(geo.resizeFrom(b, size, anchor)));
    }
  }
  hooks.onChange();
}

const setPillSize = (size) => setScales(geo.PILL_SCALES[size] || 1, geo.panelScale(config));

function resetSize() {
  config.panelHeight = geo.PANEL_HEIGHT.default;
  setScales(1, 1);
}

// ---------- volledig scherm (games, presentaties, video's) ----------

let fullscreenWatcher = null;
let hiddenForFullscreen = false; // alleen terugzetten wat we zelf verborgen

function restoreAfterFullscreen() {
  if (!hiddenForFullscreen) return;
  hiddenForFullscreen = false;
  showWidget();
}

// macOS: de widget doet gewoon niet mee op schermen met een app op volledig scherm.
// Windows: lib/fullscreen.js meldt wanneer een programma volledig scherm gaat of ermee stopt.
function applyFullscreenHide() {
  const on = !!config.hideInFullscreen;
  if (IS_MAC) {
    if (win) win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: !on });
    return;
  }
  if (!IS_WINDOWS) return;
  if (on && !fullscreenWatcher) {
    fullscreenWatcher = fullscreen.startWatcher((isFull) => {
      if (!win) return;
      if (!isFull) restoreAfterFullscreen();
      else if (win.isVisible()) {
        hiddenForFullscreen = true;
        hideWidget();
      }
    });
  } else if (!on && fullscreenWatcher) {
    stopFullscreenWatcher();
    restoreAfterFullscreen();
  }
}

function stopFullscreenWatcher() {
  if (fullscreenWatcher) fullscreenWatcher.stop();
  fullscreenWatcher = null;
}

module.exports = {
  setHooks, getWindow, isVisible, isExpanded, send, workArea, clamp, currentZoom, rememberPill, applyOnTop,
  createWindow, showWidget, hideWidget, toggleWidget, redraw, setExpanded, setScales, setPillSize, resetSize,
  applyFullscreenHide, stopFullscreenWatcher,
};
