'use strict';
const test = require('node:test');
const assert = require('node:assert');
const f = require('../lib/format');

const MIN = 60e3;
const HOUR = 3600e3;
const DAY = 86400e3;
// Lokale tijd, zodat de tests in elke tijdzone hetzelfde geven: woensdag 23 december 2026, 10:00.
const NOW = new Date(2026, 11, 23, 10, 0).getTime();
const iso = (ms) => new Date(ms).toISOString();

test('kleur per niveau: groen, oranje vanaf 50%, rood vanaf 80%', () => {
  assert.deepStrictEqual([0, 49.9, 50, 79.9, 80, 100].map(f.level), ['lvl-ok', 'lvl-ok', 'lvl-warn', 'lvl-warn', 'lvl-crit', 'lvl-crit']);
});

test('getallen in het Nederlands', () => {
  assert.deepStrictEqual([999, 1500, 2.5e6, 3.21e9].map(f.formatTokens), ['999', '2k', '2,5 mln', '3,2 mld']);
  assert.deepStrictEqual([0, 9.876, 10, 1234.5].map(f.money), ['$0,00', '$9,88', '$10', '$1.235']);
  assert.deepStrictEqual([f.pctText({ percent: 41.6 }), f.pctText(null)], ['42%', '–']);
  assert.deepStrictEqual([f.share(1, 3), f.share(1, 0)], [33, 0]);
});

test('bovenkant van een grafiek: rond getal, nooit lager dan de hoogste waarde', () => {
  assert.deepStrictEqual([0, 0.7, 1, 1.1, 21, 26, 51, 101].map(f.niceMax), [1, 1, 1, 2, 25, 50, 100, 200]);
  for (let m = 0.003; m < 5000; m *= 1.37) assert.ok(f.niceMax(m) >= m && f.niceMax(m) <= m * 2.5 + 1e-9, String(m));
});

test('resttijd op de pil en in het paneel', () => {
  const left = (ms) => f.shortLeft(iso(NOW + ms), NOW);
  assert.deepStrictEqual([left(45 * MIN), left(2 * HOUR + 8 * MIN), left(3 * DAY + 14 * HOUR), left(-HOUR)], ['45m', '2u08', '3d14u', '0m']);
  assert.strictEqual(f.formatReset(iso(NOW + 2 * HOUR + 18 * MIN), true, NOW), '↻ 2u 18m · 12:18');
  assert.strictEqual(f.formatReset(iso(NOW + 2 * DAY), false, NOW), 'Reset over 2d 0u · vr 10:00');
  assert.strictEqual(f.formatReset(iso(NOW - 1), true, NOW), 'Wordt nu gereset');
  assert.strictEqual(f.formatReset(null), 'Nog niet gestart');
});

test('hoe lang geleden bijgewerkt', () => {
  const ago = (ms) => f.formatAgo(iso(NOW - ms), NOW);
  assert.deepStrictEqual([ago(10e3), ago(5 * MIN), ago(3 * HOUR)], ['Zojuist bijgewerkt', '5 min geleden', '3 uur geleden']);
  assert.strictEqual(f.formatAgo(null), 'Nog niet bijgewerkt');
});

test('tijd intypen: korte vormen mogen, onzin niet', () => {
  assert.deepStrictEqual(['9', '09', '930', '2215', '9:30', '9.30', ' 22:00 '].map(f.parseTime), ['09:00', '09:00', '09:30', '22:15', '09:30', '09:30', '22:00']);
  assert.deepStrictEqual(['', '24', '99', '9:75', 'vroeg', '12345'].map(f.parseTime), [null, null, null, null, null, null]);
});

test('tempo van je week', () => {
  const pace = (percent, daysLeft) => f.weekPace({ sevenDay: { percent, resetsAt: iso(NOW + daysLeft * DAY) } }, NOW);
  assert.strictEqual(f.weekPace(null, NOW), null);
  assert.strictEqual(f.weekPace({ sevenDay: { percent: 3, resetsAt: null } }, NOW), null);
  assert.match(pace(1, 6.9).text, /^Je week is net begonnen\. Reset op woensdag\.$/);
  assert.match(pace(30, 3.5).text, /^Op koers\./); // halverwege 30% → 60%
  assert.match(pace(45, 3.5).text, /^Krap\. In dit tempo zit je rond 90%/);
  const fast = pace(80, 3.5); // halverwege 80%: over 21 uur is de week op
  assert.strictEqual(fast.level, 'lvl-crit');
  assert.match(fast.text, /rond do 07:00 op, vóór de reset van zaterdag\.$/);
  assert.match(pace(100, 1).text, /^Weeklimiet bereikt\. Weer beschikbaar op donderdag\.$/);
});

test('periodes: vandaag, 30 dagen, en een week vanaf de laatste reset', () => {
  assert.strictEqual(f.periodStart('today', null, NOW), new Date(2026, 11, 23).getTime());
  assert.strictEqual(f.periodStart('30', null, NOW), NOW - 30 * DAY);
  assert.strictEqual(f.periodStart('week', null, NOW), NOW - 7 * DAY);
  assert.strictEqual(f.periodStart('week', iso(NOW + 2 * DAY), NOW), NOW - 5 * DAY);
  // Een oude stand met een reset van ver in de toekomst: nooit een begin na nu.
  assert.strictEqual(f.periodStart('week', iso(NOW + 9 * DAY), NOW), NOW - 5 * DAY);
});
