'use strict';
// Instellingen van de widget (widget.json): standaardwaarden, lezen en bewaren, en de regels per
// instelling. Zonder Electron, dus te testen; main/settings.js past ze toe op het venster en het menu.

const fs = require('fs');
const path = require('path');
const alerts = require('./alerts');
const trayicon = require('./trayicon');
const { DEFAULT_SHORTCUT } = require('./shortcut');
const { PILL_SCALES, PANEL_HEIGHT } = require('./geometry');
const { writeFileSafe, readJson } = require('./safefile');

const THEMES = ['dark', 'light', 'system'];
// Rustig: de pil vervaagt als je muis er niet op staat; de renderer doet de rest.
const FADE_MODES = [['off', 'Uit'], ['light', 'Iets'], ['strong', 'Veel']];
const TRAY_MODES = [['both', '5 uur en week'], ['fiveHour', '5 uur'], ['sevenDay', 'Week'], ['off', 'Niets']];
const QUIET_DEFAULTS = { enabled: false, from: '22:00', to: '08:00' };
const NOTIFY_LABELS = [
  ['fiveHour', '5-uurslimiet bij 80% en 90%'],
  ['week', 'Weeklimiet bij 80% en 90%'],
  ['model', 'Weeklimiet per model (bijv. Fable) bij 80% en 90%'],
  ['pace', 'Weeklimiet raakt te snel op'],
  ['reset', 'Limiet is gereset'],
  ['news', 'Iets nieuws (bijv. gratis reset)'],
  ['credit', 'Cloudtegoed verloopt bijna'],
];

const defaults = () => ({
  position: null, alwaysOnTop: true, theme: 'dark', openClaude: false, hookOffered: false, claudeAppId: null,
  notify: { ...alerts.DEFAULTS }, notified: {}, pillScale: 1, panelScale: 1, panelHeight: PANEL_HEIGHT.default, trayStatus: 'both', idleFade: 'light', hideInFullscreen: true, ackNews: [],
  shortcut: DEFAULT_SHORTCUT, quietHours: { ...QUIET_DEFAULTS }, lastUsage: null,
});

// ---------- waarde kiezen: onbekend of kapot wordt de standaard ----------

const validTheme = (v) => (THEMES.includes(v) ? v : 'dark');
const validFade = (v) => (FADE_MODES.some(([id]) => id === v) ? v : 'light');
const validTrayStatus = (v) => (trayicon.MODES.includes(v) ? v : 'both');
const quietHours = (config) => ({ ...QUIET_DEFAULTS, ...config.quietHours });
const notifyPrefs = (config) => ({ ...alerts.DEFAULTS, ...config.notify });
const notificationsOn = (config) => Object.values(notifyPrefs(config)).some(Boolean);
const hasShortcut = (config) => !!config.shortcut && config.shortcut !== 'none';

// Alleen de meegegeven onderdelen veranderen, met een geldige tijd.
function mergeQuietHours(config, v) {
  const cur = quietHours(config);
  const time = (s, def) => (/^\d{1,2}:\d{2}$/.test(String(s)) ? String(s) : def);
  return {
    enabled: 'enabled' in v ? !!v.enabled : cur.enabled,
    from: 'from' in v ? time(v.from, cur.from) : cur.from,
    to: 'to' in v ? time(v.to, cur.to) : cur.to,
  };
}

function mergeNotify(config, v) {
  const out = notifyPrefs(config);
  for (const k of Object.keys(alerts.DEFAULTS)) if (k in v) out[k] = !!v[k];
  return out;
}

// ---------- lezen en bewaren ----------

// `config` blijft steeds hetzelfde object: elke module mag het vasthouden.
// `file` is een functie, want de gegevensmap staat pas vast als de app gestart is.
function createSettings(file, { log = () => {} } = {}) {
  const config = defaults();

  function load() {
    const { data, problem } = readJson(file());
    if (data) Object.assign(config, data);
    if (problem) {
      log('instellingen', `Instellingen niet te lezen (${problem}); de standaardinstellingen zijn gebruikt`);
      config.hookOffered = true; // geen eerste start: meestarten met Claude Code niet vanzelf weer aanzetten
    }
    // Tot versie 1.3.2 was de pilgrootte 'small'/'normal'/'large'.
    if (PILL_SCALES[config.pillSize]) config.pillScale = PILL_SCALES[config.pillSize];
    delete config.pillSize;
  }

  function save() {
    try {
      fs.mkdirSync(path.dirname(file()), { recursive: true });
      writeFileSafe(file(), JSON.stringify(config, null, 2));
    } catch {
      // niet kritiek: het oude bestand is nog heel, volgende keer opnieuw
    }
  }

  return { config, load, save };
}

module.exports = {
  createSettings, defaults, FADE_MODES, TRAY_MODES, NOTIFY_LABELS,
  validTheme, validFade, validTrayStatus, quietHours, notifyPrefs, notificationsOn, hasShortcut, mergeQuietHours, mergeNotify,
};
