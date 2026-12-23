'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { fetchUsage, normalize, parseCredentials, testing } = require('../lib/usage');

const SAMPLE = {
  five_hour: { utilization: 34.0, resets_at: '2026-10-23T12:00:00Z' },
  seven_day: { utilization: 61.5, resets_at: '2026-10-27T08:00:00Z' },
  seven_day_opus: { utilization: 0, resets_at: null },
  seven_day_sonnet: null,
  extra_usage: { is_enabled: false },
};

function withCreds(creds) {
  testing.reset();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cuw-'));
  fs.writeFileSync(path.join(dir, '.credentials.json'), JSON.stringify({ claudeAiOauth: creds }));
  process.env.CLAUDE_CONFIG_DIR = dir;
  delete process.env.CLAUDE_CODE_OAUTH_TOKEN;
}

test('normalize zet API-velden om', () => {
  const u = normalize(SAMPLE, 'max');
  assert.deepStrictEqual(u.fiveHour, { percent: 34, resetsAt: '2026-10-23T12:00:00Z' });
  assert.strictEqual(u.sevenDay.percent, 61.5);
  assert.deepStrictEqual(u.models, [{ key: 'opus', name: 'Opus', percent: 0, resetsAt: null }]);
  assert.strictEqual(u.extra, null);
  assert.strictEqual(u.plan, 'max');
  assert.deepStrictEqual(u.other, []);
});

test('onbekende limieten worden ook doorgegeven', () => {
  const u = normalize({ ...SAMPLE, seven_day_oauth_apps: { utilization: 12, resets_at: null }, brand_new_limit: { utilization: 3 }, iets_anders: 5 });
  assert.deepStrictEqual(u.other, [
    { key: 'seven_day_oauth_apps', label: 'Week · Apps', expires: false, percent: 12, resetsAt: null },
    { key: 'brand_new_limit', label: 'Brand new limit', expires: false, percent: 3, resetsAt: null },
  ]);
  const c = normalize({ ...SAMPLE, iguana_necktie: { utilization: 6, resets_at: '2026-11-05T07:59:00Z' } });
  assert.strictEqual(c.other[0].label, 'Cloudsessietegoed');
  assert.strictEqual(c.other[0].expires, true);
});

test('weeklimieten per model uit de lijst "limits"', () => {
  const at = '2026-12-26T10:59:59.943648+00:00';
  const scoped = (name, percent, more) => ({ kind: 'weekly_scoped', group: 'weekly', percent, resets_at: at, scope: { model: { id: null, display_name: name }, surface: null }, ...more });
  const limits = [
    { kind: 'session', percent: 12, resets_at: at, scope: null, is_active: true },
    { kind: 'weekly_all', percent: 40, resets_at: at, scope: null, is_active: false },
    scoped('Fable', 69, { severity: 'warning', is_active: false }), // telt ook als is_active false is
    scoped('Opus 5', 130),
  ];
  const u = normalize({ ...SAMPLE, seven_day_opus: null, limits });
  assert.deepStrictEqual(u.models, [
    { key: 'fable', name: 'Fable', percent: 69, resetsAt: at },
    { key: 'opus-5', name: 'Opus 5', percent: 100, resetsAt: at },
  ]);
  // Staat een model in de lijst én in het oude veld, dan telt de lijst.
  const both = normalize({ ...SAMPLE, limits: [scoped('Opus', 55)] });
  assert.deepStrictEqual(both.models.map((m) => [m.key, m.percent]), [['opus', 55]]);
  // Onbekende of kapotte vormen: overslaan, nooit een fout.
  const odd = [null, 5, {}, { kind: 'weekly_scoped' }, { kind: 'weekly_scoped', percent: 5, scope: { model: null, surface: 'cowork' } }, scoped('Fable', '69'), scoped('', 5)];
  for (const l of [odd, null, {}, 'x', undefined]) assert.deepStrictEqual(normalize({ ...SAMPLE, seven_day_opus: null, limits: l }).models, []);
  // Het aandeel dat je aan een model mag besteden is geen "iets nieuws".
  assert.deepStrictEqual(normalize({ ...SAMPLE, limits, weekly_scoped_shares: { fable: 50 } }).newFields, []);
});

