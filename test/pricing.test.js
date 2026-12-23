'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { priceFor, priceStatus, costOf } = require('../lib/pricing');

const near = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-9, `${msg || ''} ${a} != ${b}`);

test('elke modelversie heeft zijn eigen prijs (invoer, uitvoer, cache lezen)', () => {
  // Overgenomen van platform.claude.com/docs/en/about-claude/pricing
  for (const [model, input, output, cacheRead] of [
    ['claude-fable-5-2', 8, 40, 0.2],
    ['claude-fable-5-1', 10, 50, 0.25],
    ['claude-fable-5', 10, 50, 1],
    ['claude-mythos-5-2', 8, 40, 0.2],
    ['claude-mythos-5', 10, 50, 1],
    ['claude-opus-5-6', 4, 20, 0.2],
    ['claude-opus-5-5', 4, 20, 0.2],
    ['claude-opus-5', 5, 25, 0.5],
    ['claude-opus-4-8', 5, 25, 0.5],
    ['claude-opus-4-1-20250805', 15, 75, 1.5],
    ['claude-opus-4-20250514', 15, 75, 1.5],
    ['claude-sonnet-5-6', 2, 10, 0.1],
    ['claude-sonnet-5-5', 2, 10, 0.1],
    ['claude-sonnet-5', 2, 10, 0.2],
    ['claude-sonnet-4-5-20250929', 3, 15, 0.3],
    ['claude-haiku-5-5', 0.1, 0.5, 0.01],
    ['claude-haiku-4-5-20251001', 1, 5, 0.1],
  ]) {
    assert.deepStrictEqual(priceFor(model), { input, output, cacheRead }, model);
    assert.strictEqual(priceStatus(model), 'known', model);
  }
  // Toevoegingen achter of voor de naam veranderen niets.
  assert.deepStrictEqual(priceFor('claude-opus-5-6[1m]'), priceFor('claude-opus-5-6'));
  assert.deepStrictEqual(priceFor('us.anthropic.claude-sonnet-5-6'), priceFor('claude-sonnet-5-6'));
});

test('nieuwe versie: prijs van de nieuwste uit dezelfde familie, en dat is te zien', () => {
  assert.deepStrictEqual(priceFor('claude-sonnet-9'), priceFor('claude-sonnet-5-6'));
  assert.strictEqual(priceStatus('claude-sonnet-9'), 'estimated');
  // Niet stil onder de oudere versie met hetzelfde begin (zo stond Opus 5.6 op de prijs van Opus 5).
  assert.deepStrictEqual(priceFor('claude-opus-5-7'), priceFor('claude-opus-5-6'));
  assert.strictEqual(priceStatus('claude-opus-5-7'), 'estimated');
  assert.strictEqual(priceStatus('claude-opus-5-10'), 'estimated');
});

test('onbekende familie: geen prijs', () => {
  for (const model of ['claude-nova-6', '<synthetic>', '', undefined]) {
    assert.strictEqual(priceFor(model), null);
    assert.strictEqual(priceStatus(model), 'unknown');
    assert.strictEqual(costOf({ output_tokens: 1e6 }, model), 0);
  }
});

test('cache schrijven 1 uur kost 2x invoer', () => {
  const usage = { cache_creation_input_tokens: 1e6, cache_creation: { ephemeral_1h_input_tokens: 1e6, ephemeral_5m_input_tokens: 0 } };
  assert.strictEqual(costOf(usage, 'claude-sonnet-5-5'), 4);
  assert.strictEqual(costOf({ cache_creation_input_tokens: 1e6 }, 'claude-sonnet-5-5'), 2.5);
});

test('Haiku 5.5: boven 100.000 prompttokens duurder, ook als de prompt uit de cache komt', () => {
  near(costOf({ input_tokens: 100e3, output_tokens: 1e3 }, 'claude-haiku-5-5'), 0.01 + 0.0005, 'precies op de grens');
  near(costOf({ input_tokens: 1e3, cache_read_input_tokens: 100e3, output_tokens: 1e3 }, 'claude-haiku-5-5'), 0.0005 + 0.005 + 0.0025, 'erboven');
  near(costOf({ cache_read_input_tokens: 500e3 }, 'claude-opus-5-6'), 0.1, 'andere modellen: geen grens');
});

test('snelle modus kost 2x, zoeken op het web $10 per 1.000 keer', () => {
  const usage = { input_tokens: 1e6, output_tokens: 1e6, cache_read_input_tokens: 1e6 };
  near(costOf(usage, 'claude-opus-5-6'), 24.2);
  near(costOf({ ...usage, speed: 'standard' }, 'claude-opus-5-6'), 24.2);
  near(costOf({ ...usage, speed: 'fast' }, 'claude-opus-5-6'), 48.4);
  near(costOf({ server_tool_use: { web_search_requests: 3 } }, 'claude-opus-5-6'), 0.03);
});
