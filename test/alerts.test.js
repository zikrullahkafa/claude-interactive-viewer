'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { evaluate, pruneSent } = require('../lib/alerts');

const NOW = Date.parse('2026-10-24T12:00:00Z');
const H = 3600e3;
const usage = (f, w, extra = {}) => ({
  fiveHour: { percent: f, resetsAt: new Date(NOW + 2 * H).toISOString() },
  sevenDay: { percent: w, resetsAt: new Date(NOW + 1 * 86400e3).toISOString() },
  ...extra,
});
const keys = (list) => list.map((a) => a.kind);
const sentFrom = (list) => Object.fromEntries(list.map((x) => [x.key, NOW]));

test('drempels 5 uur en week, één keer per venster', () => {
  const a = evaluate(null, usage(85, 20), undefined, {}, NOW);
  assert.deepStrictEqual(keys(a), ['5h:80']);
  const sent = sentFrom(a);
  assert.deepStrictEqual(evaluate(null, usage(86, 20), undefined, sent, NOW), []);
  assert.deepStrictEqual(keys(evaluate(null, usage(92, 91), undefined, sent, NOW)), ['5h:90', 'wk:90']);
});

test('eerste meting al boven 90%: één melding, niet ook nog die van 80%', () => {
  const first = evaluate(null, usage(93, 95), undefined, {}, NOW);
  assert.deepStrictEqual(keys(first), ['5h:90', 'wk:90']);
  assert.match(first[0].body, /^Je hebt 90% /);
  // Zakt het daarna iets, dan komt 80% niet alsnog.
  assert.deepStrictEqual(evaluate(null, usage(89, 88), { pace: false }, sentFrom(first), NOW), []);
});

test('tempo: waarschuwen als de week te snel opraakt', () => {
  // 6 van de 7 dagen voorbij en 95%: haalt het net niet, maar >= 90% -> geen tempo-melding meer
  assert.deepStrictEqual(keys(evaluate(null, usage(0, 95), { week: false }, {}, NOW)), []);
  // halverwege de week al op 70% -> 140% verwacht
  const mid = { fiveHour: null, sevenDay: { percent: 70, resetsAt: new Date(NOW + 3.5 * 86400e3).toISOString() } };
  assert.deepStrictEqual(keys(evaluate(null, mid, undefined, {}, NOW)), ['pace']);
});

test('resets, nieuwe velden en verlopend tegoed', () => {
  const prev = { fiveHour: { percent: 95, resetsAt: 'oud' }, sevenDay: { percent: 60, resetsAt: 'oudw' } };
  const curr = usage(3, 2, {
    newFields: [{ key: 'amber_cistern_offer' }],
    other: [{ key: 'iguana_necktie', label: 'Cloudsessietegoed', expires: true, remainingDollars: 91.25, resetsAt: new Date(NOW + 2 * 86400e3).toISOString() }],
  });
  assert.deepStrictEqual(keys(evaluate(prev, curr, undefined, {}, NOW)), ['reset5h', 'resetwk', 'news:amber_cistern_offer', 'credit:iguana_necktie']);
  assert.deepStrictEqual(evaluate(prev, curr, { reset: false, news: false, credit: false }, {}, NOW), []);
});

// Aparte weeklimieten per model, zoals lib/usage.js ze doorgeeft: { Fable: { percent, resetsAt }, … }
const models = (o) => ({ models: Object.entries(o).map(([name, m]) => ({ key: name.toLowerCase(), name, ...m })) });

test('weeklimiet per model: elk één keer per drempel', () => {
  const week = (percent, micro = '100000') => ({ percent, resetsAt: iso(NOW + 3 * 86400e3 - 1, micro) });
  const first = evaluate(null, usage(10, 20, models({ Fable: week(82.4), Sonnet: week(95) })), undefined, {}, NOW);
  assert.deepStrictEqual(keys(first), ['model-fable:80', 'model-sonnet:90']);
  assert.strictEqual(first[0].title, 'Weeklimiet Fable op 82%');
  assert.strictEqual(first[0].body, 'Is hij vol, dan kun je met een ander model verder. Reset op dinsdag.');
  let sent = sentFrom(first);
  // Volgende meting: resettijd een fractie anders, Fable iets verder: niets nieuws.
  assert.deepStrictEqual(evaluate(null, usage(10, 20, models({ Fable: week(84, '900000'), Sonnet: week(96, '900000') })), undefined, sent, NOW), []);
  const ninety = evaluate(null, usage(10, 20, models({ Fable: week(91), Sonnet: week(97) })), undefined, sent, NOW);
  assert.deepStrictEqual(keys(ninety), ['model-fable:90']);
  sent = { ...sent, ...sentFrom(ninety) };
  // Een week later telt het opnieuw.
  const later = models({ Fable: { percent: 81, resetsAt: iso(NOW + 10 * 86400e3, '100000') } });
  assert.deepStrictEqual(keys(evaluate(null, usage(10, 20, later), undefined, sent, NOW + 7 * 86400e3)), ['model-fable:80']);
});

test('weeklimiet per model: niets als je account die niet heeft of de melding uit staat', () => {
  assert.deepStrictEqual(evaluate(null, usage(10, 20, models({ Opus: { percent: 0, resetsAt: null } })), undefined, {}, NOW), []);
  assert.deepStrictEqual(evaluate(usage(10, 20), usage(10, 20), undefined, {}, NOW), [], 'bewaarde stand van een oudere versie');
  const full = usage(10, 20, models({ Fable: { percent: 100, resetsAt: null } }));
  assert.deepStrictEqual(evaluate(null, full, { model: false }, {}, NOW), []);
  // Zonder resettijd: wel melden, zonder dag, en niet bij elke meting opnieuw.
  const a = evaluate(null, full, undefined, {}, NOW);
  assert.strictEqual(a[0].body, 'Is hij vol, dan kun je met een ander model verder.');
  assert.deepStrictEqual(evaluate(null, full, undefined, sentFrom(a), NOW + 3 * 60e3), []);
});

