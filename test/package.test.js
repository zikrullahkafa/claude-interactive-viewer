'use strict';
// Elk bestand dat de app laadt, moet in het installatiebestand zitten (package.json → build.files).
// Ontbreekt er één, dan werkt alles in de ontwikkelversie maar start de geïnstalleerde app niet.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const { files, extraResources } = require('../package.json').build;
const rel = (f) => path.relative(ROOT, f).split(path.sep).join('/');
const packed = (f) => files.some((p) => (p.endsWith('/**') ? f.startsWith(p.slice(0, -2)) : f === p));

// Alle bestanden die vanaf `file` geladen worden, met require of vanuit een HTML-pagina.
function reachable(file, seen = new Set()) {
  if (seen.has(file)) return seen;
  assert.ok(fs.existsSync(file), `${rel(file)} bestaat`);
  seen.add(file);
  const text = fs.readFileSync(file, 'utf8');
  const found = file.endsWith('.html')
    ? [...text.matchAll(/<(?:script|link)[^>]+(?:src|href)="([^"]+)"/g)].map((m) => path.join(path.dirname(file), m[1]))
    : file.endsWith('.js') ? [...text.matchAll(/require\('(\.{1,2}\/[^']+)'\)/g)].map((m) => require.resolve(path.join(path.dirname(file), m[1]))) : [];
  for (const f of found) reachable(f, seen);
  return seen;
}

test('alles wat de app laadt, zit in het installatiebestand', () => {
  const app = new Set();
  for (const start of ['main.js', 'preload.js', 'renderer/index.html']) reachable(path.join(ROOT, start), app);
  const names = [...app].map(rel);
  assert.ok(names.length > 20, `${names.length} bestanden gevonden`);
  assert.deepStrictEqual(names.filter((f) => !packed(f)), []);
  assert.strictEqual(extraResources, undefined);
});

test('elk script van de interface staat in index.html', () => {
  const html = fs.readFileSync(path.join(ROOT, 'renderer', 'index.html'), 'utf8');
  const scripts = fs.readdirSync(path.join(ROOT, 'renderer')).filter((f) => f.endsWith('.js'));
  assert.deepStrictEqual(scripts.filter((f) => !html.includes(`src="${f}"`)), []);
});
