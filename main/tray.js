'use strict';
// Icoon in het systeemvak (Windows) of de menubalk (Mac): stand, hint en menu.

const { app, Menu, Tray, nativeImage } = require('electron');
const trayicon = require('../lib/trayicon');
const { pillPreset } = require('../lib/geometry');
const { FADE_MODES, TRAY_MODES, NOTIFY_LABELS, validFade, validTrayStatus, notifyPrefs, hasShortcut } = require('../lib/settings');
const { DEMO, IS_MAC, IS_WINDOWS, config, state, asset, openRaw, openErrorLog } = require('./context');
const { isVisible, showWidget, hideWidget, toggleWidget } = require('./window');

let tray = null;
let menuOpen = false;
let menuDirty = false; // menu vernieuwen zodra het dicht is
let icon = null; // standaardicoon (ook als er geen limieten te tonen zijn)
let shownKey = null;
let actions = {}; // zie createTray

const available = () => !!tray;
const mode = () => validTrayStatus(config.trayStatus);
const statusOn = () => !!tray && mode() !== 'off';
const statusTitle = () => (IS_MAC ? 'In de menubalk' : 'In het systeemvakicoon');

function label() {
  if (!state.usage) return 'Claude Meter';
  const p = (w) => (w ? `${Math.round(w.percent)}%` : '–');
  return `Claude Meter · 5 uur ${p(state.usage.fiveHour)} · week ${p(state.usage.sevenDay)}`;
}

// Stand naast het icoon (macOS) of als ringicoon (Windows/Linux); alleen bij een wijziging.
function updateStatus() {
  const key = trayicon.statusKey(state.usage, mode());
  if (key === shownKey) return;
  shownKey = key;
  if (IS_MAC) {
    tray.setTitle(trayicon.trayTitle(state.usage, mode()), { fontType: 'monospacedDigit' });
    return;
  }
  let img = null;
  if (trayicon.ringsFor(state.usage, mode())) {
    img = nativeImage.createEmpty();
    // 16 px bij 100% schaal, tot 32 px bij 200%
    for (const scale of [1, 1.25, 1.5, 2]) {
      img.addRepresentation({ scaleFactor: scale, buffer: trayicon.ringPng(state.usage, mode(), Math.round(16 * scale)) });
    }
  }
  tray.setImage(img || icon);
}

// ---------- menu ----------

// Keuzelijst en schakelaar voor een instelling; `set` is hetzelfde als in het instellingenscherm.
const choices = (options, current, key) =>
  options.map(([id, text]) => ({ label: text, type: 'radio', checked: current === id, click: () => actions.set(key, id) }));
const toggle = (text, key, checked, visible = true) => ({
  label: text, type: 'checkbox', visible, checked, click: (item) => actions.set(key, item.checked),
});

function updateItems(u) {
  if (!u) return [];
  const progress = u.progress ? ` ${u.progress}%` : '';
  return [{
    label: u.status === 'ready' ? `Herstarten en bijwerken naar ${u.version}`
      : u.status === 'downloading' ? `Versie ${u.version} wordt gedownload…${progress}`
        : `Versie ${u.version} downloaden`,
    enabled: u.status !== 'downloading',
    click: () => actions.installUpdate(),
  }];
}

// Ook in het rechtsklikmenu van de widget zelf.
const fileItems = () => [
  { label: 'Ruwe gegevens bekijken', enabled: !DEMO, click: openRaw },
  { label: 'Logboeken controleren', click: () => actions.openLogCheck() },
  { label: 'Foutenlogboek bekijken', enabled: !DEMO, click: openErrorLog },
];

