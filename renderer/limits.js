'use strict';
// Tabblad Limieten en de pil: ringen, percentages, resttijden, meldingen in beeld.

const LIMITS = ['fiveHour', 'sevenDay'];
// Fouten waarbij opnieuw inloggen helpt (zie lib/usage.js); dan staat er een knop Inloggen.
const LOGIN_CODES = ['expired', 'login-needed', 'forbidden', 'no-credentials'];
const shortDateFmt = new Intl.DateTimeFormat('nl-NL', { day: 'numeric', month: 'short' });

// Alles tekenen: na elke meting, bij een ander thema en elke 15 s voor de aftellers.
function render() {
  const u = state.usage || {};
  for (const ring of $$('.ring')) setRing(ring, u[ring.dataset.ring]);
  renderPill(u);
  renderPace(u);
  renderStats(u);
  renderRows(u);
  renderProducts();
  renderNews(u);
  renderError(state.error);

  const plan = $('.plan', panel);
  plan.hidden = !u.plan;
  plan.textContent = u.plan || '';

  const sub = $('#updated');
  sub.textContent = formatAgo(u.fetchedAt);
  sub.title = u.fetchedAt ? `Bijgewerkt op ${dateFmt.format(new Date(u.fetchedAt))}` : '';
  sub.classList.toggle('failed', !!state.error);
  sub.classList.toggle('stale', !state.error && (!u.fetchedAt || Date.now() - new Date(u.fetchedAt) > 10 * 60e3));
}

function setRing(circle, w) {
  const c = 2 * Math.PI * Number(circle.getAttribute('r'));
  circle.style.strokeDasharray = `${c}`;
  // Een klein stukje laten zien bij 0%, zodat de ring als ring herkenbaar blijft.
  const pct = w ? Math.max(w.percent, 0.5) : 0;
  circle.style.strokeDashoffset = `${c * (1 - pct / 100)}`;
  setLevel(circle, w && w.percent);
}

function renderPill(u) {
  for (const key of LIMITS) {
    const w = u[key];
    const b = $(`[data-pct="${key}"]`, pill);
    b.textContent = pctText(w);
    setLevel(b, w && w.percent);
    $(`[data-reset="${key}"]`, pill).textContent = w && w.resetsAt ? shortLeft(w.resetsAt) : '';
  }
  const logBtn = $('#pill-log');
  logBtn.classList.toggle('alert', !!state.error);
  logBtn.title = state.error ? `Er ging iets mis: ${state.error.message}\nKlik om het foutenlogboek te openen` : 'Foutenlogboek openen';
  const stand = `5 uur ${pctText(u.fiveHour)} · week ${pctText(u.sevenDay)}`;
  pill.title = `${stand}\nKlik voor details, sleep om te verplaatsen`;
  pill.setAttribute('aria-label', `Claude-limieten: ${stand}. Openen`);
}

// Balk bovenaan: haal je de reset in dit tempo?
function renderPace(u) {
  const pace = weekPace(u);
  const box = $('#pace');
  box.hidden = !pace;
  if (!pace) return;
  box.classList.remove('lvl-ok', 'lvl-warn', 'lvl-crit');
  box.classList.add(pace.level);
  $('span', box).textContent = pace.text;
}

// De twee grote getallen naast de ringen.
function renderStats(u) {
  $('#center-pct').textContent = pctText(u.fiveHour);
  for (const stat of $$('.stat')) {
    const w = u[stat.dataset.key];
    setLevel(stat, w && w.percent);
    $('.stat-value', stat).innerHTML = w ? `${Math.round(w.percent)}<small>%</small>` : '–';
    $('.stat-reset', stat).textContent = w ? formatReset(w.resetsAt, true) : 'Geen gegevens';
    $('.stat-reset', stat).title = w && w.resetsAt ? `Reset op ${dateFmt.format(new Date(w.resetsAt))}` : '';
  }
}

