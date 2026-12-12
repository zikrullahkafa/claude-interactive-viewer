'use strict';
// Foutenlogboek: korte regels over wat er misging (en wanneer het weer lukte), zodat een probleem
// achteraf te volgen is. Leesbare tekst in <userData>/foutenlogboek.txt, hooguit MAX_LINES regels.
// Nooit tokens of inhoud: alleen onze eigen meldingen, en alles wat op een sleutel lijkt, wordt
// weggepoetst voordat het in het bestand komt.

const fs = require('fs');

const MAX_LINES = 400;
const TRIM_TO = 300;
const STILL_FAILING_MS = 60 * 60 * 1000; // bij een aanhoudende fout: hooguit elk uur een regel
const HEADER = [
  '# Claude Meter: foutenlogboek',
  '# Wat er misging bij het ophalen van je limieten, en wanneer het weer lukte.',
  '# Bevat geen tokens, wachtwoorden of inhoud van gesprekken; je kunt het veilig delen.',
];

// Tokens en andere sleutels onherkenbaar maken. Paden (met /) blijven leesbaar.
function scrub(text) {
  return String(text == null ? '' : text)
    .replace(/\s+/g, ' ')
    .replace(/sk-ant-[\w-]+/g, '[verborgen]')
    .replace(/Bearer\s+\S+/gi, 'Bearer [verborgen]')
    .replace(/[A-Za-z0-9_\-+=]{40,}/g, '[verborgen]')
    .trim()
    .slice(0, 400);
}

const pad = (n) => String(n).padStart(2, '0');
function stamp(ms) {
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}
const clock = (ms) => stamp(ms).slice(11, 16);

function createErrorLog(file, { now = () => Date.now() } = {}) {
  let count = null; // aantal regels in het bestand (pas geteld bij de eerste keer schrijven)

  function ensure() {
    if (count !== null) return;
    try {
      count = fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).length;
    } catch {
      fs.writeFileSync(file, `${HEADER.join('\n')}\n`);
      count = HEADER.length;
    }
  }

  // Oudste regels weg, de uitleg bovenaan blijft staan.
  function trim() {
    const lines = fs.readFileSync(file, 'utf8').split('\n').filter(Boolean);
    const body = lines.filter((l) => !l.startsWith('#')).slice(-TRIM_TO);
    fs.writeFileSync(file, `${[...HEADER, ...body].join('\n')}\n`);
    count = HEADER.length + body.length;
  }

  function add(kind, message) {
    try {
      ensure();
      fs.appendFileSync(file, `${stamp(now())}  ${scrub(kind).padEnd(12)}  ${scrub(message)}\n`);
      if (++count > MAX_LINES) trim();
    } catch {
      // Logboek niet te schrijven: nooit de widget laten haperen om een logregel.
    }
  }

  function read() {
    try {
      return fs.readFileSync(file, 'utf8');
    } catch {
      return '';
    }
  }

  // Zorgt dat het bestand bestaat (om te openen), ook als er nog nooit iets misging.
  function touch() {
    try {
      ensure();
    } catch { /* niet te schrijven */ }
    return file;
  }

  return { add, read, touch, file };
}

// Houdt bij of het ophalen mislukt, zodat niet elke poging een regel wordt: de eerste fout,
// een andere fout, elk uur "nog steeds" en de eerste keer dat het weer lukt.
function createFailureTracker(log, { now = () => Date.now() } = {}) {
  let streak = null; // { code, message, since, count, logged }

  function failure(err) {
    const code = (err && err.code) || 'onbekend';
    const message = (err && err.message) || String(err);
    const t = now();
    if (streak && streak.code === code && streak.message === message) {
      streak.count++;
      if (t - streak.logged >= STILL_FAILING_MS) {
        streak.logged = t;
        log.add(code, `Nog steeds: ${message} (${streak.count} pogingen sinds ${clock(streak.since)})`);
      }
      return;
    }
    streak = { code, message, since: streak ? streak.since : t, count: (streak ? streak.count : 0) + 1, logged: t };
    log.add(code, message);
  }

  function success() {
    if (!streak) return;
    const n = streak.count;
    log.add('hersteld', `Weer gelukt na ${n} mislukte ${n === 1 ? 'poging' : 'pogingen'} (sinds ${clock(streak.since)})`);
    streak = null;
  }

  return { failure, success };
}

module.exports = { createErrorLog, createFailureTracker, scrub, MAX_LINES };
