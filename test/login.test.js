'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { loginScript, writeLoginScript, LOGIN_COMMAND } = require('../lib/login');

test('Mac: Terminal-script dat claude auth login start', () => {
  const s = loginScript('darwin');
  assert.strictEqual(s.name, 'inloggen.command'); // .command opent Terminal vanzelf
  assert.match(s.content, /^#!\/bin\/zsh\n/);
  assert.ok(s.content.includes(LOGIN_COMMAND));
  assert.strictEqual(LOGIN_COMMAND, 'claude auth login --claudeai'); // abonnement, geen API-sleutel
  assert.ok(s.content.includes('$HOME/.local/bin')); // standaardplek van de Claude Code-installatie
  assert.ok(!s.content.includes('\r'));
});

test('Windows: opdrachtvenster met Windows-regeleinden', () => {
  const s = loginScript('win32');
  assert.strictEqual(s.name, 'inloggen.cmd');
  const lines = s.content.split('\r\n');
  assert.strictEqual(lines[0], '@echo off');
  assert.ok(lines.includes(`call ${LOGIN_COMMAND} && (echo. & echo Gelukt. Je kunt dit venster sluiten; de widget werkt binnen een minuut weer.)`));
  assert.strictEqual(lines[lines.length - 1], ''); // eindigt met een regeleinde
  assert.ok(!/[^\r]\n/.test(s.content)); // geen losse \n
  assert.ok(/^[\x20-\x7e\r\n]*$/.test(s.content)); // alleen gewone tekens: cmd leest geen UTF-8
});

test('Linux: geen script (daar typ je het commando zelf)', () => {
  assert.strictEqual(loginScript('linux'), null);
  assert.strictEqual(writeLoginScript(os.tmpdir(), 'linux'), null);
});

test('script wordt uitvoerbaar weggeschreven, ook over een oud bestand heen', { skip: process.platform === 'win32' && 'bestandsrechten bestaan niet op Windows' }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cuw-login-'));
  fs.writeFileSync(path.join(dir, 'inloggen.command'), 'oud', { mode: 0o600 });
  const file = writeLoginScript(dir, 'darwin');
  assert.strictEqual(fs.readFileSync(file, 'utf8'), loginScript('darwin').content);
  assert.strictEqual(fs.statSync(file).mode & 0o777, 0o755);
});

test('Mac-script is geldige shell-code', { skip: process.platform === 'win32' && 'geen shell op Windows' }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cuw-login-'));
  const file = writeLoginScript(dir, 'darwin');
  const shell = ['/bin/zsh', '/bin/bash', '/bin/sh'].find((s) => fs.existsSync(s));
  execFileSync(shell, ['-n', file]); // alleen controleren, niet uitvoeren
});