// Extra regels: per model, extra gebruik en alles wat Anthropic nieuw toevoegt.
function renderRows(u) {
  const rows = [
    // een modellimiet op 0% zonder resettijd is niet in gebruik
    ...(u.models || []).filter((m) => m.percent > 0 || m.resetsAt).map((m) => [`Week · ${m.name}`, m]),
    ['Extra gebruik', u.extra],
    ...(u.other || []).map((o) => [o.label, o]),
  ].filter(([, w]) => w);
  $('#rows').replaceChildren(...rows.map(([label, w]) => limitRow(label, w)));
}

function limitRow(label, w) {
  const row = el('div', 'row');
  setLevel(row, w.percent);
  row.title = w.resetsAt ? (w.expires ? `Verloopt op ${dateFmt.format(new Date(w.resetsAt))}` : formatReset(w.resetsAt)) : '';
  const bar = el('div', 'bar');
  const fill = el('div', 'fill');
  fill.style.width = `${w.percent}%`;
  bar.append(fill);
  row.append(el('span', null, label), bar, el('b', null, pctText(w)));
  const parts = [];
  if (w.remainingDollars != null) parts.push(`${money(w.remainingDollars)} van ${money(w.limitDollars)} over`);
  if (w.expires && w.resetsAt) parts.push(`verloopt ${shortDateFmt.format(new Date(w.resetsAt))}`);
  if (parts.length) row.append(el('small', null, parts.join(' · ')));
  return row;
}

// Verdeling van je week per product.
function renderProducts() {
  const products = usedProducts();
  const box = $('#products');
  box.hidden = !products.length;
  if (!products.length) return;
  const color = (r) => css(PRODUCT_VARS[r.key] || '--s-other');
  $('.stack', box).replaceChildren(
    ...products.map((r) => {
      const seg = el('i');
      seg.style.width = `${r.percent}%`;
      seg.style.background = color(r);
      seg.title = `${r.name}: ${r.percent}%`;
      return seg;
    })
  );
  $('.legend', box).replaceChildren(
    ...products.map((r) => {
      const item = el('span');
      const dot = el('i');
      dot.style.background = color(r);
      item.append(dot, `${r.name} `, el('b', null, `${r.percent}%`));
      return item;
    })
  );
}

// Iets nieuws van Anthropic, bijvoorbeeld een gratis reset.
function renderNews(u) {
  const news = $('#news');
  const acked = new Set(state.ackNews || []);
  const fresh = (u.newFields || []).filter((f) => !acked.has(f.key)).map((f) => f.key);
  news.hidden = !fresh.length;
  if (!fresh.length) return;
  const ok = el('button', 'link-btn', 'Begrepen');
  ok.addEventListener('click', () => window.widget.ackNews(fresh));
  news.replaceChildren(
    el('b', null, 'Er staat iets nieuws in je account. '),
    `Mogelijk een gratis reset of aanbieding; kijk op claude.ai bij Instellingen → Gebruik. (${fresh.join(', ')}) `,
    ok
  );
}

// Foutmelding, zo nodig met de knop Inloggen.
function renderError(error) {
  const box = $('#error');
  const message = error ? error.message : '';
  box.hidden = !error;
  if (!error) box.replaceChildren();
  else if (box.dataset.message !== message) {
    // Alleen opnieuw opbouwen als de melding verandert (render loopt elke 15 s).
    box.replaceChildren(message);
    if (LOGIN_CODES.includes(error.code)) box.append(loginButton());
  }
  box.dataset.message = message;
}

function loginButton() {
  const btn = el('button', 'error-btn', 'Inloggen');
  btn.title = 'Opent een venster dat je laat inloggen bij Claude; daarna werkt de widget vanzelf weer';
  btn.addEventListener('click', () => {
    window.widget.openLogin();
    btn.disabled = true;
    btn.textContent = 'Inlogvenster geopend…';
  });
  return btn;
}