test('parseCredentials accepteert alleen geldige inhoud', () => {
  assert.strictEqual(parseCredentials('geen json'), null);
  assert.strictEqual(parseCredentials('{}'), null);
  assert.strictEqual(parseCredentials(JSON.stringify({ claudeAiOauth: { accessToken: 'x' } })).accessToken, 'x');
});

test('fetchUsage stuurt token en beta-header mee', async () => {
  withCreds({ accessToken: 'tok', expiresAt: Date.now() + 3600e3, subscriptionType: 'pro' });
  let seen;
  const u = await fetchUsage({
    fetchImpl: async (url, opts) => {
      seen = { url, opts };
      return { ok: true, status: 200, json: async () => SAMPLE };
    },
  });
  assert.strictEqual(seen.opts.headers.Authorization, 'Bearer tok');
  assert.strictEqual(seen.opts.headers['anthropic-beta'], 'oauth-2025-04-20');
  assert.strictEqual(u.plan, 'pro');
  assert.strictEqual(u.fiveHour.percent, 34);
});

test('verlopen token zonder refresh-token wordt niet verstuurd', async () => {
  withCreds({ accessToken: 'tok', expiresAt: Date.now() - 1000 });
  await assert.rejects(fetchUsage({ fetchImpl: () => assert.fail('mag niet') }), { code: 'expired' });
});

test('HTTP-fouten worden vertaald', async () => {
  withCreds({ accessToken: 'tok' });
  const respond = (status) => ({ fetchImpl: async () => ({ ok: false, status }) });
  await assert.rejects(fetchUsage(respond(401)), { code: 'expired' }); // geen refresh-token om mee te vernieuwen
  await assert.rejects(fetchUsage(respond(403)), { code: 'forbidden' });
  await assert.rejects(fetchUsage(respond(429)), { code: 'rate-limited' });
  await assert.rejects(fetchUsage(respond(500)), { code: 'http' });
});

test('429: neemt mee hoe lang Anthropic vraagt te wachten', async () => {
  withCreds({ accessToken: 'tok' });
  const wait = async (value) => {
    const err = await fetchUsage({ fetchImpl: async () => ({ ok: false, status: 429, headers: new Headers(value ? { 'retry-after': value } : {}) }) }).catch((e) => e);
    return err.retryAfterMs;
  };
  assert.strictEqual(await wait('1800'), 1800e3);
  assert.strictEqual(await wait(null), 0);
  assert.strictEqual(await wait('onzin'), 0);
  const date = await wait(new Date(Date.now() + 600e3).toUTCString());
  assert.ok(date > 590e3 && date <= 600e3, String(date));
});

test('verlopen token wordt vernieuwd en teruggeschreven', async () => {
  withCreds({ accessToken: 'oud', refreshToken: 'r1', expiresAt: Date.now() - 1000, subscriptionType: 'max', scopes: ['a'] });
  const calls = [];
  const u = await fetchUsage({
    fetchImpl: async (url, opts) => {
      calls.push(url);
      if (opts.method === 'POST') {
        assert.deepStrictEqual(JSON.parse(opts.body).refresh_token, 'r1');
        return { ok: true, status: 200, json: async () => ({ access_token: 'nieuw', refresh_token: 'r2', expires_in: 28800 }) };
      }
      assert.strictEqual(opts.headers.Authorization, 'Bearer nieuw');
      return { ok: true, status: 200, json: async () => SAMPLE };
    },
  });
  assert.strictEqual(u.fiveHour.percent, 34);
  const saved = JSON.parse(fs.readFileSync(path.join(process.env.CLAUDE_CONFIG_DIR, '.credentials.json'), 'utf8')).claudeAiOauth;
  assert.strictEqual(saved.accessToken, 'nieuw');
  assert.strictEqual(saved.refreshToken, 'r2');
  assert.strictEqual(saved.subscriptionType, 'max'); // andere velden blijven staan
  assert.ok(saved.expiresAt > Date.now() + 7 * 3600e3);
  assert.strictEqual(calls.length, 2);
});

