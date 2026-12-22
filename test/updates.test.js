'use strict';
const test = require('node:test');
const assert = require('node:assert');
const Module = require('module');

// lib/updates.js laadt 'electron'; hier een nagemaakte, geïnstalleerde app.
const app = { isPackaged: true, getVersion: () => '1.9.3', getPath: () => '' };
const load = Module._load;
Module._load = (req, ...rest) => (req === 'electron' ? { app, shell: {} } : load(req, ...rest));
const { newer, describeUpdate, createUpdater } = require('../lib/updates');
Module._load = load;

test('versies vergelijken', () => {
  assert.strictEqual(newer('v1.10.0', '1.9.2'), true);
  assert.strictEqual(newer('1.1.0', '1.1.0'), false);
  assert.strictEqual(newer('1.0.9', '1.1.0'), false);
  assert.strictEqual(newer('2.0', '1.9.9'), true);
});

test('tekst in de instellingen: alleen "nieuwste versie" na een geslaagde controle', () => {
  const text = (check, update = null, packaged = true) => describeUpdate({ packaged, update, check });
  assert.strictEqual(text(null), 'Nog niet gecontroleerd');
  assert.strictEqual(text('busy'), 'Bezig met controleren…');
  assert.match(text('failed'), /niet gelukt/);
  assert.strictEqual(text('ok'), 'Je hebt de nieuwste versie');
  assert.match(text(null, null, false), /Ontwikkelversie/);
  assert.strictEqual(text('failed', { version: '2.0.0', status: 'ready' }), 'Versie 2.0.0 staat klaar');
  assert.strictEqual(text('ok', { version: '2.0.0', status: 'downloading' }), 'Versie 2.0.0 wordt gedownload');
  assert.strictEqual(text('ok', { version: '2.0.0', status: 'available' }), 'Versie 2.0.0 is beschikbaar');
});

// De controle via GitHub (Mac en Linux; Windows gebruikt electron-updater).
test('controleren: mislukt, daarna gelukt, daarna een nieuwe versie', async (t) => {
  const platform = Object.getOwnPropertyDescriptor(process, 'platform');
  Object.defineProperty(process, 'platform', { value: 'linux' });
  t.after(() => Object.defineProperty(process, 'platform', platform));
  t.mock.timers.enable({ apis: ['setTimeout'] }); // geen controle na 15 seconden
  const answers = [
    () => Promise.reject(new Error('geen verbinding')),
    () => Promise.resolve({ ok: false, status: 403 }),
    () => Promise.resolve({ ok: true, json: async () => ({ tag_name: 'v1.9.3' }) }),
    () => Promise.resolve({ ok: true, json: async () => ({ tag_name: 'v1.10.0', html_url: 'https://voorbeeld' }) }),
  ];
  t.mock.method(globalThis, 'fetch', () => answers.shift()());
  const log = [];
  const changes = [];
  const u = createUpdater((s) => changes.push(s), { log: (kind, message) => log.push(`${kind}: ${message}`) });
  assert.strictEqual(u.checkState(), null);
  const first = u.check();
  assert.strictEqual(u.checkState(), 'busy');
  assert.strictEqual(u.check(), first); // twee keer klikken: één controle
  await first;
  assert.strictEqual(u.checkState(), 'failed');
  await u.check();
  assert.strictEqual(u.checkState(), 'failed');
  assert.deepStrictEqual(log, [
    'bijwerken: Controleren op een nieuwe versie mislukt (geen verbinding)',
    'bijwerken: Controleren op een nieuwe versie mislukt (GitHub 403)',
  ]);
  await u.check();
  assert.strictEqual(u.checkState(), 'ok');
  assert.strictEqual(u.get(), null);
  await u.check();
  assert.deepStrictEqual(changes, [{ version: '1.10.0', status: 'available', url: 'https://voorbeeld' }]);
});
