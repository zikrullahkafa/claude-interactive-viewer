'use strict';
// Pil en paneel: tabbladen, in- en uitklappen, verslepen en van formaat veranderen.

let isExpanded = false;

// ---------- tabbladen ----------

function setView(next) {
  view = next;
  panel.dataset.view = view;
  activate($$('.tab'), $(`.tab[data-view="${view}"]`)); // het instellingenscherm heeft geen tabblad
  for (const v of $$('.view')) v.hidden = v.dataset.view !== view;
  $('.panel-body').scrollTop = 0;
  if (view === 'projects') loadProjects();
  else clearTimeout(projTimer);
  if (view === 'tips') loadTips();
  if (view === 'trend') loadTrend();
  else clearTimeout(trendTimer);
}

for (const t of $$('.tab')) t.addEventListener('click', () => setView(t.dataset.view));

// ---------- in- en uitklappen ----------

// Mappen alleen tonen als er de afgelopen 30 dagen lokale Code- of Cowork-sessies zijn.
async function updateMappenTab() {
  let has = true;
  try {
    const data = await window.widget.projects(Date.now() - 30 * DAY_MS);
    has = data.projects.length > 0;
  } catch { /* bij twijfel tonen */ }
  $('.tab[data-view="projects"]').hidden = !has;
  if (!has && view === 'projects') setView('limits');
}

function expand() {
  if (isExpanded) return;
  isExpanded = true;
  updateMappenTab();
  pill.hidden = true;
  panel.hidden = false;
  window.widget.expand(); // het paneel houdt zijn eigen hoogte; langere inhoud scrolt
  if (view === 'settings') openSettings();
  else setView(view); // actuele gegevens laden voor het open tabblad
}

// Interface terug naar de pil. `tellMain` is false als het hoofdproces het venster al klein maakte.
function collapse(tellMain = true) {
  if (!isExpanded) return;
  isExpanded = false;
  clearTimeout(trendTimer); // dicht: grafieken en mappen niet op de achtergrond verversen
  clearTimeout(projTimer);
  panel.hidden = true;
  pill.hidden = false;
  if (tellMain) window.widget.collapse();
}

// ---------- slepen vs. klikken ----------

function draggable(target, onClick) {
  let start = null;
  let dragging = false;
  target.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || e.target.closest('button')) return;
    start = { x: e.screenX, y: e.screenY };
    dragging = false;
    target.setPointerCapture(e.pointerId);
  });
  target.addEventListener('pointermove', (e) => {
    if (!start) return;
    if (!dragging && Math.hypot(e.screenX - start.x, e.screenY - start.y) > 4) {
      dragging = true;
      window.widget.dragStart();
    }
    if (dragging) window.widget.dragMove();
  });
  target.addEventListener('pointerup', () => {
    if (!start) return;
    start = null;
    if (dragging) window.widget.dragEnd();
    else if (onClick) onClick();
  });
}

draggable(pill, expand);
draggable($('.panel-head'), () => collapse()); // klik op de bovenbalk = inklappen, slepen = verplaatsen

// ---------- toetsenbord ----------
// Enter of spatie opent de pil, Escape klapt het paneel weer in. De focus gaat mee, zodat je met Tab verder kunt.

pill.addEventListener('keydown', (e) => {
  if (e.target !== pill || (e.key !== 'Enter' && e.key !== ' ')) return; // de logboekknop doet zijn eigen ding
  e.preventDefault();
  expand();
  ($('.tab.active') || $('#btn-settings')).focus();
});
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || !isExpanded) return;
  collapse();
  pill.focus();
});

// ---------- formaat: aan een hoek slepen ----------
// Het hoofdproces schaalt het hele venster (zoom), dus de verhoudingen blijven gelijk.

for (const grip of $$('.rz')) {
  let active = false;
  const end = () => {
    if (!active) return;
    active = false;
    document.body.classList.remove('resizing');
    window.widget.resizeEnd();
  };
  grip.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    active = true;
    grip.setPointerCapture(e.pointerId);
    document.body.classList.add('resizing');
    window.widget.resizeStart(grip.dataset.corner);
  });
  grip.addEventListener('pointermove', () => active && window.widget.resizeMove());
  grip.addEventListener('pointerup', end);
  grip.addEventListener('lostpointercapture', end);
}
