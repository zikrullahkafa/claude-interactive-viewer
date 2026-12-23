'use strict';
// Instellingenscherm: knoppen en schakelaars, sneltoets opnemen, stille uren, exporteren.

let viewBeforeSettings = 'limits';

function renderSettings(s) {
  for (const seg of $$('.seg[data-setting]')) {
    for (const b of $$('button', seg)) b.classList.toggle('active', b.dataset.value === s[seg.dataset.setting]);
  }
  for (const input of $$('input.switch[data-setting]')) input.checked = !!s[input.dataset.setting];
  $('#row-hook').hidden = !s.hookAvailable;
  $('#row-openclaude').hidden = !s.openClaudeAvailable;
  $('#row-tray-status').hidden = !s.trayStatusAvailable;
  $('#row-fullscreen').hidden = !s.hideInFullscreenAvailable;
  $('#tray-status-title').textContent = s.trayStatusMac ? 'Menubalk' : 'Systeemvak';
  $('#tray-status-hint').textContent = s.trayStatusMac ? 'Naast het icoon' : 'Ring in het icoon';
  const group = $('#notify-group');
  $$('.set-row', group).forEach((r) => r.remove());
  for (const [key, label] of s.notifyLabels) {
    const row = el('label', 'set-row');
    const input = el('input', 'switch');
    input.type = 'checkbox';
    input.checked = !!s.notify[key];
    input.addEventListener('change', async () => renderSettings(await window.widget.setSetting('notify', { [key]: input.checked })));
    row.append(el('span', null, label), input);
    group.append(row);
  }
  // sneltoets
  if (!recordingShortcut) $('#btn-shortcut').textContent = s.shortcutLabel;
  $('#shortcut').textContent = s.shortcutLabel;
  $('#shortcut').hidden = s.shortcut === 'none';
  // stille uren
  $('#quiet-enabled').checked = !!s.quietHours.enabled;
  $('#quiet-from').value = s.quietHours.from;
  $('#quiet-to').value = s.quietHours.to;
  $('#quiet-times').classList.toggle('disabled', !s.quietHours.enabled);
  $('#btn-test-notify').disabled = !s.notificationsSupported;
  $('#set-version').textContent = s.version;
  $('#set-update').textContent = s.updateText;
  $('#btn-check-update').hidden = !s.packaged;
  $('#btn-size-reset').disabled = !!s.sizeDefault;
}

async function openSettings() {
  if (view !== 'settings') viewBeforeSettings = view;
  setView('settings');
  renderSettings(await window.widget.getSettings());
}

$('#btn-settings').addEventListener('click', () => (view === 'settings' ? setView(viewBeforeSettings) : openSettings()));
$('#btn-settings-back').addEventListener('click', () => setView(viewBeforeSettings));
for (const seg of $$('.seg[data-setting]')) {
  for (const b of $$('button', seg)) {
    b.addEventListener('click', async () => {
      const s = await window.widget.setSetting(seg.dataset.setting, b.dataset.value);
      renderSettings(s);
      if (seg.dataset.setting === 'theme') applyTheme(s.theme);
    });
  }
}
for (const input of $$('input.switch[data-setting]')) {
  input.addEventListener('change', async () => renderSettings(await window.widget.setSetting(input.dataset.setting, input.checked)));
}
$('#btn-size-reset').addEventListener('click', async () => renderSettings(await window.widget.setSetting('resetSize', true)));
$('#btn-check-update').addEventListener('click', async () => {
  $('#set-update').textContent = 'Bezig met controleren…';
  renderSettings(await window.widget.checkUpdate()); // antwoordt zodra de controle klaar is
});

// Sneltoets opnemen: klik, druk de combinatie, klaar. Esc annuleert.
let recordingShortcut = false;
const shortcutBtn = $('#btn-shortcut');
function stopRecording() {
  recordingShortcut = false;
  shortcutBtn.classList.remove('recording');
  window.widget.pauseShortcut(false);
  window.removeEventListener('keydown', onShortcutKey, true);
}
async function onShortcutKey(e) {
  e.preventDefault();
  e.stopPropagation();
  if (e.key === 'Escape') {
    stopRecording();
    renderSettings(await window.widget.getSettings());
    return;
  }
  if (['Control', 'Alt', 'Shift', 'Meta', 'AltGraph'].includes(e.key)) return; // wachten op de echte toets
  const res = await window.widget.setShortcut({ code: e.code, ctrl: e.ctrlKey, alt: e.altKey, shift: e.shiftKey, meta: e.metaKey });
  stopRecording();
  renderSettings(res.settings);
  $('#shortcut-hint').textContent = res.error || 'Opgeslagen. Werkt vanuit elk programma.';
}
shortcutBtn.addEventListener('click', () => {
  if (recordingShortcut) return;
  recordingShortcut = true;
  shortcutBtn.classList.add('recording');
  shortcutBtn.textContent = 'Druk op toetsen…';
  $('#shortcut-hint').textContent = 'Bijv. Ctrl + Shift + M. Esc om te annuleren.';
  window.widget.pauseShortcut(true);
  window.addEventListener('keydown', onShortcutKey, true);
});
shortcutBtn.addEventListener('blur', () => {
  if (recordingShortcut) {
    stopRecording();
    window.widget.getSettings().then(renderSettings);
  }
});
for (const [id, value] of [['#btn-shortcut-reset', 'default'], ['#btn-shortcut-off', 'none']]) {
  $(id).addEventListener('click', async () => {
    const res = await window.widget.setShortcut(value);
    renderSettings(res.settings);
    $('#shortcut-hint').textContent = res.error || (value === 'none' ? 'Geen sneltoets.' : 'Standaard hersteld.');
  });
}

// Stille uren
$('#quiet-enabled').addEventListener('change', async (e) => renderSettings(await window.widget.setSetting('quietHours', { enabled: e.target.checked })));
for (const id of ['#quiet-from', '#quiet-to']) {
  const input = $(id);
  input.pattern = '([01]?\\d|2[0-3]):[0-5]\\d';
  input.addEventListener('change', async () => {
    const time = parseTime(input.value);
    if (time) renderSettings(await window.widget.setSetting('quietHours', { [id === '#quiet-from' ? 'from' : 'to']: time }));
    else renderSettings(await window.widget.getSettings()); // ongeldig: oude waarde terug
  });
}
$('#btn-test-notify').addEventListener('click', async () => {
  const r = await window.widget.testNotification();
  $('#test-result').textContent = r.supported
    ? 'Verstuurd. Zie je niets? Zet meldingen voor Claude Meter aan in de systeeminstellingen.'
    : 'Meldingen worden op dit systeem niet ondersteund.';
});

// Exporteren
for (const b of $$('[data-export]')) {
  b.addEventListener('click', async () => {
    const out = $('#export-result');
    $$('[data-export]').forEach((x) => (x.disabled = true));
    out.textContent = 'Bezig…';
    const r = await window.widget.exportReport(b.dataset.export);
    $$('[data-export]').forEach((x) => (x.disabled = false));
    out.textContent = r.error || (r.canceled ? '' : `Opgeslagen: ${r.path}`);
  });
}

$('#btn-open-raw').addEventListener('click', () => window.widget.openRaw());
$('#btn-open-logcheck').addEventListener('click', () => window.widget.openLogCheck());
$('#btn-open-errorlog').addEventListener('click', () => window.widget.openErrorLog());
