'use strict';
// Tabblad Verloop: limieten door de tijd, verbruik per map en per product, en patronen.

const SERIES_VARS = ['--s1', '--s2', '--s3', '--s4'];
let trendDays = 7;
let trendMetric = 'cost';
let trendTimer = null;
let lastTimeline = null;

// Grafiek 1: 5-uurs- en weeklimiet door de tijd, uit de eigen metingen van de widget.
function drawLimits(points, sinceMs) {
  const box = $('#chart-limits');
  const now = Date.now();
  const f = chartFrame(box, {
    yMax: 100, yTicks: [0, 50, 100], yFormat: (v) => `${v}%`,
    xStart: sinceMs, xEnd: now, xLabels: timeLabels(sinceMs, now),
  });
  const note = $('#limits-note');
  // Over meerdere dagen is de 5-uurslijn een zaag zonder betekenis: dan alleen de week.
  const showFive = now - sinceMs <= 1.5 * DAY_MS;
  $('#legend-5h').hidden = !showFive;
  if (points.length < 2) {
    box.append(el('div', 'chart-empty', 'Nog te weinig metingen. De widget houdt je limieten bij zolang hij openstaat; dit vult zich vanzelf.'));
    note.textContent = '';
    return;
  }
  // Lijn onderbreken waar de widget een tijd dicht was (geen metingen).
  const gap = Math.max(2 * HOUR_MS, (now - sinceMs) / 40);
  const keys = showFive ? [['w', css('--s2')], ['f', css('--s1')]] : [['w', css('--s2')]];
  for (const [key, color] of keys) {
    let d = '';
    points.forEach((p, i) => {
      const jump = i === 0 || p.t - points[i - 1].t > gap;
      d += `${jump ? 'M' : 'L'}${f.x(p.t).toFixed(1)},${f.y(p[key]).toFixed(1)}`;
    });
    f.svg.append(svgEl('path', { d, stroke: color }, 'line'));
  }
  // Waarde aan het eind van elke lijn (geen getal op elk punt).
  const lastP = points[points.length - 1];
  const crosshair = svgEl('line', { y1: f.pad.t, y2: f.H - f.pad.b, visibility: 'hidden' }, 'crosshair');
  const dotF = svgEl('circle', { r: 4, fill: css('--s1'), visibility: 'hidden' }, 'dot');
  const dotW = svgEl('circle', { r: 4, fill: css('--s2'), visibility: 'hidden' }, 'dot');
  const hit = svgEl('rect', { x: f.pad.l, y: 0, width: f.W - f.pad.l - f.pad.r, height: f.H }, 'hit');
  f.svg.append(crosshair, dotW, dotF, hit);
  const nearest = (t) => points.reduce((best, p) => (Math.abs(p.t - t) < Math.abs(best.t - t) ? p : best), points[0]);
  hit.addEventListener('pointermove', (e) => {
    const r = f.svg.getBoundingClientRect();
    const sx = ((e.clientX - r.left) / r.width) * f.W;
    const t = sinceMs + ((sx - f.pad.l) / (f.W - f.pad.l - f.pad.r)) * (now - sinceMs);
    const p = nearest(t);
    const px = f.x(p.t);
    for (const [elm, key] of showFive ? [[dotF, 'f'], [dotW, 'w']] : [[dotW, 'w']]) {
      elm.setAttribute('cx', px);
      elm.setAttribute('cy', f.y(p[key]));
      elm.setAttribute('visibility', 'visible');
    }
    crosshair.setAttribute('x1', px);
    crosshair.setAttribute('x2', px);
    crosshair.setAttribute('visibility', 'visible');
    const rows = [[css('--s2'), 'Week', `${Math.round(p.w)}%`]];
    if (showFive) rows.unshift([css('--s1'), '5 uur', `${Math.round(p.f)}%`]);
    showTooltip(box, (px / f.W) * box.clientWidth, (f.y(showFive ? Math.max(p.f, p.w) : p.w) / f.H) * box.clientHeight, tipFmt.format(p.t), rows);
  });
  hit.addEventListener('pointerleave', () => {
    for (const elm of [dotF, dotW, crosshair]) elm.setAttribute('visibility', 'hidden');
    hideTooltip(box);
  });
  const first = points[0].t;
  note.textContent =
    (first > sinceMs + HOUR_MS ? `Bijgehouden sinds ${tipFmt.format(first)}. ` : '') +
    `Nu: 5 uur ${Math.round(lastP.f)}%, week ${Math.round(lastP.w)}%.` +
    (showFive ? '' : ' De 5-uurslimiet zie je bij 24 uur.');
}

