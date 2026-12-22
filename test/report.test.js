'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { buildDays, buildWeeks, toCsv, toHtml } = require('../lib/report');

const D = 86400e3;
const d0 = new Date(2026, 9, 19).getTime(); // maandag 19 okt, lokale tijd
const points = [
  { t: d0 + 9 * 3600e3, f: 10, w: 10, p: { chat: 50, cowork: 50 } },
  { t: d0 + 10 * 3600e3, f: 30, w: 20, p: { chat: 50, cowork: 50 } }, // +5 chat, +5 cowork
  { t: d0 + D + 9 * 3600e3, f: 5, w: 20, p: { chat: 50, cowork: 50 } },
  { t: d0 + D + 10 * 3600e3, f: 15, w: 30, p: { chat: 20, cowork: 80 } }, // chat 10->6 (0), cowork 10->24 (+14)
];

test('dagen en weken uit metingen', () => {
  const local = { starts: [d0, d0 + D, d0 + 2 * D], series: [{ values: [{ cost: 1.5, tokens: 100 }, { cost: 0, tokens: 0 }, { cost: 0, tokens: 0 }] }] };
  const days = buildDays(points, d0, d0 + 2 * D + 1, local);
  assert.strictEqual(days.length, 3);
  assert.deepStrictEqual([days[0].weekEnd, days[0].fivePeak, days[0].used.chat, days[0].used.cowork], [20, 30, 5, 5]);
  assert.deepStrictEqual([days[1].used.chat, days[1].used.cowork], [0, 14]);
  assert.strictEqual(days[0].local.cost, 1.5);
  assert.strictEqual(days[2].measured, false);

  const reset = new Date(d0 + 6 * D + 9 * 3600e3).toISOString(); // zondag 09:00
  const weeks = buildWeeks(points, local, reset, d0 + 2 * D, 2);
  assert.strictEqual(weeks.length, 2);
  assert.strictEqual(weeks[0].maxWeek, 30);
  assert.strictEqual(weeks[0].used.cowork, 19);
  assert.strictEqual(weeks[0].busiest, d0 + D);
  assert.strictEqual(weeks[1].maxWeek, null);

  const csv = toCsv(days);
  assert.ok(csv.startsWith('﻿Datum;'));
  assert.match(csv, /2026-10-19;20,0;30,0;5,0;5,0;0,0;0,0;10,0;1,50;100/);

  const html = toHtml({ days, weeks, folders: [{ name: 'Map <x>', source: 'Code', cost: 1.5, tokens: 100, sessions: 1 }], plan: 'pro', generatedAt: new Date(), firstMeasurement: points[0].t });
  assert.match(html, /Per week/);
  assert.match(html, /Map &lt;x&gt;/); // namen worden ge-escaped
});

// Vier weken gelijkmatig verbruik met een reset op zaterdag 11:45, elk uur gemeten.
function fourWeeks() {
  const end = new Date(2026, 10, 14, 11, 45).getTime(); // na de overgang naar de wintertijd (25 oktober)
  const from = end - 28 * D;
  const pts = [];
  for (let t = from; t < end; t += 3600e3) {
    const inWeek = ((t - from) % (7 * D)) / (7 * D);
    pts.push({ t, f: 10, w: Math.round(inWeek * 700) / 10, p: { cowork: 80, chat: 20 } });
  }
  return { end, from, pts };
}

test('de resetdag telt niet in twee weken mee', () => {
  const { end, from, pts } = fourWeeks();
  const weeks = buildWeeks(pts, null, new Date(end).toISOString(), end - 1);
  assert.strictEqual(weeks.length, 4);
  for (const w of weeks) {
    // Hoogste stand 69,6%: de producten samen moeten daar per week op uitkomen (afronding: 0,1 per dag).
    const sum = Object.values(w.used).reduce((a, v) => a + v, 0);
    assert.ok(Math.abs(sum - w.maxWeek) < 1, `${new Date(w.start).toISOString()}: ${sum} bij hoogste stand ${w.maxWeek}`);
    assert.ok(w.busiest >= w.start - D && w.busiest < w.end);
  }
  const days = buildDays(pts, from, end - 1, null);
  const perDay = days.reduce((a, d) => a + d.usedTotal, 0);
  const perWeek = weeks.reduce((a, w) => a + Object.values(w.used).reduce((x, v) => x + v, 0), 0);
  assert.ok(Math.abs(perDay - perWeek) < 2, `dagen samen ${perDay}, weken samen ${perWeek}`);
});

test('lokale API-waarde: elk uur in precies één week en één dag', () => {
  const { end, from } = fourWeeks();
  const starts = [];
  for (let t = Math.floor(from / 3600e3) * 3600e3 + 3600e3; t < end; t += 3600e3) starts.push(t);
  const local = { starts, series: [{ values: starts.map(() => ({ cost: 1, tokens: 10 })) }] };
  const weeks = buildWeeks([], local, new Date(end).toISOString(), end - 1);
  assert.strictEqual(weeks.reduce((a, w) => a + w.local.cost, 0), starts.length);
  assert.deepStrictEqual(weeks.map((w) => w.local.cost), [168, 168, 168, 168]);
  const days = buildDays([], from, end - 1, local);
  assert.strictEqual(days.reduce((a, d) => a + d.local.tokens, 0), starts.length * 10);
});
