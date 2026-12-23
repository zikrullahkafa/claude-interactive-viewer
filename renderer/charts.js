'use strict';
// Bouwstenen voor de grafieken (SVG, zonder bibliotheek): vlak met hulplijnen, aanwijsvakje,
// gestapelde staven, tabel en legenda. renderer/trend.js vult ze.

const dayShortFmt = new Intl.DateTimeFormat('nl-NL', { weekday: 'short', day: 'numeric' });
const dateShortFmt = new Intl.DateTimeFormat('nl-NL', { day: 'numeric', month: 'short' });
const weekdayFmt = new Intl.DateTimeFormat('nl-NL', { weekday: 'long', day: 'numeric', month: 'long' });
const tipFmt = new Intl.DateTimeFormat('nl-NL', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

// Gedeelde opbouw: plotvlak, horizontale hulplijnen met labels, tijdlabels onderaan.
function chartFrame(box, { yMax, yTicks, yFormat, xStart, xEnd, xLabels }) {
  box.replaceChildren();
  const W = box.clientWidth || 296;
  const H = box.clientHeight || 128;
  const pad = { l: 30, r: 6, t: 6, b: 16 };
  const svg = svgEl('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img' });
  const x = (t) => pad.l + ((t - xStart) / Math.max(1, xEnd - xStart)) * (W - pad.l - pad.r);
  const y = (v) => pad.t + (1 - v / yMax) * (H - pad.t - pad.b);
  for (const v of yTicks) {
    svg.append(svgEl('line', { x1: pad.l, x2: W - pad.r, y1: y(v), y2: y(v) }, 'gridline'));
    const lbl = svgEl('text', { x: pad.l - 5, y: y(v) + 3, 'text-anchor': 'end' }, 'axis-label');
    lbl.textContent = yFormat(v);
    svg.append(lbl);
  }
  for (const [t, text, anchor] of xLabels) {
    const lbl = svgEl('text', { x: x(t), y: H - 3, 'text-anchor': anchor || 'middle' }, 'axis-label');
    lbl.textContent = text;
    svg.append(lbl);
  }
  box.append(svg);
  return { svg, W, H, pad, x, y };
}

function showTooltip(box, px, py, head, rows) {
  let tip = $('.tooltip', box);
  if (!tip) {
    tip = el('div', 'tooltip');
    box.append(tip);
  }
  tip.replaceChildren(el('div', 'tt-head', head));
  for (const [color, label, value] of rows) {
    const row = el('div', 'tt-row');
    const key = el('i', 'key key-box');
    key.style.background = color;
    row.append(key, el('span', null, label), el('b', null, value));
    tip.append(row);
  }
  tip.hidden = false;
  const bw = box.clientWidth;
  const tw = tip.offsetWidth;
  tip.style.left = `${Math.min(Math.max(0, px + 10), bw - tw)}px`;
  if (px + 10 + tw > bw) tip.style.left = `${Math.max(0, px - tw - 10)}px`;
  tip.style.top = `${Math.max(0, py - 10)}px`;
}

const hideTooltip = (box) => {
  const tip = $('.tooltip', box);
  if (tip) tip.hidden = true;
};

function timeLabels(start, end, bucketHours) {
  const span = end - start;
  const fmt = span <= 1.5 * DAY_MS ? (t) => timeFmt.format(t) : span <= 8 * DAY_MS ? (t) => dayShortFmt.format(t) : (t) => dateShortFmt.format(t);
  return [[start, fmt(start), 'start'], [start + span / 2, fmt(start + span / 2)], [end, fmt(end), 'end']];
}

