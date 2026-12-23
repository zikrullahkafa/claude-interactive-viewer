'use strict';
// Verbergen tijdens volledig scherm (games, presentaties, video's).
// Windows: SHQueryUserNotificationState zegt of er een programma op volledig scherm draait; dezelfde
// controle waarmee Windows zelf meldingen tegenhoudt. Zonder native modules: een klein PowerShell-lusje
// dat elke 2 seconden kijkt en alleen bij een wijziging iets schrijft. Het stopt vanzelf als Claude
// Meter niet meer draait (ook na een crash). macOS regelt het zelf: zie visibleOnFullScreen in main.js.

const { spawn } = require('child_process');
const { createReloadLimiter } = require('./refresher');

// QUNS_BUSY (2): programma op volledig scherm, QUNS_RUNNING_D3D_FULL_SCREEN (3): game in exclusief
// volledig scherm, QUNS_PRESENTATION_MODE (4): presentatiemodus. Bewust niet QUNS_APP (7): dat is
// elke Store-app op de voorgrond, en de Claude-app is er een.
const FULLSCREEN_STATES = new Set([2, 3, 4]);

function watcherScript(parentPid, intervalMs) {
  return `
$ErrorActionPreference = 'SilentlyContinue'
Add-Type -Namespace ClaudeMeter -Name Shell -MemberDefinition '[DllImport("shell32.dll")] public static extern int SHQueryUserNotificationState(out int state);'
$last = -1
while ($true) {
  if (-not (Get-Process -Id ${Number(parentPid)} -ErrorAction SilentlyContinue)) { exit }
  $state = 0
  [void][ClaudeMeter.Shell]::SHQueryUserNotificationState([ref]$state)
  if ($state -ne $last) { [Console]::Out.WriteLine($state); [Console]::Out.Flush(); $last = $state }
  Start-Sleep -Milliseconds ${Number(intervalMs)}
}
`;
}

const RESTART_MS = 5000;

// Roept onChange(opVolledigScherm, windowsStatus) aan bij de eerste meting en bij elke wisseling.
// Stopt PowerShell onverwacht, dan start het lusje opnieuw (hooguit 3 keer per 10 minuten). Lukt dat
// niet, dan melden we "geen volledig scherm" (status null): anders bleef de widget verborgen.
function startWatcher(onChange, {
  pid = process.pid, intervalMs = 2000, spawnFn = spawn, setTimer = setTimeout, clearTimer = clearTimeout,
} = {}) {
  const encoded = Buffer.from(watcherScript(pid, intervalMs), 'utf16le').toString('base64');
  const restarts = createReloadLimiter();
  let child = null;
  let full = null;
  let stopped = false;
  let timer = null;

  const report = (now, state) => {
    if (now === full) return;
    full = now;
    onChange(now, state);
  };
  const giveUp = () => {
    if (!stopped && full) report(false, null);
  };

  function start() {
    let buf = '';
    child = spawnFn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded], {
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    child.stdout.on('data', (d) => {
      buf += d;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const state = parseInt(buf.slice(0, i), 10);
        buf = buf.slice(i + 1);
        if (Number.isFinite(state)) report(FULLSCREEN_STATES.has(state), state);
      }
    });
    child.on('error', giveUp); // geen PowerShell: dan gewoon niet automatisch verbergen
    child.on('exit', () => {
      if (stopped) return;
      if (restarts.allow()) timer = setTimer(start, RESTART_MS);
      else giveUp();
    });
  }
  start();

  return {
    get child() {
      return child;
    },
    stop() {
      stopped = true;
      clearTimer(timer);
      try {
        child.kill();
      } catch {
        // al gestopt
      }
    },
  };
}

module.exports = { startWatcher, watcherScript, FULLSCREEN_STATES, RESTART_MS };
