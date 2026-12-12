'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createErrorLog, createFailureTracker, scrub, MAX_LINES } = require('../lib/errorlog');

const tmpFile = () => path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'cuw-log-')), 'foutenlogboek.txt');
const body = (log) => log.read().split('\n').filter((l) => l && !l.startsWith('#'));

test('tokens en sleutels komen nooit in het logboek', () => {
  const tok = 'sk-ant-oat01-' + 'a'.repeat(60);
  assert.strictEqual(scrub(`fout met ${tok} erin`), 'fout met [verborgen] erin');
  assert.strictEqual(scrub('Authorization: Bearer abc.def'), 'Authorization: Bearer [verborgen]');
  assert.strictEqual(scrub(`hex ${'0f'.repeat(40)}`), 'hex [verborgen]');
  // Paden en gewone meldingen blijven leesbaar
  assert.strictEqual(scrub('/Users/dopex/Library/Application Support/claude-usage-widget'), '/Users/dopex/Library/Application Support/claude-usage-widget');
  assert.strictEqual(scrub('regel\nmet  enters'), 'regel met enters');
});

test('regels krijgen tijd en soort; uitleg bovenaan', () => {
  const log = createErrorLog(tmpFile(), { now: () => new Date(2026, 11, 12, 9, 5, 3).getTime() });
  log.add('keychain', 'De Mac gaf geen toegang');
  const text = log.read();
  assert.match(text, /^# Claude Meter: foutenlogboek/);
  assert.match(text, /Bevat geen tokens/);
  assert.deepStrictEqual(body(log), ['2026-12-12 09:05:03  keychain      De Mac gaf geen toegang']);
});

test('logboek blijft klein: oudste regels gaan weg, uitleg blijft', () => {
  const log = createErrorLog(tmpFile());
  for (let i = 0; i < MAX_LINES + 50; i++) log.add('test', `regel ${i}`);
  const lines = body(log);
  assert.ok(lines.length <= MAX_LINES);
  assert.match(lines[lines.length - 1], /regel 449$/);
  assert.match(log.read(), /^# Claude Meter: foutenlogboek/);
  // Ook na opnieuw openen (nieuwe app-start) wordt correct verder geteld
  const again = createErrorLog(log.file);
  for (let i = 0; i < MAX_LINES; i++) again.add('test', `nieuw ${i}`);
  assert.ok(body(again).length <= MAX_LINES);
});

test('niet te schrijven logboek laat de widget niet haperen', () => {
  const log = createErrorLog(path.join(tmpFile(), 'bestaat-niet', 'x.txt'));
  assert.doesNotThrow(() => log.add('test', 'iets'));
  assert.strictEqual(log.read(), '');
});

test('aanhoudende fout: eerste keer, elk uur "nog steeds", en wanneer het weer lukt', () => {
  let t = new Date(2026, 11, 12, 10, 0).getTime();
  const lines = [];
  const tracker = createFailureTracker({ add: (k, m) => lines.push(`${k}: ${m}`) }, { now: () => t });
  const err = Object.assign(new Error('Geen verbinding met Anthropic.'), { code: 'network' });
  tracker.success(); // niets aan de hand: geen regel
  for (let i = 0; i < 30; i++) {
    tracker.failure(err);
    t += 60e3;
  }
  tracker.failure(err); // 10:30, nog geen uur
  t = new Date(2026, 11, 12, 11, 1).getTime();
  tracker.failure(err);
  const other = Object.assign(new Error('Te veel verzoeken; even wachten.'), { code: 'rate-limited' });
  tracker.failure(other);
  tracker.success();
  tracker.success(); // al hersteld: geen tweede regel
  assert.deepStrictEqual(lines, [
    'network: Geen verbinding met Anthropic.',
    'network: Nog steeds: Geen verbinding met Anthropic. (32 pogingen sinds 10:00)',
    'rate-limited: Te veel verzoeken; even wachten.',
    'hersteld: Weer gelukt na 33 mislukte pogingen (sinds 10:00)',
  ]);
});
