'use strict';
// Bewaart bij elke meting de limietpercentages, zodat de widget een verloop kan tekenen.
// Anthropic geeft alleen de huidige stand terug; de geschiedenis bouwen we zelf op.
// Eén JSON-regel per meting in <userData>/limietverloop.jsonl, maximaal 62 dagen terug:
//   t   tijdstip (ms)
//   f   5-uurslimiet (%)            fr  resettijd daarvan (ms, op de minuut)
//   w   weeklimiet (%)              wr  resettijd daarvan
//   p   verdeling van het weekverbruik over producten (%)
//   o   weeklimiet Opus (%)         s   weeklimiet Sonnet (%)    (alleen als je account die heeft)
// fr, wr, o en s zijn er in december 2026 bij gekomen; oudere regels hebben ze niet.

const fs = require('fs');
const { writeFileSafe } = require('./safefile');

const KEEP_MS = 62 * 86400e3;
const MIN_GAP_MS = 5 * 60 * 1000; // vaker opslaan voegt niets toe

const round1 = (v) => Math.round(v * 10) / 10;

// De resettijd verschuift per meting een fractie (zie lib/alerts.js): op de minuut afronden.
function resetMinute(limit) {
  const t = limit && limit.resetsAt ? Date.parse(limit.resetsAt) : NaN;
  return Number.isFinite(t) ? Math.round(t / 60e3) * 60e3 : undefined; // undefined: niet in de regel
}

function createHistory(file) {
  let last = null;

  function read(sinceMs = 0) {
    let text = '';
    try {
      text = fs.readFileSync(file, 'utf8');
    } catch {
      return [];
    }
    const out = [];
    for (const line of text.split('\n')) {
      if (!line) continue;
      try {
        const s = JSON.parse(line);
        if (s.t >= sinceMs) out.push(s);
      } catch { /* kapotte regel overslaan */ }
    }
    return out;
  }

  function append(usage, now = Date.now()) {
    if (!usage || !usage.fiveHour || !usage.sevenDay) return false;
    const snap = {
      t: now,
      f: round1(usage.fiveHour.percent),
      w: round1(usage.sevenDay.percent),
      fr: resetMinute(usage.fiveHour),
      wr: resetMinute(usage.sevenDay),
      o: usage.sevenDayOpus ? round1(usage.sevenDayOpus.percent) : undefined,
      s: usage.sevenDaySonnet ? round1(usage.sevenDaySonnet.percent) : undefined,
    };
    // Verdeling van het weekverbruik over producten (aandelen in procenten).
    if (usage.products && usage.products.rows) {
      snap.p = Object.fromEntries(usage.products.rows.map((r) => [r.key, r.percent]));
    }
    if (last === null) {
      const prev = read(now - KEEP_MS);
      last = prev[prev.length - 1] || {};
      if (prev.length && prev[0].t < now - KEEP_MS + 86400e3) prune(prev);
    }
    const same = ['f', 'w', 'o', 's'].every((k) => last[k] === snap[k]) && JSON.stringify(last.p) === JSON.stringify(snap.p);
    if (same && now - last.t < MIN_GAP_MS * 6) return false; // niets veranderd: hooguit elk half uur
    if (!same && now - last.t < MIN_GAP_MS && last.t) return false;
    try {
      fs.appendFileSync(file, `${JSON.stringify(snap)}\n`);
      last = snap;
      return true;
    } catch {
      return false;
    }
  }

  // Oude metingen weggooien zodat het bestand niet blijft groeien.
  function prune(prev) {
    const keep = prev.filter((s) => s.t >= Date.now() - KEEP_MS);
    try {
      writeFileSafe(file, keep.map((s) => JSON.stringify(s)).join('\n') + (keep.length ? '\n' : ''));
    } catch { /* volgende keer opnieuw */ }
  }

  return { read, append };
}

// Begon er tussen deze twee metingen een nieuwe week? Aan de resettijd te zien (ook als de nieuwe
// week al verder is dan de oude was), anders aan een daling van het weekpercentage.
function isWeekReset(a, b) {
  if (a.wr && b.wr && Math.abs(b.wr - a.wr) > 86400e3) return true;
  return b.w < a.w - 1;
}

