'use strict';
// Bestanden zo wegschrijven dat er nooit een half bestand achterblijft (computer valt uit, schijf
// vol): eerst een tijdelijk bestand ernaast, dan in één keer op de plek van het oude zetten.

const fs = require('fs');

function writeFileSafe(file, text) {
  const tmp = `${file}.${process.pid}.tmp`;
  try {
    const fd = fs.openSync(tmp, 'w');
    try {
      fs.writeFileSync(fd, text);
      fs.fsyncSync(fd); // echt op de schijf, anders kan het nieuwe bestand na stroomuitval leeg zijn
    } finally {
      fs.closeSync(fd);
    }
    fs.renameSync(tmp, file);
  } catch (err) {
    try {
      fs.unlinkSync(tmp);
    } catch { /* al weg */ }
    throw err;
  }
}

// { data, problem }: data is null als het bestand er niet is (eerste start) of niet te lezen is;
// alleen in dat laatste geval staat er een problem bij.
function readJson(file) {
  let text;
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch (err) {
    return { data: null, problem: err.code === 'ENOENT' ? null : err.message };
  }
  try {
    const data = JSON.parse(text);
    if (data && typeof data === 'object' && !Array.isArray(data)) return { data, problem: null };
    return { data: null, problem: 'onverwachte inhoud' };
  } catch (err) {
    return { data: null, problem: err.message };
  }
}

module.exports = { writeFileSafe, readJson };