// Gestapelde staven per tijdsbakje; gedeeld door "verbruik per map" en "verbruik per product".
function drawStacked(box, { starts, bucket, series, fmt, emptyText }) {
  const totals = starts.map((_, i) => series.reduce((a, s) => a + s.values[i], 0));
  const max = Math.max(...totals, 0);
  const step = bucket === 'hour' ? HOUR_MS : DAY_MS;
  const end = starts[starts.length - 1] + step;
  const yMax = niceMax(max);
  const f = chartFrame(box, {
    yMax, yTicks: [0, yMax / 2, yMax], yFormat: (v) => (v === 0 ? '0' : fmt(v)),
    xStart: starts[0], xEnd: end, xLabels: timeLabels(starts[0], starts[starts.length - 1] + step / 2).map((l, i) => (i === 0 ? [starts[0] + step / 2, l[1], 'start'] : l)),
  });
  if (max <= 0) box.append(el('div', 'chart-empty', emptyText));
  const slot = (f.W - f.pad.l - f.pad.r) / starts.length;
  const barW = Math.min(24, Math.max(2, slot - 2));
  starts.forEach((t, i) => {
    const cx = f.x(t + step / 2);
    const g = svgEl('g');
    const hover = svgEl('rect', { x: cx - slot / 2, y: f.pad.t, width: slot, height: f.H - f.pad.t - f.pad.b, visibility: 'hidden' }, 'bar-hover');
    g.append(hover);
    let acc = 0;
    const segs = series.map((sr, si) => ({ v: sr.values[i], si })).filter((x) => x.v > 0);
    segs.forEach(({ v, si }, k) => {
      const y0 = f.y(acc);
      const y1 = f.y(acc + v);
      acc += v;
      const h = Math.max(1, y0 - y1 - (k < segs.length - 1 ? 2 : 0)); // 2px naad tussen segmenten
      g.append(svgEl('rect', { x: cx - barW / 2, y: y0 - h, width: barW, height: h, rx: k === segs.length - 1 ? Math.min(2, barW / 3) : 0, fill: series[si].color }));
    });
    const hit = svgEl('rect', { x: cx - slot / 2, y: 0, width: slot, height: f.H }, 'hit');
    g.append(hit);
    hit.addEventListener('pointerenter', () => {
      hover.setAttribute('visibility', 'visible');
      const label = bucket === 'hour'
        ? `${dateShortFmt.format(t)} · ${timeFmt.format(t)}–${timeFmt.format(t + step)}`
        : weekdayFmt.format(t);
      const rows = segs.slice().reverse().map(({ v, si }) => [series[si].color, series[si].name, fmt(v)]);
      if (!rows.length) rows.push([css('--s-other'), 'Geen verbruik', '–']);
      else if (rows.length > 1) rows.push(['transparent', 'Totaal', fmt(totals[i])]);
      showTooltip(box, (cx / f.W) * box.clientWidth, (f.y(totals[i]) / f.H) * box.clientHeight, label, rows);
    });
    hit.addEventListener('pointerleave', () => {
      hover.setAttribute('visibility', 'hidden');
      hideTooltip(box);
    });
    f.svg.append(g);
  });
}

// Dezelfde cijfers als tabel (zonder kleur leesbaar); open met de knop onder de grafiek.
function renderTable(card, { starts, bucket, series, fmt }) {
  let wrap = $('.data-table', card);
  if (!wrap) {
    const toggle = el('button', 'link-btn table-toggle', 'Als tabel');
    wrap = el('div', 'data-table');
    wrap.hidden = true;
    toggle.addEventListener('click', () => {
      wrap.hidden = !wrap.hidden;
      toggle.textContent = wrap.hidden ? 'Als tabel' : 'Tabel verbergen';
    });
    card.append(toggle, wrap);
  }
  const table = el('table');
  const head = el('tr');
  head.append(el('th', null, bucket === 'hour' ? 'Uur' : 'Dag'), ...series.map((sr) => el('th', null, sr.name)));
  table.append(head);
  starts.forEach((t, i) => {
    if (!series.some((sr) => sr.values[i] > 0)) return; // lege rijen weglaten
    const tr = el('tr');
    tr.append(el('td', null, bucket === 'hour' ? timeFmt.format(t) : dayShortFmt.format(t)), ...series.map((sr) => el('td', null, sr.values[i] ? fmt(sr.values[i]) : '–')));
    table.append(tr);
  });
  wrap.replaceChildren(table);
}

// Legenda met totaal per reeks: ook leesbaar zonder kleur.
function renderLegend(ul, series, fmt) {
  ul.replaceChildren(
    ...series.map((sr) => {
      const li = el('li');
      const key = el('i', 'key key-box');
      key.style.background = sr.color;
      li.title = sr.title || sr.name;
      li.append(key, el('span', null, sr.label || sr.name), el('b', null, fmt(sr.values.reduce((a, v) => a + v, 0))));
      return li;
    })
  );
}
