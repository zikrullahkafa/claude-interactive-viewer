'use strict';
// Nieuwe versies: lib/updates.js doet het werk, hier alleen de koppeling met menu en venster.

const { app } = require('electron');
const { createUpdater, describeUpdate } = require('../lib/updates');
const { state, logEvent } = require('./context');
const { send } = require('./window');
const { updateTray } = require('./tray');

let updater = null;

function startUpdater() {
  updater = createUpdater((s) => {
    state.update = s;
    updateTray();
    send('update', s);
  }, { log: logEvent });
}

const installUpdate = () => updater && updater.install();
const checkUpdate = async () => updater && updater.check();
const updateText = () => describeUpdate({ packaged: app.isPackaged, update: state.update, check: updater && updater.checkState() });

module.exports = { startUpdater, installUpdate, checkUpdate, updateText };
