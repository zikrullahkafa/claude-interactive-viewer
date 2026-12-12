'use strict';
// Wanneer en hoe vaak de widget de limieten ophaalt. Los van Electron, zodat het getest kan
// worden (test/refresher.test.js); main.js geeft de echte onderdelen mee: ophalen, wat er met
// het resultaat gebeurt, of de widget zichtbaar is, en (in de tests) een nepklok.
//
// Regels:
// - Nooit twee metingen tegelijk (anders vernieuwen ze allebei het token).
// - Eén meting duurt hooguit FETCH_LIMIT_MS. Vroeger kon een vastgelopen stap (sleutelhanger op
//   de Mac) het verversen voorgoed tegenhouden: de widget leek bevroren.
// - Zichtbaar elke POLL_MS; verborgen alleen als er iets bij te houden is (meldingen, stand in
//   menubalk/systeemvak), en dan hooguit elke HIDDEN_POLL_MS. Na een 429 BACKOFF_MS wachten,
//   na een tijdelijke fout (netwerk, sleutelhanger, inloggen, time-out) na RETRY_MS opnieuw.
// - Zelf op "verversen" klikken: hooguit eens per MIN_MANUAL_MS.
// - Verversen als je kijkt (menu, muis op het icoon): alleen als de stand ouder is dan STALE_MS
//   en niet tijdens de pauze na een 429. Zo telt macOS' App Nap (trage timers) niet.

const TIMING = Object.freeze({
  POLL_MS: 3 * 60 * 1000, // het endpoint is streng met rate limits
  HIDDEN_POLL_MS: 5 * 60 * 1000,
  BACKOFF_MS: 10 * 60 * 1000,
  RETRY_MS: 60 * 1000,
  MIN_MANUAL_MS: 15 * 1000,
  STALE_MS: 2 * 60 * 1000,
  FETCH_LIMIT_MS: 3 * 60 * 1000,
});

// Fouten waarbij opnieuw inloggen helpt (zie lib/usage.js); het paneel toont dan Inloggen.
const LOGIN_CODES = Object.freeze(['expired', 'login-needed', 'forbidden', 'no-credentials']);
// Tijdelijke fouten: na een minuut opnieuw proberen in plaats van na de gewone wachttijd.
const RETRY_CODES = Object.freeze([...LOGIN_CODES, 'network', 'keychain', 'timeout']);

// Wachttijd tot de volgende meting, na deze uitkomst (err = null bij succes).
function nextDelay(err, timing = TIMING) {
  if (!err) return timing.POLL_MS;
  if (err.code === 'rate-limited') return timing.BACKOFF_MS;
  if (RETRY_CODES.includes(err.code)) return timing.RETRY_MS;
  return timing.POLL_MS;
}

// Geeft een fout (code 'timeout') als de meting te lang duurt.
function withTimeLimit(promise, ms, { setTimer = setTimeout, clearTimer = clearTimeout } = {}) {
  let timer;
  const limit = new Promise((_, reject) => {
    timer = setTimer(() => {
      const err = new Error('Ophalen duurde te lang. De widget probeert het over een minuut opnieuw.');
      err.code = 'timeout';
      reject(err);
    }, ms);
  });
  return Promise.race([Promise.resolve(promise), limit]).finally(() => clearTimer(timer));
}

/**
 * @param {object} o
 * @param {() => Promise<any>|any} o.fetch      één meting
 * @param {(result) => void} o.onSuccess        resultaat verwerken (fout hierin telt als mislukte meting)
 * @param {(err) => void} o.onError
 * @param {() => void} [o.onDone]               na elke meting (en bij een te snelle klik): tonen
 * @param {() => boolean} o.isVisible           widget zichtbaar?
 * @param {() => boolean} o.keepWatching        verborgen toch bijhouden (meldingen, menubalk)?
 */
function createRefresher({
  fetch, onSuccess, onError, onDone = () => {}, isVisible, keepWatching,
  now = Date.now, setTimer = setTimeout, clearTimer = clearTimeout, timing = TIMING,
}) {
  let lastFetch = 0;
  let lastError = null;
  let inFlight = null;
  let timer = null;

  function schedule(delay) {
    clearTimer(timer);
    timer = null;
    const visible = !!isVisible();
    if (!visible && !keepWatching()) return; // verborgen en niets bij te houden: bij tonen weer
    timer = setTimer(() => refresh(false), visible ? delay : Math.max(delay, timing.HIDDEN_POLL_MS));
  }

  async function run() {
    lastFetch = now();
    clearTimer(timer);
    timer = null;
    try {
      const result = await withTimeLimit(fetch(), timing.FETCH_LIMIT_MS, { setTimer, clearTimer });
      onSuccess(result);
      lastError = null;
    } catch (err) {
      lastError = err || new Error('onbekende fout');
      onError(lastError);
    }
    onDone();
    schedule(nextDelay(lastError, timing));
  }

  // manual: de gebruiker klikte op verversen. Geeft de lopende meting terug als die er al is.
  function refresh(manual = false) {
    if (inFlight) return inFlight;
    if (manual && now() - lastFetch < timing.MIN_MANUAL_MS) {
      onDone();
      return Promise.resolve();
    }
    inFlight = run().finally(() => (inFlight = null));
    return inFlight;
  }

  // De gebruiker kijkt (menu open, muis op het icoon): alleen verversen als het nodig is.
  function refreshIfStale() {
    if (inFlight) return false;
    const age = now() - lastFetch;
    if (age < timing.STALE_MS) return false;
    if (lastError && lastError.code === 'rate-limited' && age < timing.BACKOFF_MS) return false;
    refresh(false);
    return true;
  }

  // Over ms opnieuw meten in plaats van op het gewone tijdstip (bijv. na het inlogvenster).
  function refreshIn(ms) {
    clearTimer(timer);
    timer = setTimer(() => refresh(false), ms);
  }

  return {
    refresh,
    refreshIfStale,
    refreshIn,
    busy: () => !!inFlight,
    lastFetch: () => lastFetch,
    sinceLastFetch: () => now() - lastFetch,
    scheduled: () => timer !== null,
  };
}

// Herladen na een gecrasht venster: hooguit max keer per windowMs, anders een eindeloze lus.
function createReloadLimiter({ max = 3, windowMs = 10 * 60 * 1000, now = Date.now } = {}) {
  let times = [];
  return {
    allow() {
      const t = now();
      times = times.filter((x) => t - x < windowMs);
      if (times.length >= max) return false;
      times.push(t);
      return true;
    },
  };
}

module.exports = { TIMING, LOGIN_CODES, RETRY_CODES, nextDelay, withTimeLimit, createRefresher, createReloadLimiter };
