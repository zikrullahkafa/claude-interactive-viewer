'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { EventEmitter } = require('events');
const { spawn } = require('child_process');
const { startWatcher, watcherScript, RESTART_MS } = require('../lib/fullscreen');

// Nagemaakt PowerShell-proces: wat het "schrijft", komt via stdout binnen.
function fakeSpawn() {
  const child = new EventEmitter();
  child.stdout = new EventEmitter();
  child.kill = () => (child.killed = true);
  return { spawnFn: (cmd, args, opts) => Object.assign(child, { cmd, args, opts }), child };
}

test('meldt alleen wisselingen tussen volledig scherm en niet', () => {
  const { spawnFn, child } = fakeSpawn();
  const seen = [];
  const w = startWatcher((full, state) => seen.push([full, state]), { pid: 1234, spawnFn });
  assert.strictEqual(child.cmd, 'powershell.exe');
  assert.ok(child.opts.windowsHide);
  for (const chunk of ['5\r\n', '2\r', '\n3\r\n', '4\r\n', '5\r\n', '7\r\n', '6\r\n', 'onzin\r\n', '3\r\n']) child.stdout.emit('data', chunk);
  // 7 (Store-app op de voorgrond, zoals de Claude-app) en 6 (stille uren) tellen niet als volledig scherm.
  assert.deepStrictEqual(seen, [[false, 5], [true, 2], [false, 5], [true, 3]]);
  w.stop();
  assert.ok(child.killed);
});

test('stopt PowerShell onverwacht: opnieuw starten, en uiteindelijk de widget niet verborgen laten', () => {
  const started = [];
  const timers = [];
  const seen = [];
  const w = startWatcher((full, state) => seen.push([full, state]), {
    spawnFn: () => {
      const f = fakeSpawn();
      started.push(f.child);
      return f.child;
    },
    setTimer: (fn, ms) => timers.push({ fn, ms }),
    clearTimer: () => {},
  });
  started[0].stdout.emit('data', '3\r\n'); // game op volledig scherm: widget verborgen
  started[0].emit('exit', 1);
  assert.strictEqual(timers[0].ms, RESTART_MS);
  assert.deepStrictEqual(seen, [[true, 3]]); // nog niets melden: eerst opnieuw proberen
  timers[0].fn();
  assert.strictEqual(w.child, started[1]);
  started[1].stdout.emit('data', '3\r\n'); // nog steeds volledig scherm: geen dubbele melding
  assert.strictEqual(seen.length, 1);
  started[1].emit('exit', 1);
  timers[1].fn();
  started[2].emit('exit', 1);
  timers[2].fn();
  started[3].emit('exit', 1); // te vaak: opgeven en de widget terugzetten
  assert.strictEqual(timers.length, 3);
  assert.deepStrictEqual(seen, [[true, 3], [false, null]]);
});

test('zelf stoppen: niet opnieuw starten en niets melden', () => {
  const { spawnFn, child } = fakeSpawn();
  const seen = [];
  const w = startWatcher((full) => seen.push(full), { spawnFn, setTimer: () => assert.fail('niet opnieuw starten') });
  child.stdout.emit('data', '3\r\n');
  w.stop();
  child.emit('exit', 0);
  assert.deepStrictEqual(seen, [true]);
});

test('script controleert de app en de status', () => {
  const script = watcherScript(4321, 1500);
  assert.match(script, /Get-Process -Id 4321/);
  assert.match(script, /SHQueryUserNotificationState/);
  assert.match(script, /Start-Sleep -Milliseconds 1500/);
});

// Op Windows (ook op de GitHub-buildmachine): het echte PowerShell-lusje draaien.
test('Windows: echte controle geeft een status en stopt als de app stopt', { skip: process.platform !== 'win32' && 'alleen op Windows', timeout: 60000 }, async () => {
  // Lang genoeg in leven houden: PowerShell opstarten kan op de buildmachine ruim 8 s duren;
  // de test stopt het nep-programma zelf.
  const app = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 60000)']); // "Claude Meter"
  const states = [];
  const w = startWatcher((full, state) => states.push(state), { pid: app.pid, intervalMs: 300 });
  const exited = new Promise((resolve) => w.child.on('exit', resolve));
  const deadline = Date.now() + 40000;
  while (!states.length && Date.now() < deadline) await new Promise((r) => setTimeout(r, 200));
  assert.ok(states.length >= 1, 'geen status ontvangen');
  assert.ok(Number.isInteger(states[0]), String(states[0]));
  app.kill();
  const t = Date.now();
  await exited;
  w.stop(); // anders start hij het lusje opnieuw
  assert.ok(Date.now() - t < 15000, 'lusje stopt na de app');
});