// Verbruik per map (lokale logboeken).
function drawUsage(timeline) {
  const { starts, series, bucket } = timeline;
  const fmt = (n) => (trendMetric === 'cost' ? money(n) : formatTokens(n));
  const mapped = series.map((sr, i) => ({
    name: sr.name,
    label: sr.source ? `${sr.name} · ${sr.source}` : sr.name,
    title: sr.path || sr.name,
    color: sr.other ? css('--s-other') : css(SERIES_VARS[i]),
    values: sr.values.map((v) => (trendMetric === 'cost' ? v.cost : v.tokens)),
  }));
  $('#usage-title').textContent = bucket === 'hour' ? 'Per map, per uur' : 'Per map, per dag';
  drawStacked($('#chart-usage'), { starts, bucket, series: mapped, fmt, emptyText: 'Geen Claude Code- of Cowork-sessies op deze computer in deze periode.' });
  renderLegend($('#usage-legend'), mapped, fmt);
  renderTable($('#chart-usage').closest('.chart-card'), { starts, bucket, series: mapped, fmt });
  const notLocal = usedProducts().filter((r) => r.key !== 'claude_code').map((r) => `${r.name} ${r.percent}%`);
  $('#usage-note').textContent =
    'Alleen Claude Code en Cowork op deze computer' +
    (notLocal.length ? `; ${notLocal.join(', ')} van je week staat er niet in.` : '.');
}

// Verbruik per product (Chats, Cowork, Claude Code) in procent van de weeklimiet, uit eigen metingen.
function drawProducts(data) {
  const { starts, bucket, series } = data;
  const sorted = series.slice().sort((a, b) => PRODUCT_ORDER.indexOf(a.key) - PRODUCT_ORDER.indexOf(b.key));
  const mapped = sorted
    .filter((sr) => sr.values.some((v) => v > 0))
    .map((sr) => ({
      name: PRODUCT_NAMES[sr.key] || sr.key,
      color: css(PRODUCT_VARS[sr.key] || '--s-other'),
      values: sr.values,
    }));
  const fmt = (n) => `${n.toLocaleString('nl-NL', { maximumFractionDigits: n < 10 ? 1 : 0 })}%`;
  $('#products-title').textContent = bucket === 'hour' ? 'Per product, per uur' : 'Per product, per dag';
  drawStacked($('#chart-products'), {
    starts, bucket, series: mapped, fmt,
    emptyText: 'Nog te weinig metingen. De widget houdt dit bij zolang hij draait; dit vult zich vanzelf.',
  });
  renderLegend($('#products-legend'), mapped, fmt);
  renderTable($('#chart-products').closest('.chart-card'), { starts, bucket, series: mapped, fmt });
}

// Patronen: vergelijking met vorige week en een heatmap per dag en tijdvak.
const DAYS = ['ma', 'di', 'wo', 'do', 'vr', 'za', 'zo'];
const DAYS_LONG = ['maandag', 'dinsdag', 'woensdag', 'donderdag', 'vrijdag', 'zaterdag', 'zondag'];

