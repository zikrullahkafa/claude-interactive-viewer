'use strict';
// Alles wat de interface (renderer, via preload.js) aan het hoofdproces kan vragen.
// Slepen en formaat staan in main/move.js.

const { app, clipboard, ipcMain, shell } = require('electron');
const { projectUsage, bucketStarts } = require('../lib/projects');
const { productUsage, patterns } = require('../lib/history');
const { validFade, hasShortcut } = require('../lib/settings');
const { DEMO, IS_MAC, config, saveConfig, state, openRaw, openErrorLog } = require('./context');
const { getWindow, setExpanded, hideWidget } = require('./window');
const { updateTray, popupMenu } = require('./tray');
const { supported, showNotification } = require('./notify');
const { broadcast, refresh, measurements } = require('./measure');
const { installUpdate, checkUpdate } = require('./update');
const { openLogin, openLogCheck } = require('./claude');
const { applySetting, settingsSnapshot, shortcutLabel, chooseShortcut, pauseShortcut } = require('./settings');
const { exportReport } = require('./export');

const DAY = 86400e3;
const LINK_HOSTS = ['support.claude.com', 'code.claude.com', 'claude.com']; // bronnen onder de tips

// Verbergen met het kruisje: de eerste keer uitleggen hoe je hem terughaalt.
function hideWithHint() {
  hideWidget();
  if (config.hideHintShown || !supported()) return;
  config.hideHintShown = true;
  saveConfig();
  const where = IS_MAC ? 'klik op Claude Meter in de menubalk' : 'klik op het ringetje in het systeemvak (rechtsonder)';
  const keys = hasShortcut(config) ? ` of druk ${shortcutLabel()}` : '';
  showNotification('Claude Meter is verborgen', `Terughalen: ${where}${keys}.`);
}

function openLink(url) {
  try {
    const u = new URL(String(url));
    if (u.protocol === 'https:' && LINK_HOSTS.includes(u.hostname)) shell.openExternal(u.href);
  } catch {
    // ongeldige link: niets doen
  }
}

function registerIpc() {
  // ---------- stand en venster ----------
  ipcMain.handle('get-state', () => ({
    usage: state.usage, error: state.error, demo: DEMO, shortcut: shortcutLabel(), theme: config.theme, ackNews: config.ackNews,
    update: state.update, version: app.getVersion(), idleFade: validFade(config.idleFade),
  }));
  ipcMain.on('refresh', () => refresh(true));
  ipcMain.on('expand', () => setExpanded(true));
  ipcMain.on('collapse', () => setExpanded(false));
  ipcMain.on('hide', hideWithHint);
  ipcMain.on('quit', () => app.quit());
  ipcMain.on('context-menu', () => popupMenu(getWindow()));
  ipcMain.on('open-login', openLogin);
  ipcMain.on('install-update', installUpdate);
  ipcMain.on('ack-news', (_e, keys) => {
    if (!Array.isArray(keys)) return;
    config.ackNews = [...new Set([...(config.ackNews || []), ...keys.map(String)])];
    saveConfig();
    broadcast();
  });

  // ---------- tips: tekst kopiëren en bronnen openen ----------
  ipcMain.handle('copy-text', (_e, text) => clipboard.writeText(String(text || '').slice(0, 5000)));
  ipcMain.on('open-link', (_e, url) => openLink(url));

  // ---------- gegevens voor Mappen en Verloop ----------
  const weekAgo = () => Date.now() - 7 * DAY;
  ipcMain.handle('projects', (_e, sinceMs, bucket) =>
    projectUsage(Number.isFinite(sinceMs) && sinceMs > Date.now() - 62 * DAY ? sinceMs : weekAgo(), { bucket }));
  ipcMain.handle('product-usage', (_e, sinceMs, bucket) => {
    const since = Number.isFinite(sinceMs) ? sinceMs : weekAgo();
    const b = bucket === 'hour' ? 'hour' : 'day';
    const starts = bucketStarts(since, b);
    // Eén meting van vóór de periode erbij, zodat het eerste verschil klopt.
    return { starts, bucket: b, series: productUsage(measurements(since - DAY), starts, b === 'hour' ? 3600e3 : DAY) };
  });
  ipcMain.handle('patterns', () =>
    patterns(measurements(Date.now() - 28 * DAY), state.usage && state.usage.sevenDay ? state.usage.sevenDay.resetsAt : null));
  ipcMain.handle('history', (_e, sinceMs) => measurements(Number.isFinite(sinceMs) ? sinceMs : weekAgo()));

  // ---------- instellingen ----------
  ipcMain.handle('get-settings', () => settingsSnapshot());
  ipcMain.handle('set-setting', (_e, key, value) => {
    applySetting(key, value);
    updateTray();
    return settingsSnapshot();
  });
  ipcMain.on('set-theme', (_e, theme) => applySetting('theme', theme));
  ipcMain.handle('set-shortcut', (_e, keyInfo) => ({ ...chooseShortcut(keyInfo), settings: settingsSnapshot() }));
  ipcMain.on('pause-shortcut', (_e, paused) => pauseShortcut(paused));
  ipcMain.handle('check-update', async () => {
    await checkUpdate();
    return settingsSnapshot();
  });
  ipcMain.handle('test-notification', () => {
    if (!supported()) return { supported: false };
    showNotification('Testmelding van Claude Meter', 'Zo zien meldingen eruit. Klik erop om de widget te openen.');
    return { supported: true };
  });
  ipcMain.handle('export', async (_e, kind) => {
    try {
      return await exportReport(kind === 'pdf' ? 'pdf' : 'csv');
    } catch (err) {
      return { error: `Exporteren mislukt: ${err.message}` };
    }
  });
  ipcMain.on('open-raw', openRaw);
  ipcMain.on('open-logcheck', openLogCheck);
  ipcMain.on('open-errorlog', openErrorLog);
}

module.exports = { registerIpc };
