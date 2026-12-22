'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { TIMING, nextDelay, withTimeLimit, createRefresher, createReloadLimiter } = require('../lib/refresher');

// Nepklok met timers: de tests bepalen zelf wanneer de tijd verstrijkt.
function fakeClock() {
  let t = 1_000_000;
  let id = 0;
  const timers = new Map();
  const clock = {
    now: () => t,
    setTimer: (fn, ms) => {
      timers.set(++id, { fn, at: t + ms });
      return id;
    },
    clearTimer: (h) => timers.delete(h),
    pending: () => [...timers.values()].map((x) => x.at - t).sort((a, b) => a - b),
    // Tijd vooruitzetten en afgelopen timers uitvoeren (op volgorde), daarna beloftes laten lopen.
    async advance(ms) {
      const end = t + ms;
      for (;;) {
        const due = [...timers.entries()].filter(([, x]) => x.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
        if (!due) break;
        timers.delete(due[0]);
        t = due[1].at;
        due[1].fn();
        await flush();
      }
      t = end;
      await flush();
    },
  };
  return clock;
}
const flush = () => new Promise((r) => setImmediate(r));

const ok = { fiveHour: { percent: 10 } };
const fail = (code) => Object.assign(new Error(code), { code });

// Refresher met nepklok; fetch is een lijst met uitkomsten (of een functie).
function setup({ results = [], visible = true, keepWatching = false } = {}) {
  const clock = fakeClock();
  const log = { fetches: 0, success: 0, errors: [], done: 0 };
  const state = { visible, keepWatching };
  const r = createRefresher({
    fetch: () => {
      const next = results[log.fetches++];
      if (typeof next === 'function') return next();
      if (next instanceof Error) return Promise.reject(next);
      return Promise.resolve(next === undefined ? ok : next);
    },
    onSuccess: () => log.success++,
    onError: (e) => log.errors.push(e.code),
    onDone: () => log.done++,
    isVisible: () => state.visible,
    keepWatching: () => state.keepWatching,
    now: clock.now,
    setTimer: clock.setTimer,
    clearTimer: clock.clearTimer,
  });
  return { r, clock, log, state };
}

test('wachttijd na een meting', () => {
  assert.strictEqual(nextDelay(null), TIMING.POLL_MS);
  assert.strictEqual(nextDelay(fail('rate-limited')), TIMING.BACKOFF_MS);
  for (const code of ['network', 'keychain', 'timeout', 'expired', 'login-needed', 'forbidden', 'no-credentials']) {
    assert.strictEqual(nextDelay(fail(code)), TIMING.RETRY_MS, code);
  }
  assert.strictEqual(nextDelay(fail('http')), TIMING.POLL_MS);
});

test('vastgelopen meting: na de tijdslimiet een fout en gaat het verversen gewoon door', { timeout: 5000 }, async () => {
  // Eerste meting komt nooit klaar (zoals een onbeantwoorde vraag van macOS), de tweede wel.
  const { r, clock, log } = setup({ results: [() => new Promise(() => {}), ok] });
  r.refresh();
  await flush();
  assert.ok(r.busy());
  await clock.advance(TIMING.FETCH_LIMIT_MS);
  assert.deepStrictEqual(log.errors, ['timeout']);
  assert.ok(!r.busy());
  assert.deepStrictEqual(clock.pending(), [TIMING.RETRY_MS]); // over een minuut opnieuw
  await clock.advance(TIMING.RETRY_MS);
  assert.strictEqual(log.success, 1);
  assert.strictEqual(log.fetches, 2);
});

test('nooit twee metingen tegelijk', async () => {
  let release;
  const { r, log } = setup({ results: [() => new Promise((res) => (release = res))] });
  const a = r.refresh();
  const b = r.refresh();
  const c = r.refresh(true);
  assert.strictEqual(a, b);
  assert.strictEqual(a, c);
  assert.strictEqual(r.refreshIfStale(), false);
  release(ok);
  await a;
  assert.strictEqual(log.fetches, 1);
});

test('zichtbaar: elke 3 minuten; na een 429 tien minuten pauze', async () => {
  const { r, clock, log } = setup({ results: [ok, fail('rate-limited'), ok] });
  await r.refresh();
  assert.deepStrictEqual(clock.pending(), [TIMING.POLL_MS]);
  await clock.advance(TIMING.POLL_MS);
  assert.deepStrictEqual(log.errors, ['rate-limited']);
  assert.deepStrictEqual(clock.pending(), [TIMING.BACKOFF_MS]);
  await clock.advance(TIMING.BACKOFF_MS);
  assert.strictEqual(log.success, 2);
});

test('verborgen: niets ophalen, tenzij er iets bij te houden is (dan hooguit elke 5 minuten)', async () => {
  const hidden = setup({ visible: false });
  await hidden.r.refresh();
  assert.deepStrictEqual(hidden.clock.pending(), []);

  const watching = setup({ visible: false, keepWatching: true, results: [ok, fail('network')] });
  await watching.r.refresh();
  assert.deepStrictEqual(watching.clock.pending(), [TIMING.HIDDEN_POLL_MS]);
  await watching.clock.advance(TIMING.HIDDEN_POLL_MS);
  // Ook na een tijdelijke fout niet vaker dan elke 5 minuten zolang hij verborgen is
  assert.deepStrictEqual(watching.clock.pending(), [TIMING.HIDDEN_POLL_MS]);
});

test('zelf verversen: hooguit eens per 15 seconden, wel steeds tonen', async () => {
  const { r, clock, log } = setup();
  await r.refresh(true);
  await r.refresh(true);
  assert.strictEqual(log.fetches, 1);
  assert.strictEqual(log.done, 2); // de tweede klik toont de bestaande stand
  await clock.advance(TIMING.MIN_MANUAL_MS);
  await r.refresh(true);
  assert.strictEqual(log.fetches, 2);
});

test('verversen als je kijkt: alleen als de stand ouder is dan 2 minuten', async () => {
  const { r, clock, log } = setup({ visible: false });
  await r.refresh();
  await clock.advance(TIMING.STALE_MS - 1000);
  assert.strictEqual(r.refreshIfStale(), false);
  await clock.advance(1000);
  assert.strictEqual(r.refreshIfStale(), true);
  await flush();
  assert.strictEqual(log.fetches, 2);
});

test('verversen als je kijkt: niet tijdens de pauze na een 429', async () => {
  const { r, clock, log } = setup({ visible: false, results: [fail('rate-limited'), ok] });
  await r.refresh();
  await clock.advance(TIMING.STALE_MS);
  assert.strictEqual(r.refreshIfStale(), false);
  await clock.advance(TIMING.BACKOFF_MS - TIMING.STALE_MS);
  assert.strictEqual(r.refreshIfStale(), true);
  await flush();
  assert.strictEqual(log.fetches, 2);
});

test('pauze na een 429 geldt ook voor zelf klikken en tonen', async () => {
  const { r, clock, log } = setup({ results: [fail('rate-limited'), ok] });
  await r.refresh();
  for (let i = 0; i < 10; i++) {
    await clock.advance(20 * 1000);
    await r.refresh(true); // klikken
    await r.refresh(false); // tonen, ontwaken
  }
  assert.strictEqual(log.fetches, 1);
  assert.strictEqual(log.done, 21); // wel elke keer de stand tonen
  assert.deepStrictEqual(clock.pending(), [TIMING.BACKOFF_MS - 200 * 1000]); // de geplande meting blijft staan
  await clock.advance(TIMING.BACKOFF_MS - 200 * 1000);
  assert.strictEqual(log.success, 1);
});

test('getoond tijdens de pauze: na de pauze alsnog ophalen', async () => {
  const { r, clock, log, state } = setup({ visible: false, results: [fail('rate-limited'), ok] });
  await r.refresh();
  assert.deepStrictEqual(clock.pending(), []); // verborgen en niets bij te houden
  await clock.advance(4 * 60 * 1000);
  state.visible = true;
  await r.refresh();
  assert.strictEqual(log.fetches, 1);
  assert.deepStrictEqual(clock.pending(), [TIMING.BACKOFF_MS - 4 * 60 * 1000]);
  await clock.advance(TIMING.BACKOFF_MS - 4 * 60 * 1000);
  assert.strictEqual(log.success, 1);
});

test('vraagt Anthropic om langer te wachten, dan duurt de pauze langer (hooguit een uur)', async () => {
  const limited = (ms) => Object.assign(fail('rate-limited'), { retryAfterMs: ms });
  assert.strictEqual(nextDelay(limited(0)), TIMING.BACKOFF_MS);
  assert.strictEqual(nextDelay(limited(25 * 60 * 1000)), 25 * 60 * 1000);
  assert.strictEqual(nextDelay(limited(86400e3)), TIMING.MAX_BACKOFF_MS);
  const { r, clock, log } = setup({ results: [limited(25 * 60 * 1000), ok] });
  await r.refresh();
  await clock.advance(20 * 60 * 1000);
  await r.refresh(true);
  assert.strictEqual(r.refreshIfStale(), false);
  assert.strictEqual(log.fetches, 1);
});

test('fout bij het tonen houdt het verversen niet tegen', async () => {
  const clock = fakeClock();
  const r = createRefresher({
    fetch: () => ok, onSuccess: () => {}, onError: () => {},
    onDone: () => {
      throw new Error('venster weg');
    },
    isVisible: () => true, keepWatching: () => false, now: clock.now, setTimer: clock.setTimer, clearTimer: clock.clearTimer,
  });
  await assert.rejects(r.refresh(), /venster weg/);
  assert.ok(!r.busy());
  assert.deepStrictEqual(clock.pending(), [TIMING.POLL_MS]);
});

test('na het inlogvenster over 30 seconden opnieuw, in plaats van op het gewone tijdstip', async () => {
  const { r, clock, log } = setup({ results: [fail('login-needed'), ok] });
  await r.refresh();
  assert.deepStrictEqual(clock.pending(), [TIMING.RETRY_MS]);
  r.refreshIn(30 * 1000);
  assert.deepStrictEqual(clock.pending(), [30 * 1000]); // de oude timer is vervangen
  await clock.advance(30 * 1000);
  assert.strictEqual(log.success, 1);
});

test('fout bij het verwerken telt als mislukte meting en houdt het verversen niet tegen', async () => {
  const clock = fakeClock();
  const errors = [];
  const r = createRefresher({
    fetch: () => ok,
    onSuccess: () => {
      throw Object.assign(new Error('schijf vol'), { code: 'disk' });
    },
    onError: (e) => errors.push(e.code),
    isVisible: () => true,
    keepWatching: () => false,
    now: clock.now,
    setTimer: clock.setTimer,
    clearTimer: clock.clearTimer,
  });
  await r.refresh();
  assert.deepStrictEqual(errors, ['disk']);
  assert.deepStrictEqual(clock.pending(), [TIMING.POLL_MS]);
});

test('withTimeLimit: snelle meting gaat gewoon door en ruimt de timer op', async () => {
  const clock = fakeClock();
  const v = await withTimeLimit(Promise.resolve(42), 1000, clock);
  assert.strictEqual(v, 42);
  assert.deepStrictEqual(clock.pending(), []);
  await assert.rejects(withTimeLimit(Promise.reject(fail('network')), 1000, clock), { code: 'network' });
});

test('herladen na een crash: hooguit 3 keer per 10 minuten', () => {
  let t = 0;
  const lim = createReloadLimiter({ now: () => t });
  assert.deepStrictEqual([lim.allow(), lim.allow(), lim.allow(), lim.allow()], [true, true, true, false]);
  t += 10 * 60 * 1000;
  assert.strictEqual(lim.allow(), true);
});
