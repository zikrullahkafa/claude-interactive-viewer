'use strict';
// Teksten en rekenregels van de interface: percentages, bedragen, resttijden, het tempo van je week.
// Werkt in Node (tests) én in de renderer (als <script>, dan op window.Format), net als lib/tips.js.

(function (root) {
  const HOUR_MS = 3600e3;
  const DAY_MS = 86400e3;
  const WEEK_MS = 7 * DAY_MS;

  const nl = (options) => new Intl.DateTimeFormat('nl-NL', options);
  const timeFmt = nl({ hour: '2-digit', minute: '2-digit' });
  const dayFmt = nl({ weekday: 'short', hour: '2-digit', minute: '2-digit' });
  const dateFmt = nl({ weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
  const longDayFmt = nl({ weekday: 'long' });
  const numFmt = new Intl.NumberFormat('nl-NL');

  // ---------- getallen ----------

  function level(pct) {
    if (pct >= 80) return 'lvl-crit';
    if (pct >= 50) return 'lvl-warn';
    return 'lvl-ok';
  }

  function formatTokens(n) {
    const f = (v, d) => v.toLocaleString('nl-NL', { maximumFractionDigits: d });
    if (n >= 1e9) return `${f(n / 1e9, 1)} mld`;
    if (n >= 1e6) return `${f(n / 1e6, 1)} mln`;
    if (n >= 1e3) return `${f(n / 1e3, 0)}k`;
    return numFmt.format(n);
  }

  const pctText = (w) => (w ? `${Math.round(w.percent)}%` : '–');
  const money = (n) =>
    `$${n.toLocaleString('nl-NL', { minimumFractionDigits: n < 10 ? 2 : 0, maximumFractionDigits: n < 10 ? 2 : 0 })}`;
  const share = (part, whole) => (whole > 0 ? Math.round((part / whole) * 100) : 0);

  // Rond getal boven `m` voor de bovenkant van een grafiek.
  function niceMax(m) {
    if (m <= 0) return 1;
    const p = 10 ** Math.floor(Math.log10(m));
    return [1, 2, 2.5, 5, 10].map((k) => k * p).find((v) => v >= m);
  }

  // ---------- tijden ----------

  const split = (min) => ({ d: Math.floor(min / 1440), h: Math.floor((min % 1440) / 60), m: min % 60 });

  function formatReset(iso, short = false, now = Date.now()) {
    if (!iso) return 'Nog niet gestart';
    const at = new Date(iso);
    const ms = at - now;
    if (ms <= 0) return 'Wordt nu gereset';
    const { d, h, m } = split(Math.round(ms / 60000));
    const rel = d ? `${d}d ${h}u` : h ? `${h}u ${m}m` : `${m}m`;
    const sameDay = at.toDateString() === new Date(now).toDateString();
    const when = sameDay ? timeFmt.format(at) : dayFmt.format(at);
    return short ? `↻ ${rel} · ${when}` : `Reset over ${rel} · ${when}`;
  }

  // Korte resttijd voor de pil: "2u18", "45m", "3d14u".
  function shortLeft(iso, now = Date.now()) {
    const { d, h, m } = split(Math.max(0, Math.round((new Date(iso) - now) / 60000)));
    if (d) return `${d}d${h}u`;
    if (h) return `${h}u${String(m).padStart(2, '0')}`;
    return `${m}m`;
  }

  function formatAgo(iso, now = Date.now()) {
    if (!iso) return 'Nog niet bijgewerkt';
    const s = Math.round((now - new Date(iso)) / 1000);
    if (s < 45) return 'Zojuist bijgewerkt';
    if (s < 3600) return `${Math.round(s / 60)} min geleden`;
    return `${Math.round(s / 3600)} uur geleden`;
  }

  // Tijd uit een invoerveld: "9", "930" en "9.30" mogen ook. Ongeldig: null.
  function parseTime(text) {
    let v = String(text).trim().replace('.', ':');
    if (/^\d{1,2}$/.test(v)) v = `${v}:00`;
    if (/^\d{3,4}$/.test(v)) v = `${v.slice(0, -2)}:${v.slice(-2)}`;
    if (/^\d:/.test(v)) v = `0${v}`;
    return /^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? v : null;
  }

  // ---------- je week ----------

  // Verwacht weekverbruik bij de reset, op basis van het tempo tot nu toe.
  function weekPace(u, now = Date.now()) {
    const w = u && u.sevenDay;
    if (!w || !w.resetsAt) return null;
    const end = new Date(w.resetsAt).getTime();
    const elapsed = Math.min(1, Math.max(0, 1 - (end - now) / WEEK_MS));
    const resetDay = longDayFmt.format(new Date(end));
    if (elapsed < 0.04) return { level: 'lvl-ok', text: `Je week is net begonnen. Reset op ${resetDay}.` };
    const projected = w.percent / elapsed;
    if (w.percent >= 100) return { level: 'lvl-crit', text: `Weeklimiet bereikt. Weer beschikbaar op ${resetDay}.` };
    if (projected <= 85) return { level: 'lvl-ok', projected, text: `Op koers. Je haalt de reset van ${resetDay} ruim.` };
    if (projected <= 100) return { level: 'lvl-warn', projected, text: `Krap. In dit tempo zit je rond ${Math.round(projected)}% bij de reset van ${resetDay}.` };
    const rate = w.percent / (elapsed * WEEK_MS); // procent per ms
    const full = new Date(now + (100 - w.percent) / rate);
    return {
      level: 'lvl-crit',
      projected,
      text: `Te snel. In dit tempo is je weeklimiet rond ${dayFmt.format(full)} op, vóór de reset van ${resetDay}.`,
    };
  }

  // Begin van 'today', '30' (dagen) of 'week'. Een week loopt vanaf de laatste weekreset, net als je weeklimiet.
  function periodStart(period, resetsAt, now = Date.now()) {
    if (period === 'today') return new Date(now).setHours(0, 0, 0, 0);
    if (period === '30') return now - 30 * DAY_MS;
    if (!resetsAt) return now - WEEK_MS;
    let start = new Date(resetsAt).getTime() - WEEK_MS;
    while (start > now) start -= WEEK_MS;
    return start;
  }

  const api = {
    HOUR_MS, DAY_MS, timeFmt, dateFmt, numFmt,
    level, formatTokens, pctText, money, share, niceMax,
    formatReset, shortLeft, formatAgo, parseTime, weekPace, periodStart,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Format = api;
})(typeof window !== 'undefined' ? window : globalThis);
