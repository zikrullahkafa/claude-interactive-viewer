'use strict';
const test = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { checkRelease, expectedFiles } = require('../scripts/check-release');

const V = '2.3.4';

// Map zoals de workflow hem uit de conceptrelease downloadt.
function release() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cuw-r-'));
  for (const { yml, installer } of expectedFiles(V)) {
    const content = `inhoud van ${installer}`;
    const sum = crypto.createHash('sha512').update(content).digest('base64');
    fs.writeFileSync(path.join(dir, installer), content);
    fs.writeFileSync(path.join(dir, `${installer}.blockmap`), 'x');
    fs.writeFileSync(path.join(dir, yml), `version: ${V}\nfiles:\n  - url: ${installer}\n    sha512: ${sum}\n    size: 1\npath: ${installer}\nsha512: ${sum}\nreleaseDate: '2026-12-22T00:00:00.000Z'\n`);
  }
  return dir;
}

test('volledige release: geen problemen', async () => {
  assert.deepStrictEqual(expectedFiles(V).map((f) => f.installer), ['Claude-Meter-Setup-2.3.4.exe', 'Claude-Meter-2.3.4.dmg']);
  assert.deepStrictEqual(await checkRelease(release(), V), []);
});

test('mislukte Mac-bouw: elk ontbrekend bestand wordt genoemd', async () => {
  const dir = release();
  for (const f of ['Claude-Meter-2.3.4.dmg', 'Claude-Meter-2.3.4.dmg.blockmap', 'latest-mac.yml']) fs.rmSync(path.join(dir, f));
  assert.deepStrictEqual(await checkRelease(dir, V), [
    'Claude-Meter-2.3.4.dmg ontbreekt', 'Claude-Meter-2.3.4.dmg.blockmap ontbreekt', 'latest-mac.yml ontbreekt',
  ]);
});

test('beschadigd bestand of verkeerde versie', async () => {
  const dir = release();
  fs.appendFileSync(path.join(dir, 'Claude-Meter-Setup-2.3.4.exe'), '!');
  assert.deepStrictEqual(await checkRelease(dir, V), ['Windows: de controlesom van Claude-Meter-Setup-2.3.4.exe klopt niet met latest.yml']);
  const old = release();
  const yml = path.join(old, 'latest-mac.yml');
  fs.writeFileSync(yml, fs.readFileSync(yml, 'utf8').replaceAll('2.3.4', '2.3.3'));
  assert.deepStrictEqual(await checkRelease(old, V), [
    'latest-mac.yml: versie 2.3.3 in plaats van 2.3.4',
    'latest-mac.yml: verwijst naar Claude-Meter-2.3.3.dmg in plaats van Claude-Meter-2.3.4.dmg',
  ]);
});