test('modellimiet gereset: apart gemeld, maar niet samen met de gewone week', () => {
  const fable = (percent, days) => models({ Fable: { percent, resetsAt: days == null ? null : new Date(NOW + days * 86400e3).toISOString() } });
  const only = { fiveHour: false, week: false, pace: false };
  const prev = usage(10, 50, fable(92, 0));
  // Na een reset geeft Anthropic soms nog geen nieuwe resettijd.
  for (const days of [7, null]) {
    const reset = evaluate(prev, usage(10, 50, fable(0, days)), only, {}, NOW);
    assert.deepStrictEqual(keys(reset), ['reset-model-fable']);
    assert.strictEqual(reset[0].title, 'Weeklimiet Fable is gereset');
  }
  assert.deepStrictEqual(evaluate(usage(10, 50, fable(40, 0)), usage(10, 50, fable(1, 7)), only, {}, NOW), [], 'stond niet hoog: niets melden');
  assert.deepStrictEqual(evaluate(prev, usage(10, 50, fable(1, 7)), { ...only, model: false }, {}, NOW), []);
  const newWeek = usage(10, 1, fable(1, 7));
  newWeek.sevenDay.resetsAt = new Date(NOW + 8 * 86400e3).toISOString();
  assert.deepStrictEqual(keys(evaluate(prev, newWeek, only, {}, NOW)), ['resetwk']);
});

// Zoals Anthropic de resettijd stuurt: tot op de microseconde, elke meting een fractie anders.
const iso = (ms, micro) => new Date(ms).toISOString().replace(/\.\d+Z$/, `.${micro}+00:00`);

test('verschuivende resettijd: geen nieuwe melding binnen hetzelfde venster', () => {
  const at = NOW + 2 * H - 1;
  const m = (pct, micro) => ({ fiveHour: { percent: pct, resetsAt: iso(at, micro) }, sevenDay: { percent: 85, resetsAt: iso(NOW + 86400e3 - 1, micro) } });
  const first = evaluate(null, m(81, '943648'), undefined, {}, NOW);
  assert.deepStrictEqual(keys(first), ['5h:80', 'wk:80']);
  let sent = sentFrom(first);
  // Volgende metingen: zelfde venster, resettijd een fractie anders.
  for (const micro of ['512301', '999999', '000417']) {
    assert.deepStrictEqual(evaluate(null, m(83, micro), undefined, sent, NOW + 3 * 60e3), []);
  }
  // Pas bij 90% de volgende drempel, en die ook maar één keer.
  const ninety = evaluate(null, m(91, '120000'), undefined, sent, NOW);
  assert.deepStrictEqual(keys(ninety), ['5h:90']);
  sent = { ...sent, ...sentFrom(ninety) };
  assert.deepStrictEqual(evaluate(null, m(92, '777777'), undefined, sent, NOW), []);
  // Nieuw 5-uursvenster (5 uur later): weer een melding bij 80%.
  const next = { ...m(82, '100000'), fiveHour: { percent: 82, resetsAt: iso(at + 5 * H, '100000') } };
  assert.deepStrictEqual(keys(evaluate(null, next, undefined, sent, NOW + 5 * H)), ['5h:80']);
});

test('meldingen van vóór deze versie tellen mee', () => {
  const sent = { '5h:80:2026-10-24T14:00:00.000Z': NOW, 'wk:80:2026-10-25T12:00:00.000Z': NOW };
  const curr = { fiveHour: { percent: 84, resetsAt: '2026-10-24T13:59:59.943648+00:00' }, sevenDay: { percent: 81, resetsAt: '2026-10-25T11:59:59.943679+00:00' } };
  assert.deepStrictEqual(evaluate(null, curr, undefined, sent, NOW), []);
});

test('reset: niet door een verschuivende resettijd, wel bij een nieuw venster', () => {
  const prev = { fiveHour: { percent: 95, resetsAt: '2026-10-24T13:59:59.943648+00:00' }, sevenDay: { percent: 60, resetsAt: '2026-10-25T11:59:59.943679+00:00' } };
  const jitter = { fiveHour: { percent: 94, resetsAt: '2026-10-24T13:59:59.512000+00:00' }, sevenDay: { percent: 59, resetsAt: '2026-10-25T11:59:59.512000+00:00' } };
  const only = { fiveHour: false, week: false, pace: false }; // alleen resets bekijken
  assert.deepStrictEqual(evaluate(prev, jitter, only, {}, NOW), []);
  const idle = { fiveHour: { percent: 0, resetsAt: null }, sevenDay: prev.sevenDay };
  const reset = evaluate(prev, idle, only, {}, NOW + 2 * H);
  assert.deepStrictEqual(keys(reset), ['reset5h']);
  assert.deepStrictEqual(evaluate(prev, idle, only, sentFrom(reset), NOW + 2 * H), [], 'één keer');
});

test('oude sleutels verdwijnen', () => {
  assert.deepStrictEqual(pruneSent({ a: NOW - 20 * 86400e3, b: NOW - 86400e3 }, NOW), { b: NOW - 86400e3 });
});