test('geweigerd refresh-token vraagt om opnieuw inloggen', async () => {
  withCreds({ accessToken: 'oud', refreshToken: 'r1', expiresAt: Date.now() - 1000 });
  await assert.rejects(
    fetchUsage({ fetchImpl: async () => ({ ok: false, status: 400, json: async () => ({}) }) }),
    { code: 'login-needed' }
  );
});

test('401 op geldig token leidt tot één vernieuwing', async () => {
  withCreds({ accessToken: 'a', refreshToken: 'r1', expiresAt: Date.now() + 3600e3 });
  let gets = 0;
  const u = await fetchUsage({
    fetchImpl: async (url, opts) => {
      if (opts.method === 'POST') return { ok: true, status: 200, json: async () => ({ access_token: 'b', expires_in: 3600 }) };
      gets++;
      return opts.headers.Authorization === 'Bearer b'
        ? { ok: true, status: 200, json: async () => SAMPLE }
        : { ok: false, status: 401 };
    },
  });
  assert.strictEqual(gets, 2);
  assert.strictEqual(u.sevenDay.percent, 61.5);
});

test('leest echte velden: tegoed in dollars, verdeling per product, nieuwe velden', () => {
  const raw = {
    ...SAMPLE,
    iguana_necktie: { utilization: 8.75, resets_at: '2026-11-05T07:59:00+00:00', limit_dollars: 100, used_dollars: 8.75, remaining_dollars: 91.25 },
    amber_cistern: null,
    pace: null,
    limits: [{ kind: 'session' }],
    seven_day_breakdown: {
      window_started_at: '2026-10-18T08:00:00Z',
      rows: [
        { key: 'claude_code', display_name: 'Claude Code', percent: 0 },
        { key: 'chat', display_name: 'Chats', percent: 10 },
        { key: 'cowork', display_name: 'Cowork', percent: 90 },
      ],
    },
  };
  const u = normalize(raw);
  assert.strictEqual(u.other[0].remainingDollars, 91.25);
  assert.strictEqual(u.other[0].limitDollars, 100);
  assert.deepStrictEqual(u.products.rows.map((r) => [r.name, r.percent]), [['Claude Code', 0], ['Chats', 10], ['Cowork', 90]]);
  assert.deepStrictEqual(u.newFields, []);
  const later = normalize({ ...raw, amber_cistern_offer: { expires_at: '2026-11-01' }, brand_new: { x: 1 } });
  assert.deepStrictEqual(later.newFields, [{ key: 'amber_cistern_offer', isNew: false }, { key: 'brand_new', isNew: true }]);
});

// De nagebootste `security` is een Node-script met shebang; dat draait niet op Windows.
const onMac = { skip: process.platform === 'win32' };

