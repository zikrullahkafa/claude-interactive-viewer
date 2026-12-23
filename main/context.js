'use strict';
// Wat alle onderdelen van het hoofdproces delen: instellingen, laatste stand, foutenlogboek en
// bestanden. Geen enkel ander bestand in main/ wordt hier geladen, dus iedereen mag dit gebruiken.

const { app, shell } = require('electron');
const path = require('path');
const { createSettings } = require('../lib/settings');
const { createHistory } = require('../lib/history');
const { createErrorLog, createFailureTracker } = require('../lib/errorlog');

const DEMO = process.argv.includes('--demo');
const IS_MAC = process.platform === 'darwin';
const IS_WINDOWS = process.platform === 'win32';

const ROOT = path.join(__dirname, '..');
const asset = (name) => path.join(ROOT, 'assets', name);
const userFile = (name) => path.join(app.getPath('userData'), name);

// Foutenlogboek (lib/errorlog.js): wat er misging en wanneer het weer lukte. Niet in de demo.
let errorLogStore = null;
let failureTracker = null;
const errorLog = () => (errorLogStore ||= createErrorLog(userFile('foutenlogboek.txt')));
const logEvent = (kind, message) => !DEMO && errorLog().add(kind, message);
const failures = () => (failureTracker ||= createFailureTracker({ add: logEvent }));
const openErrorLog = () => !DEMO && shell.openPath(errorLog().touch());

// Laatste antwoord van Anthropic (bevat geen token): zo is te zien welke velden er zijn.
const rawFile = () => userFile('laatste-antwoord.json');
const openRaw = () => !DEMO && shell.openPath(rawFile());

let historyStore = null;
const history = () => (historyStore ||= createHistory(userFile('limietverloop.jsonl')));

const settings = createSettings(() => userFile('widget.json'), { log: logEvent });

// Laatste stand, bijgewerkt door main/measure.js (usage, error) en main.js (update).
const state = {
  usage: null,
  error: null, // { code, message } van de laatste mislukte meting, of null
  update: null, // nieuwe versie (lib/updates.js), of null
};

module.exports = {
  DEMO, IS_MAC, IS_WINDOWS, ROOT, asset, userFile,
  config: settings.config, loadConfig: settings.load, saveConfig: settings.save, state,
  logEvent, failures, openErrorLog, rawFile, openRaw, history,
};
