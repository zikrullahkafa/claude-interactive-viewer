'use strict';
// Maten en posities van de widget: pil en paneel, vastklikken aan de rand, groter en kleiner slepen.
// Alleen rekenwerk (getest); main/window.js en main/move.js passen het toe op het venster.
// `wa` is steeds het werkgebied van het scherm: { x, y, width, height }.
//
// Pil en paneel hebben elk een eigen schaal (hoeken slepen of de voorkeuzes in de instellingen).
// De hele pagina wordt dan met setZoomFactor vergroot: alles blijft in verhouding en scherp.

const PILL_SCALES = { small: 0.85, normal: 1, large: 1.2 };
const PILL_RANGE = [0.7, 2];
const PANEL_RANGE = [0.8, 1.6];
const PILL_BASE = { width: 216, height: 64 }; // 200x48 pil + 2x8px rand voor de schaduw
const PANEL_BASE_WIDTH = 340; // 324px paneel + 2x8px rand
// Paneelhoogte in CSS-pixels (inclusief rand), door de gebruiker gekozen; langere inhoud scrolt.
const PANEL_HEIGHT = { default: 560, min: 240 };
const MARGIN = 16;
const SNAP_PX = 40; // dichter bij de rand dan dit: vastklikken

const clampNum = (v, [min, max]) => Math.min(max, Math.max(min, v));

const pillScale = (config) => clampNum(Number(config.pillScale) || 1, PILL_RANGE);
const panelScale = (config) => clampNum(Number(config.panelScale) || 1, PANEL_RANGE);
const pillSize = (config) => ({
  width: Math.round(PILL_BASE.width * pillScale(config)),
  height: Math.round(PILL_BASE.height * pillScale(config)),
});
const panelWidth = (config) => Math.round(PANEL_BASE_WIDTH * panelScale(config));
const panelCssHeight = (config) => Math.max(PANEL_HEIGHT.min, Number(config.panelHeight) || PANEL_HEIGHT.default);
// Vensterhoogte van het paneel: gekozen hoogte maal de schaal, nooit hoger dan het scherm.
const panelWindowHeight = (config, wa) => Math.min(Math.round(panelCssHeight(config) * panelScale(config)), wa.height - 2 * MARGIN);

// Welke voorkeuze hoort bij de huidige pilschaal (of 'custom' na hoek-slepen).
function pillPreset(config) {
  const s = pillScale(config);
  const hit = Object.entries(PILL_SCALES).find(([, v]) => Math.abs(v - s) < 0.01);
  return hit ? hit[0] : 'custom';
}

const isDefaultSize = (config) =>
  Math.abs(pillScale(config) - 1) < 0.01 && Math.abs(panelScale(config) - 1) < 0.01 && panelCssHeight(config) === PANEL_HEIGHT.default;

const center = (b) => ({ x: b.x + b.width / 2, y: b.y + b.height / 2 });

// Helemaal binnen het scherm houden.
const clampTo = (b, wa) => ({
  ...b,
  x: Math.round(Math.min(Math.max(b.x, wa.x), wa.x + wa.width - b.width)),
  y: Math.round(Math.min(Math.max(b.y, wa.y), wa.y + wa.height - b.height)),
});

// Na slepen: dicht bij een schermrand? Dan netjes op vaste afstand van die rand.
function snapTo(b, wa) {
  const out = { ...b };
  if (b.x - wa.x < SNAP_PX) out.x = wa.x + MARGIN;
  if (wa.x + wa.width - (b.x + b.width) < SNAP_PX) out.x = wa.x + wa.width - b.width - MARGIN;
  if (b.y - wa.y < SNAP_PX) out.y = wa.y + MARGIN;
  if (wa.y + wa.height - (b.y + b.height) < SNAP_PX) out.y = wa.y + wa.height - b.height - MARGIN;
  return out;
}

// Eerste keer: rechtsboven op het hoofdscherm.
const defaultPillPos = (config, wa) => ({ x: wa.x + wa.width - pillSize(config).width - MARGIN, y: wa.y + MARGIN });

// In welke helft van het scherm staat het venster? Die kant blijft vast bij groter en kleiner worden.
function anchorOf(b, wa) {
  const c = center(b);
  return { right: c.x > wa.x + wa.width / 2, bottom: c.y > wa.y + wa.height / 2 };
}

// Zelfde venster met een andere maat, terwijl de hoek van `anchor` op zijn plek blijft.
const resizeFrom = (b, size, anchor) => ({
  x: anchor.right ? b.x + b.width - size.width : b.x,
  y: anchor.bottom ? b.y + b.height - size.height : b.y,
  width: size.width,
  height: size.height,
});

// Aan een hoek slepen. `start` = { corner: 'nw' | 'ne' | 'sw' | 'se', cursor, b, scale } bij het begin,
// `cursor` = waar de muis nu is. Geeft de nieuwe instellingen, de zoom en de vensterstand.
function dragCorner({ corner, cursor: from, b, scale }, cursor, wa, expanded) {
  const sx = corner[1] === 'e' ? 1 : -1;
  const sy = corner[0] === 's' ? 1 : -1;
  const dx = sx * (cursor.x - from.x); // positief = groter
  const dy = sy * (cursor.y - from.y);
  // Niet verder groeien dan de schermrand aan de kant waarheen je sleept.
  const roomW = sx > 0 ? wa.x + wa.width - b.x : b.x + b.width - wa.x;
  const roomH = sy > 0 ? wa.y + wa.height - b.y : b.y + b.height - wa.y;
  let zoom;
  let size;
  let config;
  if (expanded) {
    // Paneel: de hoek volgt de muis. De breedte bepaalt de schaal (alles blijft in verhouding),
    // de hoogte hoeveel je ziet; de rest scrolt.
    const [min, max] = PANEL_RANGE;
    zoom = clampNum((b.width + dx) / PANEL_BASE_WIDTH, [min, Math.max(min, Math.min(max, roomW / PANEL_BASE_WIDTH))]);
    const minH = PANEL_HEIGHT.min * zoom;
    const height = Math.round(clampNum(b.height + dy, [minH, Math.max(minH, Math.min(roomH, wa.height - 2 * MARGIN))]));
    config = { panelScale: zoom, panelHeight: Math.round(height / zoom) };
    size = { width: panelWidth(config), height };
  } else {
    // Pil: horizontaal en verticaal slepen tellen allebei; de verhouding blijft gelijk.
    const r = ((b.width + dx) / b.width + (b.height + dy) / b.height) / 2;
    const [min, max] = PILL_RANGE;
    const fit = Math.min(roomW / PILL_BASE.width, roomH / PILL_BASE.height);
    zoom = clampNum(scale * r, [min, Math.max(min, Math.min(max, fit))]);
    config = { pillScale: zoom };
    size = pillSize(config);
  }
  // De hoek tegenover de hoek waaraan je sleept, blijft op zijn plek.
  return { config, zoom, bounds: resizeFrom(b, size, { right: sx < 0, bottom: sy < 0 }) };
}

module.exports = {
  PILL_SCALES, PILL_RANGE, PANEL_RANGE, PANEL_HEIGHT, MARGIN, SNAP_PX,
  clampNum, pillScale, panelScale, pillSize, panelWidth, panelWindowHeight, pillPreset, isDefaultSize,
  center, clampTo, snapTo, defaultPillPos, anchorOf, resizeFrom, dragCorner,
};
