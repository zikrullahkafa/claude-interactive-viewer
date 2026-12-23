'use strict';
// Nepgegevens voor de demomodus (`npm run demo`) en de rooktest.

// Weekpercentage dat oploopt en zondag terugvalt, 5 uur met pieken.
function demoHistory(sinceMs, now = Date.now()) {
  const out = [];
  for (let t = Math.max(sinceMs, now - 30 * 86400e3); t <= now; t += 20 * 60e3) {
    const hourOfDay = new Date(t).getHours();
    const awake = hourOfDay >= 8 && hourOfDay <= 23;
    const week = ((t / 86400e3 + 3) % 7) / 7;
    const f = awake ? Math.round(Math.abs(Math.sin(t / 5400e3)) * 70) : 0;
    const chat = 10 + Math.round(Math.abs(Math.sin(t / 2e8)) * 20);
    out.push({ t, f, w: Math.round(week * 85), p: { claude_code: 5, chat, cowork: 95 - chat, other: 0 } });
  }
  return out;
}

function demoUsage(now = Date.now()) {
  const t = (now / 60000) % 100;
  const at = (days) => new Date(now + days * 86400e3).toISOString();
  return {
    fiveHour: { percent: 20 + (t % 60), resetsAt: new Date(now + 2.3 * 3600e3).toISOString() },
    sevenDay: { percent: 61, resetsAt: at(3.6) },
    models: [{ key: 'fable', name: 'Fable', percent: 42, resetsAt: at(3.6) }],
    extra: null,
    other: [{ key: 'iguana_necktie', label: 'Cloudsessietegoed', expires: true, percent: 8.75, resetsAt: at(13), limitDollars: 100, usedDollars: 8.75, remainingDollars: 91.25 }],
    products: { since: null, rows: [{ key: 'claude_code', name: 'Claude Code', percent: 0 }, { key: 'chat', name: 'Chats', percent: 10 }, { key: 'cowork', name: 'Cowork', percent: 90 }] },
    newFields: [],
    plan: 'max',
    fetchedAt: at(0),
  };
}

module.exports = { demoHistory, demoUsage };
