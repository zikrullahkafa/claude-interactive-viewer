'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const s = require('../lib/settings');
const alerts = require('../lib/alerts');

const tmpFile = () => path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'cuw-set-')), 'map', 'widget.json');

test('eerste start: standaardwaarden, en bewaren maakt de map aan', () => {
  const file = tmpFile();
  const logged = [];
  const a = s.createSettings(() => file, { log: (...x) => logged.push(x) });
  a.load();
  assert.deepStrictEqual(a.config, s.defaults());
  assert.deepStrictEqual(logged, [], 'geen bestand is geen fout');
  a.config.theme = 'light';
  a.save();
  const b = s.createSettings(() => file);
  const sameObject = b.config;
  b.load();
  assert.strictEqual(b.config.theme, 'light');
  assert.strictEqual(b.config, sameObject, 'andere modules houden hetzelfde object vast');
});

test('onleesbaar bestand: standaard gebruiken, melden, en de hook niet opnieuw aanbieden', () => {
  const file = tmpFile();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, '{ "theme": "li');
  const logged = [];
  const a = s.createSettings(() => file, { log: (kind) => logged.push(kind) });
  a.load();
  assert.strictEqual(a.config.theme, 'dark');
  assert.strictEqual(a.config.hookOffered, true);
  assert.deepStrictEqual(logged, ['instellingen']);
});

test('instellingen van vóór versie 1.3.2: pilgrootte wordt een schaal', () => {
  const file = tmpFile();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify({ pillSize: 'large' }));
  const a = s.createSettings(() => file);
  a.load();
  assert.strictEqual(a.config.pillScale, 1.2);
  assert.ok(!('pillSize' in a.config));
});

test('onbekende waarden worden de standaard', () => {
  assert.deepStrictEqual([s.validTheme('light'), s.validTheme('roze'), s.validTheme(undefined)], ['light', 'dark', 'dark']);
  assert.deepStrictEqual([s.validFade('off'), s.validFade(3)], ['off', 'light']);
  assert.deepStrictEqual([s.validTrayStatus('off'), s.validTrayStatus('x')], ['off', 'both']);
  assert.deepStrictEqual([s.hasShortcut({ shortcut: 'Ctrl+M' }), s.hasShortcut({ shortcut: 'none' }), s.hasShortcut({})], [true, false, false]);
});

test('stille uren en meldingen: alleen wat je meegeeft verandert', () => {
  const config = { quietHours: { enabled: true, from: '21:00', to: '07:00' }, notify: { pace: false } };
  assert.deepStrictEqual(s.mergeQuietHours(config, { to: '06:30' }), { enabled: true, from: '21:00', to: '06:30' });
  assert.deepStrictEqual(s.mergeQuietHours(config, { from: 'vroeg', enabled: false }), { enabled: false, from: '21:00', to: '07:00' });
  assert.deepStrictEqual(s.mergeQuietHours({}, {}), { enabled: false, from: '22:00', to: '08:00' });
  const notify = s.mergeNotify(config, { week: false, onzin: true });
  assert.deepStrictEqual(notify, { ...alerts.DEFAULTS, pace: false, week: false });
  assert.strictEqual(s.notificationsOn(config), true);
  assert.strictEqual(s.notificationsOn({ notify: Object.fromEntries(Object.keys(alerts.DEFAULTS).map((k) => [k, false])) }), false);
});

test('elke soort melding heeft een schakelaar', () => {
  assert.deepStrictEqual(s.NOTIFY_LABELS.map(([k]) => k).sort(), Object.keys(alerts.DEFAULTS).sort());
});
