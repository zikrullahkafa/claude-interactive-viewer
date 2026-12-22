'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { writeFileSafe, readJson } = require('../lib/safefile');

const dir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'cuw-s-'));

test('schrijft en vervangt, zonder resten', () => {
  const d = dir();
  const file = path.join(d, 'widget.json');
  writeFileSafe(file, '{"a":1}');
  writeFileSafe(file, '{"a":2}');
  assert.deepStrictEqual(readJson(file), { data: { a: 2 }, problem: null });
  assert.deepStrictEqual(fs.readdirSync(d), ['widget.json']);
});

test('gaat het schrijven mis, dan blijft het oude bestand heel', (t) => {
  const d = dir();
  const file = path.join(d, 'widget.json');
  writeFileSafe(file, '{"theme":"light"}');
  t.mock.method(fs, 'fsyncSync', () => {
    throw new Error('schijf vol');
  });
  assert.throws(() => writeFileSafe(file, '{"theme":"dark"}'), /schijf vol/);
  assert.deepStrictEqual(readJson(file).data, { theme: 'light' });
  assert.deepStrictEqual(fs.readdirSync(d), ['widget.json']); // geen half bestand ernaast
});

test('lezen: eerste start is geen probleem, een kapot bestand wel', () => {
  const file = path.join(dir(), 'widget.json');
  assert.deepStrictEqual(readJson(file), { data: null, problem: null });
  for (const text of ['{\n  "theme": "li', '', 'null', '[1]']) {
    fs.writeFileSync(file, text);
    const r = readJson(file);
    assert.strictEqual(r.data, null);
    assert.ok(r.problem, JSON.stringify(text));
  }
});