// Nagebootste `security` die het sleutelhanger-item in een bestand bewaart en elke aanroep logt.
// mode: 'ok', 'write-fails' (schrijven geweigerd), 'hang' (reageert nooit, zoals bij een
// onbeantwoorde vraag van macOS) of 'denied' (lezen geweigerd).
function fakeKeychain(t, oauth) {
  testing.reset({ keychainTimeout: 300 });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cuw-kc-'));
  const kc = {
    dir,
    store: path.join(dir, 'item.json'),
    modeFile: path.join(dir, 'mode.txt'),
    callsFile: path.join(dir, 'calls.txt'),
    acctFile: path.join(dir, 'acct.txt'),
    setMode: (m) => fs.writeFileSync(kc.modeFile, m),
    calls: () => (fs.existsSync(kc.callsFile) ? fs.readFileSync(kc.callsFile, 'utf8').trim().split('\n') : []),
    saved: () => JSON.parse(fs.readFileSync(kc.store, 'utf8')).claudeAiOauth,
  };
  fs.writeFileSync(kc.store, JSON.stringify({ claudeAiOauth: oauth }));
  kc.setMode('ok');
  const J = JSON.stringify;
  fs.writeFileSync(
    path.join(dir, 'security'),
    `#!/usr/bin/env node
const fs = require('fs');
const a = process.argv.slice(2);
const mode = fs.readFileSync(${J(kc.modeFile)}, 'utf8');
const kind = a[0] === '-i' ? 'write' : a.includes('-w') ? 'read' : 'acct';
fs.appendFileSync(${J(kc.callsFile)}, kind + '\\n');
if (mode === 'hang') setInterval(() => {}, 1000);
else if (kind === 'write') {
  let input = '';
  process.stdin.on('data', (d) => (input += d)).on('end', () => {
    const m = /add-generic-password -U -a "([^"]*)" -s "Claude Code-credentials" -X ([0-9a-f]+)/.exec(input);
    if (!m || mode === 'write-fails') { process.stderr.write('security: SecKeychainItemModifyContent: error'); process.exit(1); }
    fs.writeFileSync(${J(kc.acctFile)}, m[1]);
    fs.writeFileSync(${J(kc.store)}, Buffer.from(m[2], 'hex').toString('utf8'));
  });
} else if (mode === 'denied') process.exit(51);
else if (kind === 'read') process.stdout.write(fs.readFileSync(${J(kc.store)}, 'utf8'));
else process.stdout.write('keychain: "x"\\n    "acct"<blob>="dopex"\\n');
`,
    { mode: 0o755 }
  );
  const oldPath = process.env.PATH;
  const platform = Object.getOwnPropertyDescriptor(process, 'platform');
  process.env.PATH = `${dir}${path.delimiter}${oldPath}`;
  process.env.CLAUDE_CONFIG_DIR = dir; // geen .credentials.json: valt terug op de sleutelhanger
  delete process.env.CLAUDE_CODE_OAUTH_TOKEN;
  Object.defineProperty(process, 'platform', { value: 'darwin' });
  t.after(() => {
    process.env.PATH = oldPath;
    Object.defineProperty(process, 'platform', platform);
    testing.reset();
  });
  return kc;
}

// Antwoorden van Anthropic: vernieuwen geeft steeds een nieuw token, usage alleen met een bekend token.
function fakeAnthropic(valid = ['nieuw']) {
  const api = { posts: 0, gets: 0 };
  api.fetchImpl = async (url, opts) => {
    if (opts.method === 'POST') {
      api.posts++;
      const n = api.posts === 1 ? 'nieuw' : `nieuw${api.posts}`;
      valid.push(n);
      return { ok: true, status: 200, json: async () => ({ access_token: n, refresh_token: `r${api.posts + 1}`, expires_in: 3600 }) };
    }
    api.gets++;
    const tok = opts.headers.Authorization.slice(7);
    return valid.includes(tok) ? { ok: true, status: 200, json: async () => SAMPLE } : { ok: false, status: 401 };
  };
  return api;
}

test('macOS: token uit de sleutelhanger wordt vernieuwd en teruggeschreven', onMac, async (t) => {
  const kc = fakeKeychain(t, { accessToken: 'oud', refreshToken: 'r1', expiresAt: Date.now() - 1000, subscriptionType: 'pro' });
  const u = await fetchUsage({ fetchImpl: fakeAnthropic().fetchImpl });
  assert.strictEqual(u.fiveHour.percent, 34);
  const saved = kc.saved();
  assert.strictEqual(saved.accessToken, 'nieuw');
  assert.strictEqual(saved.refreshToken, 'r2');
  assert.strictEqual(saved.subscriptionType, 'pro');
  assert.strictEqual(fs.readFileSync(kc.acctFile, 'utf8'), 'dopex'); // hetzelfde item bijgewerkt
});

