'use strict';
// Overzicht van de laatste 4 weken opslaan als PDF of CSV. De inhoud komt uit lib/report.js (getest).

const { app, BrowserWindow, dialog, shell } = require('electron');
const fs = require('fs');
const path = require('path');
const report = require('../lib/report');
const { projectUsage } = require('../lib/projects');
const { state } = require('./context');
const { getWindow } = require('./window');
const { measurements } = require('./measure');

const DAY = 86400e3;
const KINDS = {
  pdf: { title: 'Overzicht opslaan als PDF', name: 'overzicht', filter: { name: 'PDF', extensions: ['pdf'] } },
  csv: { title: 'Gegevens opslaan als CSV', name: 'gegevens', filter: { name: 'CSV (Excel)', extensions: ['csv'] } },
};

// HTML omzetten naar PDF in een verborgen venster zonder scripts.
async function toPdf(html) {
  const win = new BrowserWindow({ show: false, webPreferences: { sandbox: true, javascript: false } });
  try {
    await win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
    return await win.webContents.printToPDF({ printBackground: true, preferCSSPageSize: true });
  } finally {
    win.destroy();
  }
}

async function exportReport(kind) {
  const { title, name, filter } = KINDS[kind];
  const now = Date.now();
  const since = new Date(now - 27 * DAY).setHours(0, 0, 0, 0);
  const points = measurements(since - DAY);
  // Per uur en een dag eerder: de oudste week begint vóór de eerste dag van het overzicht.
  const local = await projectUsage(since - DAY, { bucket: 'hour' });
  const folders = (await projectUsage(now - 30 * DAY)).projects;
  const days = report.buildDays(points, since, now, local.timeline);
  const usage = state.usage;
  const weeks = report.buildWeeks(points, local.timeline, usage && usage.sevenDay ? usage.sevenDay.resetsAt : null, now, 4);

  const stamp = new Date().toISOString().slice(0, 10);
  const { canceled, filePath } = await dialog.showSaveDialog(getWindow(), {
    title,
    defaultPath: path.join(app.getPath('documents'), `Claude-Meter-${name}-${stamp}.${kind}`),
    filters: [filter],
  });
  if (canceled || !filePath) return { canceled: true };
  if (kind === 'csv') fs.writeFileSync(filePath, report.toCsv(days), 'utf8');
  else {
    const html = report.toHtml({
      days, weeks, folders, plan: usage && usage.plan, generatedAt: new Date(),
      firstMeasurement: points.length ? points[0].t : null,
    });
    fs.writeFileSync(filePath, await toPdf(html));
  }
  shell.showItemInFolder(filePath);
  return { ok: true, path: filePath };
}

module.exports = { exportReport };
