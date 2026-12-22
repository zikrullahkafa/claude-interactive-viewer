'use strict';
// API-prijzen van Anthropic in dollar per miljoen tokens (bron: Anthropic-prijslijst,
// https://platform.claude.com/docs/en/about-claude/pricing, stand december 2026).
// Abonnementen betalen niet per token; we gebruiken dit alleen om verbruik eerlijk te wegen:
// een gelezen cachetoken kost een fractie van een uitvoertoken.
//
// Eén regel per modelversie, nieuwste eerst per familie. Een nieuwe versie valt dus nooit stil onder
// een oudere: staat hij er niet bij, dan rekenen we met de nieuwste van dezelfde familie en meldt
// het tabblad Mappen dat (priceStatus).

const PRICES = [
  // [familie, versie, invoer, uitvoer, cache lezen]
  ['fable', '5.2', 8, 40, 0.2],
  ['fable', '5.1', 10, 50, 0.25],
  ['fable', '5', 10, 50, 1],
  ['mythos', '5.2', 8, 40, 0.2],
  ['mythos', '5.1', 10, 50, 0.25],
  ['mythos', '5', 10, 50, 1],
  ['opus', '5.6', 4, 20, 0.2],
  ['opus', '5.5', 4, 20, 0.2],
  ['opus', '5', 5, 25, 0.5],
  ['opus', '4.8', 5, 25, 0.5],
  ['opus', '4.7', 5, 25, 0.5],
  ['opus', '4.6', 5, 25, 0.5],
  ['opus', '4.5', 5, 25, 0.5],
  ['opus', '4.1', 15, 75, 1.5],
  ['opus', '4', 15, 75, 1.5],
  ['sonnet', '5.6', 2, 10, 0.1],
  ['sonnet', '5.5', 2, 10, 0.1],
  ['sonnet', '5', 2, 10, 0.2],
  ['sonnet', '4.6', 3, 15, 0.3],
  ['sonnet', '4.5', 3, 15, 0.3],
  ['sonnet', '4', 3, 15, 0.3],
  ['haiku', '5.5', 0.1, 0.5, 0.01],
  ['haiku', '4.5', 1, 5, 0.1],
];

// Duurder bij een lange prompt (alle invoer, ook uit de cache, telt mee voor de grens).
const LONG_PROMPT = { 'haiku 5.5': { above: 100e3, input: 0.5, output: 2.5, cacheRead: 0.05 } };

const FAST_FACTOR = 2; // snelle modus ("speed": "fast"): voor alle modellen die hem hebben 2x
const WEB_SEARCH = 0.01; // $10 per 1.000 zoekopdrachten

// "claude-opus-4-1-20250805" -> { family: 'opus', version: '4.1' }; de datum hoort niet bij de versie.
function parseModel(model) {
  const m = /(fable|mythos|opus|sonnet|haiku)(?:-(\d{1,2})(?!\d)(?:[-.](\d{1,2})(?!\d))?)?/i.exec(String(model || ''));
  if (!m) return null;
  return { family: m[1].toLowerCase(), version: m[2] ? m[2] + (m[3] ? `.${m[3]}` : '') : null };
}

function findRow(model) {
  const id = parseModel(model);
  if (!id) return null;
  const exact = PRICES.find(([family, version]) => family === id.family && version === id.version);
  return { row: exact || PRICES.find(([family]) => family === id.family), exact: !!exact };
}

// 'known': eigen prijs; 'estimated': prijs van de nieuwste versie uit dezelfde familie;
// 'unknown': geen prijs, telt als $0.
function priceStatus(model) {
  const found = findRow(model);
  return !found ? 'unknown' : found.exact ? 'known' : 'estimated';
}

// promptTokens: alle invoer van dat ene antwoord samen (gewoon, cache lezen en cache schrijven).
function priceFor(model, promptTokens = 0) {
  const found = findRow(model);
  if (!found) return null;
  const [family, version, input, output, cacheRead] = found.row;
  const long = LONG_PROMPT[`${family} ${version}`];
  if (long && promptTokens > long.above) return { input: long.input, output: long.output, cacheRead: long.cacheRead };
  return { input, output, cacheRead };
}

// Kosten in dollar van één antwoord. Cache schrijven: 1,25x invoer (5 minuten) of 2x (1 uur).
function costOf(usage, model) {
  if (!usage) return 0;
  const inputTokens = usage.input_tokens || 0;
  const cacheRead = usage.cache_read_input_tokens || 0;
  const cacheWrite = usage.cache_creation_input_tokens || 0;
  const p = priceFor(model, inputTokens + cacheRead + cacheWrite);
  if (!p) return 0;
  const cc = usage.cache_creation || {};
  const write1h = cc.ephemeral_1h_input_tokens || 0;
  const write5m = cc.ephemeral_5m_input_tokens ?? Math.max(0, cacheWrite - write1h);
  const tokens =
    (inputTokens * p.input +
      (usage.output_tokens || 0) * p.output +
      write5m * p.input * 1.25 +
      write1h * p.input * 2 +
      cacheRead * p.cacheRead) /
    1e6;
  const searches = (usage.server_tool_use && usage.server_tool_use.web_search_requests) || 0;
  return tokens * (usage.speed === 'fast' ? FAST_FACTOR : 1) + searches * WEB_SEARCH;
}

// Regel voor onder de lijst met mappen als niet elk model een eigen prijs heeft; anders null.
function priceNote(unpriced) {
  const names = (status) => unpriced.filter((u) => u.status === status).map((u) => u.model).join(', ');
  const estimated = names('estimated');
  const unknown = names('unknown');
  const parts = [];
  if (unknown) parts.push(`Geen prijs bekend voor ${unknown}: dat telt als $0, dus de API-waarde is te laag.`);
  if (estimated) parts.push(`Nog geen eigen prijs voor ${estimated}: gerekend met de prijs van het nieuwste bekende model uit dezelfde familie.`);
  return parts.length ? `${parts.join(' ')} Een nieuwe versie van Claude Meter lost dit meestal op.` : null;
}

module.exports = { priceFor, priceStatus, priceNote, costOf };
