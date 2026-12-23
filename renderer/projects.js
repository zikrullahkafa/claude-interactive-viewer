'use strict';
// Tabblad Mappen: verbruik per map van Claude Code en Cowork op deze computer.

let period = 'week';
let projTimer = null;
const openProjects = new Set();

function renderProjects(data) {
  const list = $('#proj-list');
  // De lijst wordt elke 2 minuten opnieuw opgebouwd: de focus blijft op dezelfde map staan.
  const focused = list.contains(document.activeElement) ? document.activeElement.dataset.path : null;
  list.replaceChildren();
  $('#proj-cost').textContent = money(data.cost || 0);
  $('#proj-count').textContent = `${formatTokens(data.total)} tokens · ${data.projects.length === 1 ? '1 map' : `${data.projects.length} mappen`}`;
  $('#proj-since').textContent = `Sinds ${dateFmt.format(new Date(data.since))}`;
  $('#price-note').textContent = data.priceNote || ''; // model zonder eigen prijs in lib/pricing.js
  $('#price-note').hidden = !data.priceNote;

  // Welk deel van je weekverbruik staat niet op deze computer? (alleen voor "Deze week")
  const coverage = $('#coverage');
  const hasCowork = data.projects.some((p) => p.source === 'Cowork');
  const missing = usedProducts().filter((r) => r.key === 'chat' || r.key === 'other' || (r.key === 'cowork' && !hasCowork));
  coverage.hidden = period !== 'week' || !missing.length;
  if (!coverage.hidden) {
    coverage.replaceChildren(
      el('b', null, `${missing.reduce((a, r) => a + r.percent, 0)}% van je weekverbruik staat niet op deze computer`),
      ` (${missing.map((r) => `${r.name} ${r.percent}%`).join(', ')}). ` +
        (missing.some((r) => r.key === 'cowork') ? 'Cowork-sessies die in de cloud draaien laten hier geen logboek achter. ' : '') +
        'De verdeling per product staat bij Limieten.'
    );
  }
  if (!data.projects.length) {
    list.append(el('li', 'proj-empty', 'Geen Claude Code- of Cowork-sessies in deze periode.'));
    return;
  }
  const max = data.projects[0].cost || data.projects[0].tokens;
  for (const p of data.projects) {
    const li = el('li', 'proj');
    li.title = p.path;
    const top = el('button', 'proj-top'); // Enter of spatie klikt; de klik geldt voor de hele regel
    top.type = 'button';
    top.dataset.path = p.path;
    const name = el('span', 'proj-name', p.name);
    name.prepend(el('i', `src src-${p.source.toLowerCase()}`, p.source));
    top.append(name, el('span', 'proj-tokens', money(p.cost)));
    const bar = el('div', 'bar');
    const fill = el('div', 'fill');
    fill.style.width = `${((data.projects[0].cost ? p.cost : p.tokens) / max) * 100}%`;
    bar.append(fill);
    const models = p.models.map((m) => `${m.name} ${share(m.cost, p.cost)}%`).join(' · ');
    const meta = el(
      'div',
      'proj-meta',
      `${share(p.cost, data.cost)}% · ${formatTokens(p.tokens)} tokens · ${p.sessions} ${p.sessions === 1 ? 'sessie' : 'sessies'} · ${models}`
    );
    const detail = el('div', 'proj-detail');
    for (const [label, value] of [
      ['Invoer', p.input],
      ['Uitvoer', p.output],
      ['Cache geschreven', p.cacheWrite],
      ['Cache gelezen', p.cacheRead],
      ['Waarvan denktokens', p.thinking],
      ['Antwoorden', p.messages],
      ['Context per antwoord', p.messages ? Math.round((p.input + p.cacheRead + p.cacheWrite) / p.messages) : 0],
    ]) {
      detail.append(el('span', null, label), el('b', null, numFmt.format(value)));
    }
    const efforts = p.efforts.filter((e) => e.name !== 'onbekend');
    if (efforts.length) {
      detail.append(el('span', 'wide', `Effort: ${efforts.map((e) => `${e.name} ${share(e.cost, p.cost)}%`).join(' · ')}`));
    }
    detail.append(el('span', 'path', p.path));
    li.append(top, bar, meta, detail);
    const showOpen = () => {
      li.classList.toggle('open', openProjects.has(p.path));
      top.setAttribute('aria-expanded', openProjects.has(p.path));
    };
    li.addEventListener('click', () => {
      if (openProjects.has(p.path)) openProjects.delete(p.path);
      else openProjects.add(p.path);
      showOpen();
    });
    showOpen();
    list.append(li);
    if (p.path === focused) top.focus();
  }
}

async function loadProjects() {
  clearTimeout(projTimer);
  const week = state.usage && state.usage.sevenDay;
  try {
    renderProjects(await window.widget.projects(periodStart(period, week && week.resetsAt)));
  } catch {
    $('#proj-list').replaceChildren(el('li', 'proj-empty', 'Kon de sessielogboeken niet lezen.'));
  }
  if (view === 'projects') projTimer = setTimeout(loadProjects, 2 * 60 * 1000);
}

for (const b of $$('.period')) {
  b.addEventListener('click', () => {
    period = b.dataset.period;
    activate($$('.period'), b);
    loadProjects();
  });
}
