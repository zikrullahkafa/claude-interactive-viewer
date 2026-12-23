'use strict';
// Meten: de limieten ophalen, bewaren en doorgeven aan de widget, het systeemvak en de meldingen.
// Wanneer en hoe vaak er opgehaald wordt, staat in lib/refresher.js (getest).

const fs = require('fs');
const { fetchUsage } = require('../lib/usage');
const { demoUsage, demoHistory } = require('../lib/demo');
const { notificationsOn } = require('../lib/settings');
const { createRefresher, TIMING } = require('../lib/refresher');
const { DEMO, config, saveConfig, state, logEvent, failures, rawFile, history } = require('./context');
const { send, isVisible } = require('./window');
const { updateTray, statusOn } = require('./tray');
const { runAlerts } = require('./notify');

function broadcast() {
  send('usage', { usage: state.usage, error: state.error, ackNews: config.ackNews });
  updateTray();
}

const keepWatching = () => notificationsOn(config) || statusOn();

const refresher = createRefresher({
  fetch: () => (DEMO ? demoUsage() : fetchUsage({ log: logEvent })),
  onSuccess: ({ raw, ...usage }) => {
    const prevUsage = state.usage;
    state.usage = usage;
    runAlerts(prevUsage, usage);
    state.error = null;
    if (!DEMO) failures().success();
    // Ruw antwoord bewaren (bevat geen token): zo is te zien welke velden Anthropic meestuurt.
    if (raw) fs.writeFile(rawFile(), JSON.stringify(raw, null, 2), () => {});
    config.lastUsage = usage;
    saveConfig();
    if (!DEMO) history().append(usage);
  },
  onError: (err) => {
    state.error = { code: err.code || 'unknown', message: err.message };
    if (!DEMO) failures().failure(err);
  },
  onDone: broadcast,
  isVisible,
  keepWatching,
});
const refresh = (manual) => refresher.refresh(manual);

// macOS zet een verborgen app in App Nap: timers gaan dan minder vaak af en de stand in de
// menubalk kan achterlopen. App Nap uitzetten kan in Electron alleen met een energieslot dat ook
// de slaapstand van de Mac tegenhoudt (powerSaveBlocker): kost batterij, dus niet. In plaats
// daarvan verversen we zodra je kijkt (menu openen, muis op het icoon, widget tonen, ontwaken).
const refreshIfStale = () => !DEMO && refresher.refreshIfStale();

// Widget getoond: zo nodig meteen verversen, anders in elk geval de laatste stand tekenen.
function refreshOnShow() {
  if (refresher.sinceLastFetch() > TIMING.MIN_MANUAL_MS) refresh(false);
  else broadcast();
}

// Na het ontwaken: alleen als er iemand kijkt (widget, systeemvak of meldingen).
function refreshAfterWake() {
  if (!refresher.busy() && (isVisible() || keepWatching())) refresh(false);
}

// Eigen metingen sinds een tijdstip, voor de grafieken en de export.
const measurements = (sinceMs) => (DEMO ? demoHistory(sinceMs) : history().read(sinceMs));

module.exports = { broadcast, refresh, refreshIfStale, refreshOnShow, refreshAfterWake, refreshIn: refresher.refreshIn, measurements };