function drawPatterns(p) {
  const fmt = (n) => `${Math.round(n)}%`;
  const c = p.compare;
  const tile = (label, value, extra) => {
    const t = el('div', 'tile');
    const b = el('b', null, value);
    t.append(el('span', null, label), b);
    if (extra) b.after(el('small', null, extra));
    return t;
  };
  const tiles = [];
  if (c) {
    const diff = c.lastWeekSameTime != null ? c.now - c.lastWeekSameTime : null;
    tiles.push(tile('Deze week tot nu', fmt(c.now), diff != null ? `${diff > 0 ? '+' : ''}${Math.round(diff)} t.o.v. vorige week` : null));
    tiles.push(tile('Vorige week in totaal', c.lastWeekTotal != null ? fmt(c.lastWeekTotal) : '–', c.lastWeekTotal == null ? 'nog niet gemeten' : null));
  }
  $('#compare').replaceChildren(...tiles);

  const box = $('#heatmap');
  box.replaceChildren();
  const max = Math.max(0, ...p.heat.flat());
  const cols = p.heat[0].length;
  const W = box.clientWidth || 296;
  const labelW = 22;
  const cell = (W - labelW) / cols;
  const H = 7 * cell + 14;
  const svg = svgEl('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img' });
  const s1 = css('--s1');
  p.heat.forEach((row, d) => {
    const lbl = svgEl('text', { x: 0, y: d * cell + cell / 2 + 3 }, 'axis-label');
    lbl.textContent = DAYS[d];
    svg.append(lbl);
    row.forEach((v, b) => {
      const r = svgEl('rect', { x: labelW + b * cell, y: d * cell, width: cell, height: cell, rx: 3, fill: s1, 'fill-opacity': max ? 0.07 + 0.93 * (v / max) : 0.07 }, 'cell');
      r.addEventListener('pointerenter', () => {
        const from = String(b * p.blockHours).padStart(2, '0');
        const to = String((b + 1) * p.blockHours).padStart(2, '0');
        showTooltip(box, labelW + b * cell + cell, d * cell, `${DAYS_LONG[d]} ${from}:00–${to}:00`, [[s1, 'Verbruikt', `${v.toLocaleString('nl-NL', { maximumFractionDigits: 1 })}% van een week`]]);
      });
      r.addEventListener('pointerleave', () => hideTooltip(box));
      svg.append(r);
    });
  });
  for (const hr of [0, 6, 12, 18]) {
    const lbl = svgEl('text', { x: labelW + (hr / p.blockHours) * cell, y: H - 2 }, 'axis-label');
    lbl.textContent = String(hr).padStart(2, '0');
    svg.append(lbl);
  }
  box.append(svg);
  const scale = el('div', 'heat-scale');
  scale.append('minder', el('i'), 'meer');
  box.append(scale);
  if (p.coveredDays < 3) {
    box.append(el('div', 'chart-empty', 'Nog te weinig metingen voor patronen. Na een paar dagen met de widget open verschijnt hier wanneer je het meest verbruikt.'));
  }
  // Drukste tijdvak in woorden: ook leesbaar zonder kleur.
  let best = null;
  p.heat.forEach((row, d) => row.forEach((v, b) => { if (v > 0 && (!best || v > best.v)) best = { v, d, b }; }));
  $('#patterns-note').textContent = best && p.coveredDays >= 3
    ? `Je verbruikt het meest op ${DAYS_LONG[best.d]} tussen ${String(best.b * p.blockHours).padStart(2, '0')}:00 en ${String((best.b + 1) * p.blockHours).padStart(2, '0')}:00. Gemeten over ${Math.round(p.coveredDays)} dagen.`
    : '';
}

async function loadTrend() {
  clearTimeout(trendTimer);
  const now = Date.now();
  const since = trendDays === 1 ? now - DAY_MS : new Date(now - (trendDays - 1) * DAY_MS).setHours(0, 0, 0, 0);
  try {
    const bucket = trendDays === 1 ? 'hour' : 'day';
    const [points, usage, products] = await Promise.all([
      window.widget.history(since),
      window.widget.projects(since, bucket),
      window.widget.productUsage(since, bucket),
    ]);
    drawLimits(points, since);
    drawProducts(products);
    window.widget.patterns().then(drawPatterns).catch(() => {});
    lastTimeline = usage.timeline;
    drawUsage(lastTimeline);
  } catch {
    $('#chart-usage').replaceChildren(el('div', 'chart-empty', 'Kon de gegevens niet laden.'));
  }
  if (view === 'trend') trendTimer = setTimeout(loadTrend, 3 * 60 * 1000);
}

for (const b of $$('.vperiod')) {
  b.addEventListener('click', () => {
    trendDays = Number(b.dataset.range);
    activate($$('.vperiod'), b);
    loadTrend();
  });
}
for (const b of $$('.metric')) {
  b.addEventListener('click', () => {
    trendMetric = b.dataset.metric;
    activate($$('.metric'), b);
    if (lastTimeline) drawUsage(lastTimeline);
  });
}
