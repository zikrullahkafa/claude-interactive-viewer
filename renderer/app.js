'use strict';
// Knoppen in de bovenbalk, thema, nieuwe versie en het starten van de interface.

// ---------- knoppen ----------

const refreshBtn = $('#btn-refresh');
refreshBtn.addEventListener('click', () => {
  refreshBtn.classList.add('spin');
  window.widget.refresh();
  if (view === 'projects') loadProjects();
  if (view === 'tips') loadTips();
  setTimeout(() => refreshBtn.classList.remove('spin'), 900);
});

// ---------- thema ----------

const systemDark = window.matchMedia('(prefers-color-scheme: dark)');
let themeSetting = 'dark';

function applyTheme(setting) {
  themeSetting = setting || 'dark';
  const resolved = themeSetting === 'system' ? (systemDark.matches ? 'dark' : 'light') : themeSetting;
  document.documentElement.dataset.theme = resolved;
  render(); // kleuren van de productbalk komen uit het thema
  if (view === 'trend') loadTrend(); // grafiekkleuren ook
}

systemDark.addEventListener('change', () => applyTheme(themeSetting));
window.widget.onTheme(applyTheme);

// Rustig: de pil vervaagt als je muis er niet op staat (de CSS doet het vervagen).
const FADE_OPACITY = { light: 0.6, strong: 0.3 };
function applyFade(mode) {
  if (FADE_OPACITY[mode]) {
    document.body.dataset.fade = mode;
    document.body.style.setProperty('--fade', FADE_OPACITY[mode]);
  } else {
    delete document.body.dataset.fade;
  }
}
window.widget.onFade(applyFade);
// Net weer getoond: even helder (en een klein sprongetje), zodat je ziet waar hij staat.
let shownTimer = null;
window.widget.onShown(() => {
  document.body.classList.remove('just-shown');
  void document.body.offsetWidth; // animatie opnieuw starten
  document.body.classList.add('just-shown');
  clearTimeout(shownTimer);
  shownTimer = setTimeout(() => document.body.classList.remove('just-shown'), 2500);
});
$('#btn-theme').addEventListener('click', () => {
  const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  applyTheme(next);
  window.widget.setTheme(next);
});
$('#btn-hide').addEventListener('click', () => {
  collapse();
  window.widget.hide();
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') collapse();
});
document.addEventListener('contextmenu', (e) => {
  e.preventDefault();
  window.widget.contextMenu();
});

// Knop in de pil: alleen het logboek openen, niet ook het paneel (slepen negeert knoppen al).
$('#pill-log').addEventListener('click', (e) => {
  e.stopPropagation();
  window.widget.openErrorLog();
});

// ---------- nieuwe versie ----------

function renderUpdate(u) {
  const btn = $('#update');
  btn.hidden = !u;
  if (!u) return;
  btn.disabled = u.status === 'downloading';
  btn.replaceChildren(
    el('b', null, `Nieuwe versie ${u.version}`),
    u.status === 'ready' ? ' · klik om te herstarten en bij te werken'
      : u.status === 'downloading' ? ` · wordt gedownload…${u.progress ? ` ${u.progress}%` : ''}`
        : ' · klik om te downloaden'
  );
}
$('#update').addEventListener('click', () => window.widget.installUpdate());
window.widget.onUpdate(async (u) => {
  renderUpdate(u);
  if (view === 'settings') $('#set-update').textContent = (await window.widget.getSettings()).updateText;
});

// ---------- start ----------

window.widget.onUsage((payload) => {
  state = payload;
  render();
});

window.widget.onOpenPanel(() => expand()); // klik op een melding opent het paneel
window.widget.onForceCollapse(() => collapse(false));

window.widget.getState().then((s) => {
  state = s;
  applyTheme(s.theme);
  applyFade(s.idleFade);
  renderUpdate(s.update);
  updateMappenTab();
  $('#shortcut').textContent = s.shortcut;
  $('#shortcut').hidden = s.shortcut === 'Geen';
  $('#shortcut').title = 'Sneltoets om de widget te tonen of te verbergen (wijzigen in de instellingen)';
  panel.dataset.view = view;
  render();
});

// Aftellers en "bijgewerkt"-tijd bijhouden, maar alleen als de widget te zien is: verborgen
// tekenen kost alleen energie. Bij weer tonen meteen bijwerken.
setInterval(() => {
  if (!document.hidden) render();
}, 15000);
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) render();
});
