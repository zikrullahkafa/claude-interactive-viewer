'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { buildConfig } = require('../electron-builder.config');
const pkg = require('../package.json');

const SIGNED = {
  CSC_LINK: 'base64-van-het-certificaat',
  CSC_KEY_PASSWORD: 'wachtwoord',
  APPLE_API_KEY: '/tmp/AuthKey.p8',
  APPLE_API_KEY_ID: 'ABC123',
  APPLE_API_ISSUER: '00000000-0000-0000-0000-000000000000',
};

test('zonder certificaat: ad-hoc, precies zoals package.json', () => {
  const c = buildConfig({});
  assert.deepStrictEqual(c, pkg.build);
  assert.strictEqual(c.mac.identity, '-');
  assert.strictEqual(c.mac.hardenedRuntime, false);
});

test('met certificaat en API-sleutel: echt ondertekend en genotariseerd', () => {
  const c = buildConfig(SIGNED);
  assert.ok(!('identity' in c.mac)); // electron-builder zoekt dan het Developer ID-certificaat
  assert.strictEqual(c.mac.hardenedRuntime, true);
  assert.strictEqual(c.mac.notarize, true);
  assert.ok(fs.existsSync(path.join(__dirname, '..', c.mac.entitlements)));
  assert.strictEqual(c.mac.entitlementsInherit, c.mac.entitlements);
  // De rest blijft gelijk: zelfde dmg, zelfde appId (nodig voor het zelf bijwerken)
  assert.deepStrictEqual(c.mac.target, pkg.build.mac.target);
  assert.strictEqual(c.mac.extendInfo.LSUIElement, true);
  assert.strictEqual(c.appId, pkg.build.appId);
  assert.deepStrictEqual(c.dmg, pkg.build.dmg);
  assert.deepStrictEqual(c.win, pkg.build.win);
  assert.strictEqual(pkg.build.mac.identity, '-'); // package.json zelf niet aangepast
});

test('certificaat zonder volledige API-sleutel: duidelijke fout in plaats van een niet-genotariseerde app', () => {
  assert.throws(() => buildConfig({ ...SIGNED, APPLE_API_ISSUER: '' }), /APPLE_API_ISSUER ontbreekt/);
  assert.throws(() => buildConfig({ CSC_LINK: 'x' }), /APPLE_API_KEY, APPLE_API_KEY_ID, APPLE_API_ISSUER/);
  assert.throws(() => buildConfig({ ...SIGNED, CSC_KEY_PASSWORD: '' }), /CSC_KEY_PASSWORD/);
});

test('entitlements: alleen wat Electron nodig heeft', () => {
  const plist = fs.readFileSync(path.join(__dirname, '..', 'build', 'entitlements.mac.plist'), 'utf8');
  const keys = [...plist.matchAll(/<key>([^<]+)<\/key>/g)].map((m) => m[1]);
  assert.deepStrictEqual(keys, [
    'com.apple.security.cs.allow-jit',
    'com.apple.security.cs.allow-unsigned-executable-memory',
    'com.apple.security.cs.disable-library-validation',
  ]);
});
