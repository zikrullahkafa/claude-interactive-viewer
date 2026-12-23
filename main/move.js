'use strict';
// Slepen: de widget verplaatsen, of aan een hoek groter en kleiner maken. De renderer meldt alleen
// begin, beweging en einde; waar de muis is, vragen we hier aan het systeem.

const { ipcMain, screen } = require('electron');
const geo = require('../lib/geometry');
const { config, saveConfig } = require('./context');
const { getWindow, isExpanded, workArea, clamp, currentZoom, rememberPill } = require('./window');

// `onResized` na het aanpassen van het formaat (het menu toont de gekozen grootte).
function registerMove({ onResized }) {
  let dragOrigin = null;
  let resizeOrigin = null;

  ipcMain.on('drag-start', () => {
    const win = getWindow();
    if (!win) return;
    const [x, y] = win.getPosition();
    dragOrigin = { cursor: screen.getCursorScreenPoint(), x, y };
  });

  ipcMain.on('drag-move', () => {
    const win = getWindow();
    if (!win || !dragOrigin) return;
    const c = screen.getCursorScreenPoint();
    win.setBounds({ ...win.getBounds(), x: dragOrigin.x + c.x - dragOrigin.cursor.x, y: dragOrigin.y + c.y - dragOrigin.cursor.y });
  });

  ipcMain.on('drag-end', () => {
    const win = getWindow();
    if (!win || !dragOrigin) return;
    dragOrigin = null;
    let b = win.getBounds();
    if (!isExpanded()) b = geo.snapTo(b, workArea(geo.center(b)));
    b = clamp(b);
    win.setBounds(b);
    if (!isExpanded()) {
      rememberPill(b);
      saveConfig();
    }
  });

  ipcMain.on('resize-start', (_e, corner) => {
    const win = getWindow();
    if (!win || !/^(n|s)(e|w)$/.test(corner)) return;
    resizeOrigin = { corner, cursor: screen.getCursorScreenPoint(), b: win.getBounds(), scale: currentZoom() };
  });

  ipcMain.on('resize-move', () => {
    const win = getWindow();
    if (!win || !resizeOrigin) return;
    const next = geo.dragCorner(resizeOrigin, screen.getCursorScreenPoint(), workArea(resizeOrigin.b), isExpanded());
    Object.assign(config, next.config);
    win.webContents.setZoomFactor(next.zoom);
    win.setBounds(next.bounds);
  });

  ipcMain.on('resize-end', () => {
    const win = getWindow();
    if (!win || !resizeOrigin) return;
    resizeOrigin = null;
    const b = clamp(win.getBounds());
    win.setBounds(b);
    if (!isExpanded()) rememberPill(b);
    saveConfig();
    onResized();
  });
}

module.exports = { registerMove };
