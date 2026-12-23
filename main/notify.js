'use strict';
// Meldingen van het systeem. Welke er nodig zijn, bepaalt lib/alerts.js (getest).

const { Notification } = require('electron');
const alerts = require('../lib/alerts');
const { DEMO, config, saveConfig, asset } = require('./context');
const { showWidget, send } = require('./window');

const supported = () => Notification.isSupported();

function showNotification(title, body) {
  const n = new Notification({ title, body, icon: asset('icon.png'), silent: false });
  n.on('click', () => {
    showWidget();
    send('open-panel');
  });
  n.show();
}

function runAlerts(prev, curr) {
  if (DEMO || !supported()) return;
  // Stille uren: niets tonen en niets als gemeld onthouden, zodat drempelmeldingen daarna alsnog komen.
  if (alerts.inQuietHours(config.quietHours)) return;
  // Een bewaarde stand van uren geleden zegt niets over een reset van nu.
  const recent = prev && prev.fetchedAt && Date.now() - new Date(prev.fetchedAt).getTime() < 20 * 60 * 1000;
  const list = alerts.evaluate(recent ? prev : null, curr, config.notify, config.notified);
  if (!list.length) return;
  for (const a of list) {
    config.notified[a.key] = Date.now();
    showNotification(a.title, a.body);
  }
  config.notified = alerts.pruneSent(config.notified);
  saveConfig();
}

module.exports = { supported, showNotification, runAlerts };
