'use strict';
// Gedeeld door alle scripts van de interface. De scripts worden na elkaar geladen (zie index.html) en
// delen hun namen: wat hier staat, is overal bekend.

const $ = (s, root = document) => root.querySelector(s);
const $$ = (s, root = document) => [...root.querySelectorAll(s)];
const {
  DAY_MS, HOUR_MS, timeFmt, dateFmt, numFmt, level, formatTokens, pctText, money, share, niceMax,
  formatReset, shortLeft, formatAgo, parseTime, weekPace, periodStart,
} = window.Format; // lib/format.js

const pill = $('#pill');
const panel = $('#panel');
let state = { usage: null, error: null }; // laatste stand uit het hoofdproces
let view = 'limits'; // open tabblad, of 'settings'

// ---------- elementen maken ----------

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}

const SVG_NS = 'http://www.w3.org/2000/svg';
function svgEl(tag, attrs = {}, cls) {
  const e = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  if (cls) e.setAttribute('class', cls);
  return e;
}

const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

function setLevel(el, pct) {
  el.classList.remove('lvl-ok', 'lvl-warn', 'lvl-crit');
  if (pct != null) el.classList.add(level(pct));
}

// Van een groep knoppen alleen deze aan.
const activate = (buttons, chosen) => {
  for (const b of buttons) b.classList.toggle('active', b === chosen);
};

// ---------- producten ----------

const PRODUCT_ORDER = ['chat', 'cowork', 'claude_code', 'other'];
const PRODUCT_VARS = { chat: '--s1', cowork: '--s2', claude_code: '--s3', other: '--s-other' }; // overal dezelfde kleur per product
const PRODUCT_NAMES = { chat: 'Chats', cowork: 'Cowork', claude_code: 'Claude Code', other: 'Overig' };

// Bijvoorbeeld [{ key: 'chat', name: 'Chats', percent: 10 }]; leeg zolang er niets gemeten is.
const usedProducts = () => ((state.usage && state.usage.products && state.usage.products.rows) || []).filter((r) => r.percent > 0);