// Hoeveel procent van de weeklimiet elk product per bakje (dag, uur, ...) verbruikte.
// Per meting: weekpercentage x aandeel van het product = absoluut verbruik van dat product deze week.
// Dat zijn afgeronde getallen, dus de uitkomst schommelt iets, ook zonder verbruik. Daarom telt alleen
// wat boven de hoogste stand van deze week uitkomt; elke stijging optellen gaf tot 40% te veel.
// starts: begin van elk bakje, oplopend (mogen verschillend lang zijn); lastMs: lengte van het laatste.
function productUsage(points, starts, lastMs) {
  const series = new Map();
  const idx = (t) => {
    let i = starts.length - 1;
    while (i > 0 && starts[i] > t) i--;
    return t >= starts[0] && t < starts[starts.length - 1] + lastMs ? i : -1;
  };
  let top = {}; // product -> hoogste stand deze week
  let newWeek = false; // reset gezien: een product zonder stand begint bij 0
  points.forEach((b, i) => {
    if (i > 0 && isWeekReset(points[i - 1], b)) {
      top = {};
      newWeek = true;
    }
    if (!b.p) return;
    const bi = idx(b.t);
    for (const [key, share] of Object.entries(b.p)) {
      const now = (b.w * share) / 100;
      const before = top[key] ?? (newWeek ? 0 : now); // eerste meting: onbekend wat ervoor was
      top[key] = Math.max(before, now);
      if (bi < 0) continue;
      if (!series.has(key)) series.set(key, new Array(starts.length).fill(0));
      series.get(key)[bi] += Math.max(0, now - before);
    }
  });
  return [...series].map(([key, values]) => ({ key, values: values.map(round1) }));
}

const BLOCK_H = 2; // uren per vakje in de heatmap
const MAX_GAP_MS = 6 * 3600e3; // langer geen metingen: niet te zeggen wanneer het verbruik viel

/**
 * Patronen uit de eigen metingen:
 *  - heat[dag 0=ma..6=zo][blok 0..11]: verbruikte procentpunten weeklimiet per dag/tijdvak
 *  - vergelijking van deze week met vorige week op hetzelfde moment na de reset
 * @param {object[]} points  metingen {t, w}
 * @param {string|null} weekResetAt  resets_at van de huidige week (uit de laatste meting)
 */
function patterns(points, weekResetAt, now = Date.now()) {
  const heat = Array.from({ length: 7 }, () => new Array(24 / BLOCK_H).fill(0));
  let covered = 0;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    if (b.t - a.t > MAX_GAP_MS) continue;
    covered += b.t - a.t;
    const delta = isWeekReset(a, b) ? b.w : Math.max(0, b.w - a.w); // na een weekreset telt alles opnieuw
    if (!delta) continue;
    const d = new Date(b.t);
    heat[(d.getDay() + 6) % 7][Math.floor(d.getHours() / BLOCK_H)] += delta;
  }

  let compare = null;
  if (weekResetAt && points.length) {
    const weekStart = new Date(weekResetAt).getTime() - 7 * 86400e3;
    const ref = now - 7 * 86400e3; // zelfde moment vorige week
    const near = points.reduce((best, p) => (Math.abs(p.t - ref) < Math.abs((best ? best.t : Infinity) - ref) ? p : best), null);
    const prevWeek = points.filter((p) => p.t < weekStart && p.t >= weekStart - 7 * 86400e3);
    compare = {
      now: points[points.length - 1].w,
      lastWeekSameTime: near && Math.abs(near.t - ref) < 3 * 3600e3 && near.t < weekStart ? near.w : null,
      lastWeekTotal: prevWeek.length ? Math.max(...prevWeek.map((p) => p.w)) : null,
    };
  }
  return { heat, blockHours: BLOCK_H, coveredDays: covered / 86400e3, compare };
}

module.exports = { createHistory, productUsage, patterns };
