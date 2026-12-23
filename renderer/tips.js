'use strict';
// Tabblad Tips. De inhoud staat in lib/tips.js (getest); hier alleen de weergave.

// "**vet**" in tiptekst wordt <b>; tekst wordt nooit als HTML gelezen.
function rich(text) {
  const span = el('span');
  String(text).split('**').forEach((part, i) => span.append(i % 2 ? el('b', null, part) : part));
  return span;
}

function copyButton(text) {
  const b = el('button', 'copy-btn', 'Kopieer');
  b.type = 'button';
  b.addEventListener('click', async () => {
    await window.widget.copyText(text);
    b.textContent = 'Gekopieerd ✓';
    setTimeout(() => (b.textContent = 'Kopieer'), 1500);
  });
  return b;
}

const EFFECT_LABEL = { 3: 'groot', 2: 'middel', 1: 'klein' };

function effectBadge(effect) {
  const b = el('span', `effect e${effect}`);
  b.append(el('i'), el('i'), el('i'), ` ${EFFECT_LABEL[effect]}`);
  b.title = `Effect: ${EFFECT_LABEL[effect]}`;
  return b;
}

function tipCard(t, open) {
  const card = el('details', 'tip-card');
  card.open = open;
  const head = el('summary');
  const meta = el('div', 'tip-meta');
  meta.append(el('span', 'tip-area', t.areaLabel), effectBadge(t.effect));
  head.append(meta, el('div', 'tip-title', t.title));
  card.append(head);

  const body = el('div', 'tip-content');
  body.append(el('p', 'tip-why', t.why));
  if (t.personal) {
    const me = el('p', 'tip-personal');
    me.append(el('b', null, 'Bij jou: '), t.personal);
    body.append(me);
  }
  body.append(el('div', 'tip-how', 'Zo doe je het'));
  const ol = el('ol', 'tip-steps');
  for (const step of t.steps) {
    const li = el('li');
    li.append(rich(typeof step === 'string' ? step : step.text));
    if (step.prompt || step.cmd) {
      const snip = el('div', step.cmd ? 'snippet cmd' : 'snippet');
      snip.append(el(step.cmd ? 'code' : 'pre', null, step.prompt || step.cmd), copyButton(step.prompt || step.cmd));
      li.append(snip);
    }
    ol.append(li);
  }
  body.append(ol);
  const eff = el('p', 'tip-effect');
  eff.append(el('b', null, `Effect: ${EFFECT_LABEL[t.effect]}. `), t.effectText);
  body.append(eff);
  card.append(body);
  return card;
}

function statusTip(level, title, text) {
  const li = el('li', `tip-status ${level}`);
  li.append(el('div', 'tip-title', title), el('div', 'tip-body', text));
  return li;
}

function renderTips(u, data) {
  const out = [];
  const pace = weekPace(u);
  if (pace) out.push(statusTip(pace.level, 'Weektempo', pace.text));
  if (u.fiveHour && u.fiveHour.percent >= 80) {
    out.push(statusTip('lvl-crit', '5-uurslimiet bijna op', `Grote taken kun je beter na de reset doen (${formatReset(u.fiveHour.resetsAt)}).`));
  }
  const { mix, tips } = window.Tips.buildTips(u, data);
  const intro = el('li', 'tip-intro');
  intro.append(mix.length
    ? `Je verbruik deze week: ${mix.map((m) => `${m.name} ${m.percent}%`).join(' · ')}. De tips staan op volgorde van wat bij jou het meest oplevert.`
    : 'De tips staan op volgorde van wat meestal het meest oplevert.');
  out.push(intro);
  tips.forEach((t, i) => {
    const li = el('li');
    li.append(tipCard(t, i < 2));
    out.push(li);
  });
  $('#tips').replaceChildren(...out);
}

async function loadTips() {
  let data = null;
  try {
    const saved = period;
    period = 'week';
    const since = periodStart();
    period = saved;
    data = await window.widget.projects(since);
  } catch { /* zonder logboeken alleen de algemene tips */ }
  renderTips(state.usage || {}, data);
}

// Bronnen onder de tips (alleen pagina's van Anthropic).
$('#tip-sources').replaceChildren(...window.Tips.SOURCES.map((src) => {
  const a = el('button', 'link-btn', src.label);
  a.type = 'button';
  a.addEventListener('click', () => window.widget.openLink(src.url));
  return a;
}));