function buildMenu() {
  const desktop = IS_WINDOWS || IS_MAC;
  const notify = notifyPrefs(config);
  const themes = [['dark', 'Donker'], ['light', 'Licht'], ['system', IS_MAC ? 'Zoals macOS' : 'Zoals Windows']];
  return Menu.buildFromTemplate([
    { label: label(), enabled: false },
    { type: 'separator' },
    {
      label: isVisible() ? 'Widget verbergen' : 'Widget tonen',
      ...(hasShortcut(config) ? { accelerator: config.shortcut, registerAccelerator: false } : {}),
      click: toggleWidget,
    },
    { label: 'Nu verversen', click: () => actions.refresh() },
    ...updateItems(state.update),
    { type: 'separator' },
    toggle('Meestarten met Claude Code', 'hook', actions.hookStatus(), actions.hookAvailable()),
    { label: statusTitle(), submenu: choices(TRAY_MODES, mode(), 'trayStatus') },
    toggle('Verbergen bij volledig scherm', 'hideInFullscreen', config.hideInFullscreen, desktop),
    { label: 'Doorzichtig in rust', submenu: choices(FADE_MODES, validFade(config.idleFade), 'idleFade') },
    { label: 'Grootte van de pil', submenu: choices([['small', 'Klein'], ['normal', 'Normaal'], ['large', 'Groot']], pillPreset(config), 'pillSize') },
    {
      label: 'Meldingen',
      submenu: NOTIFY_LABELS.map(([key, text]) => ({
        label: text, type: 'checkbox', checked: notify[key], click: (item) => actions.set('notify', { [key]: item.checked }),
      })),
    },
    toggle('Claude-app meeopenen', 'openClaude', config.openClaude, desktop),
    { type: 'separator' },
    ...fileItems(),
    { label: `Versie ${app.getVersion()}`, enabled: false },
    { label: 'Thema', submenu: choices(themes, config.theme, 'theme') },
    toggle('Altijd bovenop', 'alwaysOnTop', config.alwaysOnTop),
    { type: 'separator' },
    { label: 'Afsluiten', click: () => app.quit() },
  ]);
}

function updateTray() {
  if (!tray) return;
  updateStatus();
  tray.setToolTip(label());
  // Staat het menu open, dan niet vervangen (dat laat het open menu verspringen of sluiten);
  // de stand in de menubalk is hierboven al bijgewerkt, het menu volgt als het dicht is.
  if (menuOpen) {
    menuDirty = true;
    return;
  }
  const menu = buildMenu();
  // Menu openen (Mac: klik op de menubalk) = je kijkt naar de cijfers: zo nodig meteen verversen.
  menu.on('menu-will-show', () => {
    menuOpen = true;
    actions.refreshIfStale();
  });
  menu.on('menu-will-close', () => {
    menuOpen = false;
    if (menuDirty) {
      menuDirty = false;
      setImmediate(updateTray);
    }
  });
  tray.setContextMenu(menu);
}

// `a`: { set(instelling, waarde), refresh, refreshIfStale, installUpdate, openLogCheck, hookStatus, hookAvailable }
function createTray(a) {
  actions = a;
  try {
    // macOS kleurt template-iconen zelf mee met de menubalk
    icon = nativeImage.createFromPath(asset(IS_MAC ? 'trayTemplate.png' : 'tray.png'));
    tray = new Tray(icon);
    // Klik op het icoon = altijd tevoorschijn (verbergen: × of het menu). Op de Mac opent de klik ook het menu,
    // en blijft het programma waar je in werkt actief.
    tray.on('click', () => showWidget({ focus: !IS_MAC }));
    // Muis op het icoon (Mac: menubalk, Windows: systeemvak) = je kijkt: zo nodig verversen.
    tray.on(IS_MAC ? 'mouse-enter' : 'mouse-move', () => actions.refreshIfStale());
    updateTray();
  } catch {
    tray = null; // sommige Linux-bureaubladen hebben geen systeemvak; sneltoets werkt dan nog
  }
}

// Rechtsklik op de widget.
function popupMenu(win) {
  Menu.buildFromTemplate([
    { label: 'Nu verversen', click: () => actions.refresh() },
    ...fileItems(),
    { label: 'Verbergen', click: hideWidget },
    { type: 'separator' },
    { label: 'Afsluiten', click: () => app.quit() },
  ]).popup({ window: win });
}

module.exports = { createTray, updateTray, popupMenu, available, statusOn };