test('macOS: geldig token wordt niet bij elke meting opnieuw uit de sleutelhanger gelezen', onMac, async (t) => {
  const kc = fakeKeychain(t, { accessToken: 'a', refreshToken: 'r1', expiresAt: Date.now() + 3600e3 });
  const api = fakeAnthropic(['a']);
  for (let i = 0; i < 3; i++) await fetchUsage({ fetchImpl: api.fetchImpl });
  assert.deepStrictEqual(kc.calls(), ['read']);
  assert.strictEqual(api.gets, 3);
  // Lukt lezen later niet (vraag van macOS, slot), dan werkt het onthouden token gewoon door.
  kc.setMode('denied');
  await fetchUsage({ fetchImpl: api.fetchImpl });
  assert.strictEqual(api.gets, 4);
});

test('macOS: geweigerde sleutelhanger geeft een eigen melding, geen inlogverzoek', onMac, async (t) => {
  const kc = fakeKeychain(t, { accessToken: 'a', expiresAt: Date.now() + 3600e3 });
  kc.setMode('denied');
  await assert.rejects(fetchUsage({ fetchImpl: () => assert.fail('mag niet') }), { code: 'keychain' });
});

test('macOS: sleutelhanger die niet reageert, houdt de widget niet vast', onMac, async (t) => {
  const kc = fakeKeychain(t, { accessToken: 'a', expiresAt: Date.now() + 3600e3 });
  kc.setMode('hang');
  const started = Date.now();
  await assert.rejects(fetchUsage({ fetchImpl: () => assert.fail('mag niet') }), { code: 'keychain' });
  assert.ok(Date.now() - started < 5000);
});

test('macOS: vernieuwd token dat niet weg te schrijven is, blijft bewaard en wordt later opgeslagen', onMac, async (t) => {
  const kc = fakeKeychain(t, { accessToken: 'oud', refreshToken: 'r1', expiresAt: Date.now() - 1000, subscriptionType: 'pro' });
  const api = fakeAnthropic();
  kc.setMode('write-fails');
  const events = [];
  const log = (kind, msg) => events.push(`${kind}: ${msg}`);
  const u = await fetchUsage({ fetchImpl: api.fetchImpl, log });
  assert.strictEqual(u.fiveHour.percent, 34); // gewoon doorwerken
  assert.strictEqual(kc.saved().accessToken, 'oud');
  await fetchUsage({ fetchImpl: api.fetchImpl }); // nog steeds geweigerd: niet opnieuw vernieuwen
  assert.strictEqual(api.posts, 1);
  kc.setMode('ok');
  await fetchUsage({ fetchImpl: api.fetchImpl, log });
  assert.strictEqual(api.posts, 1);
  // Het foutenlogboek vertelt wat er gebeurde, zonder tokens
  assert.match(events[0], /^token: Token vernieuwd maar niet op te slaan in de sleutelhanger/);
  assert.match(events[1], /^token: Bewaard token alsnog opgeslagen in de sleutelhanger/);
  assert.ok(!/\bnieuw\b|\br2\b|\boud\b/.test(events.join(' '))); // "opnieuw" mag wel
  const saved = kc.saved();
  assert.strictEqual(saved.accessToken, 'nieuw');
  assert.strictEqual(saved.refreshToken, 'r2');
  assert.strictEqual(saved.subscriptionType, 'pro');
});

test('macOS: wie intussen opnieuw inlogt, wint van een niet-opgeslagen token', onMac, async (t) => {
  const kc = fakeKeychain(t, { accessToken: 'oud', refreshToken: 'r1', expiresAt: Date.now() - 1000 });
  const api = fakeAnthropic(['vers']);
  kc.setMode('write-fails');
  await fetchUsage({ fetchImpl: api.fetchImpl });
  // De gebruiker logt in via Claude Code: nieuw item in de sleutelhanger.
  fs.writeFileSync(kc.store, JSON.stringify({ claudeAiOauth: { accessToken: 'vers', refreshToken: 'rv', expiresAt: Date.now() + 3600e3 } }));
  kc.setMode('ok');
  await fetchUsage({ fetchImpl: api.fetchImpl });
  assert.strictEqual(kc.saved().accessToken, 'vers'); // niet overschreven
  assert.strictEqual(kc.calls().filter((c) => c === 'write').length, 1); // alleen de mislukte poging
});
