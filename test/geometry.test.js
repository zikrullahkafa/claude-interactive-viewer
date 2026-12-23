'use strict';
const test = require('node:test');
const assert = require('node:assert');
const geo = require('../lib/geometry');

const WA = { x: 0, y: 0, width: 1920, height: 1040 };
const SECOND = { x: 1920, y: 200, width: 1280, height: 700 }; // tweede scherm, rechts en lager
const cfg = (o) => ({ pillScale: 1, panelScale: 1, panelHeight: 560, ...o });
const inside = (b, wa) => b.x >= wa.x && b.y >= wa.y && b.x + b.width <= wa.x + wa.width && b.y + b.height <= wa.y + wa.height;

test('maten volgen de schaal en blijven binnen de grenzen', () => {
  assert.deepStrictEqual(geo.pillSize(cfg()), { width: 216, height: 64 });
  assert.deepStrictEqual(geo.pillSize(cfg({ pillScale: 99 })), { width: 432, height: 128 });
  assert.deepStrictEqual(geo.pillSize(cfg({ pillScale: 'kapot' })), { width: 216, height: 64 });
  assert.strictEqual(geo.panelWidth(cfg({ panelScale: 0.1 })), 272);
  assert.strictEqual(geo.panelWindowHeight(cfg(), WA), 560);
  assert.strictEqual(geo.panelWindowHeight(cfg({ panelHeight: 5000 }), WA), 1040 - 32, 'nooit hoger dan het scherm');
  assert.strictEqual(geo.panelWindowHeight(cfg({ panelHeight: 10 }), WA), 240);
});

test('voorkeuze en standaardmaat herkennen', () => {
  assert.strictEqual(geo.pillPreset(cfg({ pillScale: 1.2 })), 'large');
  assert.strictEqual(geo.pillPreset(cfg({ pillScale: 1.1 })), 'custom');
  assert.strictEqual(geo.isDefaultSize(cfg()), true);
  assert.strictEqual(geo.isDefaultSize(cfg({ panelHeight: 600 })), false);
});

test('buiten het scherm komt terug, ook op een tweede scherm', () => {
  const pill = { width: 216, height: 64 };
  assert.deepStrictEqual(geo.clampTo({ x: -50, y: 5000, ...pill }, WA), { x: 0, y: 976, ...pill });
  assert.deepStrictEqual(geo.clampTo({ x: 0, y: 0, ...pill }, SECOND), { x: 1920, y: 200, ...pill });
});

test('vastklikken: alleen dicht bij een rand, op 16 px afstand', () => {
  const pill = { width: 216, height: 64 };
  assert.deepStrictEqual(geo.snapTo({ x: 39, y: 500, ...pill }, WA), { x: 16, y: 500, ...pill });
  assert.deepStrictEqual(geo.snapTo({ x: 40, y: 500, ...pill }, WA), { x: 40, y: 500, ...pill });
  assert.deepStrictEqual(geo.snapTo({ x: 1700, y: 970, ...pill }, WA), { x: 1920 - 216 - 16, y: 1040 - 64 - 16, ...pill });
});

test('paneel openen: de hoek van de pil blijft op zijn plek', () => {
  const size = { width: 340, height: 560 };
  const topRight = { x: 1688, y: 16, width: 216, height: 64 };
  const a = geo.anchorOf(topRight, WA);
  assert.deepStrictEqual(a, { right: true, bottom: false });
  const panel = geo.resizeFrom(topRight, size, a);
  assert.strictEqual(panel.x + panel.width, topRight.x + topRight.width);
  assert.strictEqual(panel.y, topRight.y);
  // en weer dicht: precies terug
  assert.deepStrictEqual(geo.resizeFrom(panel, geo.pillSize(cfg()), a), topRight);
});

test('hoek slepen: overliggende hoek vast, verhouding pil gelijk, niet voorbij de schermrand', () => {
  const cursor = { x: 500, y: 500 };
  for (const wa of [WA, SECOND]) {
    const pill = { x: wa.x + 300, y: wa.y + 300, width: 216, height: 64 };
    const panel = { x: wa.x + 300, y: wa.y + 80, width: 340, height: 560 };
    for (const [b, expanded] of [[pill, false], [panel, true]]) {
      for (const corner of ['nw', 'ne', 'sw', 'se']) {
        for (const [dx, dy] of [[40, 25], [-40, -25], [3000, 3000], [-3000, -3000]]) {
          const { bounds, zoom } = geo.dragCorner({ corner, cursor, b, scale: 1 }, { x: 500 + dx, y: 500 + dy }, wa, expanded);
          const name = `${corner} ${dx},${dy} ${expanded ? 'paneel' : 'pil'}`;
          assert.ok(inside(bounds, wa), `binnen het scherm: ${name} ${JSON.stringify(bounds)}`);
          if (corner[1] === 'e') assert.strictEqual(bounds.x, b.x, name);
          else assert.strictEqual(bounds.x + bounds.width, b.x + b.width, name);
          if (corner[0] === 's') assert.strictEqual(bounds.y, b.y, name);
          else assert.strictEqual(bounds.y + bounds.height, b.y + b.height, name);
          const [min, max] = expanded ? geo.PANEL_RANGE : geo.PILL_RANGE;
          assert.ok(zoom >= min && zoom <= max, name);
          if (!expanded) assert.ok(Math.abs(bounds.width / bounds.height - 216 / 64) < 0.06, name);
        }
      }
    }
  }
});

test('hoek van het paneel: breedte bepaalt de schaal, hoogte hoeveel je ziet', () => {
  const start = { corner: 'se', cursor: { x: 0, y: 0 }, b: { x: 100, y: 100, width: 340, height: 560 }, scale: 1 };
  const wider = geo.dragCorner(start, { x: 68, y: 0 }, WA, true);
  assert.strictEqual(wider.zoom, 1.2);
  assert.deepStrictEqual(wider.config, { panelScale: 1.2, panelHeight: Math.round(560 / 1.2) });
  const taller = geo.dragCorner(start, { x: 0, y: 100 }, WA, true);
  assert.deepStrictEqual(taller.config, { panelScale: 1, panelHeight: 660 });
});
