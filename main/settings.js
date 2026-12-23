'use strict';
// Een instelling veranderen en meteen toepassen, vanuit het instellingenscherm of het systeemvakmenu.
// De regels per waarde staan in lib/settings.js (getest).

const { app, globalShortcut } = require('electron');
const rules = require('../lib/settings');
const { pillPreset, isDefaultSize } = require('../lib/geometry');
const { toAccelerator, displayAccelerator, DEFAULT_SHORTCUT } = require('../lib/shortcut');
const { IS_MAC, IS_WINDOWS, config, saveConfig } = require('./context');
const { getWindow, isVisible, send, toggleWidget, applyOnTop, setPillSize, resetSize, applyFullscreenHide } = require('./window');
const tray = require('./tray');
const notify = require('./notify');
const claude = require('./claude');
const { refresh } = require('./measure');
const { updateText } = require('./update');

// ---------- sneltoets ----------

const shortcutLabel = () => displayAccelerator(config.shortcut, process.platform);

// Registreert de sneltoets; lukt het niet (bezet door een ander programma), dan false.
function registerShortcut(acc) {
  globalShortcut.unregisterAll();
  if (!acc || acc === 'none') return true;
  try {
    return globalShortcut.register(acc, toggleWidget);
  } catch {
    return false;
  }
}

function setShortcut(acc) {
  const old = config.shortcut;
  if (!registerShortcut(acc)) {
    registerShortcut(old);
    return { error: 'Deze combinatie is al in gebruik door een ander programma. Kies een andere.' };
  }
  config.shortcut = acc;
  saveConfig();
  tray.updateTray();
  return { ok: true };
}

// `keyInfo`: 'none', 'default' of de ingedrukte toetsen uit het instellingenscherm.
function chooseShortcut(keyInfo) {
  if (keyInfo === 'none') return setShortcut('none');
  if (keyInfo === 'default') return setShortcut(DEFAULT_SHORTCUT);
  const { accelerator, error } = toAccelerator(keyInfo, process.platform);
  return error ? { error } : setShortcut(accelerator);
}

// Bij het starten: de gekozen sneltoets, en anders de standaard.
function startShortcut() {
  if (!registerShortcut(config.shortcut)) registerShortcut(DEFAULT_SHORTCUT);
}

// Tijdens het opnemen van een nieuwe combinatie de huidige even uitzetten, anders vangt die de toetsen.
const pauseShortcut = (paused) => registerShortcut(paused ? 'none' : config.shortcut);

// ---------- instellingen ----------

const SETTERS = {
  // De widget zet het thema zelf in de CSS; 'system' volgt Windows of macOS.
  theme: (v) => {
    config.theme = rules.validTheme(v);
    send('theme', config.theme);
    saveConfig();
    tray.updateTray();
  },
  pillSize: setPillSize,
  resetSize,
  trayStatus: (v) => {
    config.trayStatus = rules.validTrayStatus(v);
    saveConfig();
    tray.updateTray();
    if (tray.statusOn() && getWindow() && !isVisible()) refresh(false); // verborgen: (weer) bijhouden
  },
  idleFade: (v) => {
    config.idleFade = rules.validFade(v);
    saveConfig();
    send('fade', config.idleFade);
    tray.updateTray();
  },
  hideInFullscreen: (v) => {
    config.hideInFullscreen = !!v;
    saveConfig();
    applyFullscreenHide();
    tray.updateTray();
  },
  alwaysOnTop: (v) => {
    config.alwaysOnTop = !!v;
    applyOnTop();
    saveConfig();
  },
  hook: (v) => claude.setHookEnabled(!!v),
  openClaude: (v) => {
    config.openClaude = !!v;
    saveConfig();
  },
  quietHours: (v) => {
    if (!v || typeof v !== 'object') return;
    config.quietHours = rules.mergeQuietHours(config, v);
    saveConfig();
  },
  notify: (v) => {
    if (!v || typeof v !== 'object') return;
    config.notify = rules.mergeNotify(config, v);
    saveConfig();
  },
};

function applySetting(key, value) {
  if (Object.hasOwn(SETTERS, key)) SETTERS[key](value);
}

// Alles wat het instellingenscherm toont.
function settingsSnapshot() {
  const desktop = IS_WINDOWS || IS_MAC;
  return {
    theme: config.theme,
    pillSize: pillPreset(config),
    trayStatus: rules.validTrayStatus(config.trayStatus),
    idleFade: rules.validFade(config.idleFade),
    hideInFullscreen: config.hideInFullscreen,
    hideInFullscreenAvailable: desktop,
    trayStatusAvailable: tray.available(),
    trayStatusMac: IS_MAC,
    sizeDefault: isDefaultSize(config),
    alwaysOnTop: config.alwaysOnTop,
    hookAvailable: claude.hookAvailable(),
    hook: claude.hookStatus(),
    openClaude: config.openClaude,
    openClaudeAvailable: desktop,
    notify: rules.notifyPrefs(config),
    notifyLabels: rules.NOTIFY_LABELS,
    version: app.getVersion(),
    packaged: app.isPackaged,
    updateText: updateText(),
    shortcut: config.shortcut,
    shortcutLabel: shortcutLabel(),
    quietHours: rules.quietHours(config),
    notificationsSupported: notify.supported(),
  };
}

module.exports = { applySetting, settingsSnapshot, shortcutLabel, chooseShortcut, startShortcut, pauseShortcut };
