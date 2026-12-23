'use strict';
// Leest het OAuth-token van Claude Code en haalt de gebruikslimieten op.
// Dit is hetzelfde endpoint dat `/usage` in Claude Code gebruikt.

const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFile, spawn } = require('child_process');

const USAGE_URL = 'https://api.anthropic.com/api/oauth/usage';
// OAuth-gegevens van Claude Code zelf; nodig om het token te vernieuwen.
const TOKEN_URLS = ['https://platform.claude.com/v1/oauth/token', 'https://console.anthropic.com/v1/oauth/token'];
const CLIENT_ID = '9d1c250a-e61b-44d9-88ed-5944d1962f5e';
const REFRESH_MARGIN_MS = 5 * 60 * 1000;
const KEYCHAIN_SERVICE = 'Claude Code-credentials';
const SHELL_NAME = process.platform === 'darwin' ? 'Terminal' : 'PowerShell';
const LOGIN_HINT = `Klik op Inloggen hieronder (of typ zelf \`claude auth login\` in ${SHELL_NAME}). Daarna werkt de widget vanzelf weer.`;
// Wachttijd voor `security`: lang genoeg om op een vraag van macOS te klikken, maar nooit eindeloos
// (een eindeloos wachtend `security` hield vroeger elk volgend verversen tegen: de widget bevroor).
let keychainTimeoutMs = 45 * 1000;
const KEYCHAIN_HINT =
  'De Mac gaf geen toegang tot de sleutelhanger (item “Claude Code-credentials”). Kies bij de vraag van macOS “Altijd toestaan”; de widget probeert het over een minuut opnieuw.';

class UsageError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

function configDir() {
  return process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude');
}

const credentialsFile = () => path.join(configDir(), '.credentials.json');

// Laatst gelezen inloggegevens uit de sleutelhanger. Elke keer lezen kost een `security`-proces
// (en soms een vraag van macOS); zolang het token geldig is, is dat niet nodig. Bij een 401 of een
// verlopen token wordt wel opnieuw gelezen.
let keychainMemo = null;
// Vernieuwde tokens die (nog) niet opgeslagen konden worden. Het oude refresh-token is dan al
// ongeldig; daarom onthouden we ze en schrijven ze bij de volgende keer alsnog weg.
let unsaved = null; // { creds, replaced: accessToken dat er stond, source }

function readKeychain() {
  // macOS bewaart de inloggegevens in de sleutelhanger, niet in een bestand.
  return new Promise((resolve, reject) => {
    execFile(
      'security',
      ['find-generic-password', '-s', KEYCHAIN_SERVICE, '-w'],
      { timeout: keychainTimeoutMs },
      (err, stdout) => {
        if (!err) return resolve(stdout.trim());
        // 44 = item bestaat niet (niet ingelogd); ENOENT = geen `security` (geen Mac)
        if (err.code === 44 || err.code === 'ENOENT') return resolve(null);
        // Geweigerd, sleutelhanger op slot of geen antwoord binnen de wachttijd
        reject(new UsageError('keychain', KEYCHAIN_HINT));
      }
    );
  });
}

// Accountnaam van het sleutelhanger-item, zodat we hetzelfde item bijwerken in plaats van een tweede aan te maken.
function keychainAccount() {
  return new Promise((resolve) => {
    execFile('security', ['find-generic-password', '-s', KEYCHAIN_SERVICE], { timeout: 5000 }, (err, stdout) => {
      const m = !err && /"acct"<blob>="([^"]*)"/.exec(stdout);
      resolve(m ? m[1] : os.userInfo().username);
    });
  });
}

// Schrijft via `security -i` (opdracht via stdin), zodat het token niet in de proceslijst verschijnt.
async function writeKeychain(text) {
  const acct = (await keychainAccount()).replace(/["\\]/g, '');
  const hex = Buffer.from(text, 'utf8').toString('hex');
  await new Promise((resolve, reject) => {
    const child = spawn('security', ['-i'], { stdio: ['pipe', 'ignore', 'pipe'] });
    let stderr = '';
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error('sleutelhanger reageerde niet'));
    }, keychainTimeoutMs);
    child.stderr.on('data', (d) => (stderr += d));
    child.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
    child.on('exit', (code) => {
      clearTimeout(timer);
      if (code === 0 && !/error/i.test(stderr)) resolve();
      else reject(new Error(stderr.trim() || `security ${code}`));
    });
    child.stdin.end(`add-generic-password -U -a "${acct}" -s "${KEYCHAIN_SERVICE}" -X ${hex}\n`);
  });
}

function parseCredentials(raw) {
  if (!raw) return null;
  try {
    const oauth = JSON.parse(raw).claudeAiOauth;
    if (!oauth || !oauth.accessToken) return null;
    return {
      accessToken: oauth.accessToken,
      refreshToken: oauth.refreshToken || null,
      expiresAt: typeof oauth.expiresAt === 'number' ? oauth.expiresAt : null,
      subscriptionType: oauth.subscriptionType || null,
    };
  } catch {
    return null;
  }
}

// Leest de inloggegevens uit het bestand of de sleutelhanger.
// useMemo: een nog geldig token uit de sleutelhanger hoeft niet opnieuw gelezen te worden.
async function readCredentials({ useMemo = false } = {}) {
  if (process.env.CLAUDE_CODE_OAUTH_TOKEN) {
    return { accessToken: process.env.CLAUDE_CODE_OAUTH_TOKEN, expiresAt: null, subscriptionType: null, source: 'env' };
  }
  if (unsaved) return { ...unsaved.creds }; // de opslag is verouderd
  return readStored({ useMemo });
}

async function readStored({ useMemo = false } = {}) {
  let creds = null;
  try {
    creds = parseCredentials(fs.readFileSync(credentialsFile(), 'utf8'));
    if (creds) creds.source = 'file';
  } catch {
    // bestand bestaat niet; op macOS volgt de sleutelhanger
  }
  if (!creds && process.platform === 'darwin') {
    if (useMemo && keychainMemo && stillValid(keychainMemo)) return { ...keychainMemo };
    creds = parseCredentials(await readKeychain());
    if (creds) creds.source = 'keychain';
    keychainMemo = creds;
  }
  if (!creds) {
    throw new UsageError('no-credentials', `Geen Claude-login gevonden. ${LOGIN_HINT}`);
  }
  return creds;
}

// Eerder vernieuwde maar niet opgeslagen tokens alsnog wegschrijven. Staat er intussen iets
// anders (opnieuw ingelogd, of Claude Code heeft zelf ververst), dan wint dat.
// log(soort, tekst): gebeurtenissen voor het foutenlogboek (nooit tokens).
const noLog = () => {};
const STORE_NAME = { keychain: 'sleutelhanger', file: 'inlogbestand' };

async function flushUnsaved(log = noLog) {
  if (!unsaved) return;
  let stored = null;
  try {
    stored = await readStored();
  } catch {
    return; // sleutelhanger nu niet bereikbaar: volgende keer opnieuw
  }
  if (stored.accessToken !== unsaved.replaced && stored.accessToken !== unsaved.creds.accessToken) {
    unsaved = null;
    log('token', 'Bewaard token niet meer nodig: er staat intussen een ander token (opnieuw ingelogd of door Claude Code ververst)');
    return;
  }
  try {
    await writeTokens(pickTokens(unsaved.creds), unsaved.source);
    if (unsaved.source === 'keychain') keychainMemo = { ...unsaved.creds };
    log('token', `Bewaard token alsnog opgeslagen in de ${STORE_NAME[unsaved.source] || unsaved.source}`);
    unsaved = null;
  } catch {
    // nog steeds niet: de tokens blijven in het geheugen, zodat de widget gewoon doorwerkt
  }
}

const pickTokens = (c) => {
  const t = { accessToken: c.accessToken, refreshToken: c.refreshToken, expiresAt: c.expiresAt };
  if (c.scopes) t.scopes = c.scopes;
  return t;
};

// Schrijft nieuwe tokens terug in hetzelfde bestand en laat alle andere velden staan.
// Claude Code leest dit bestand opnieuw in, net als wanneer een tweede Claude Code-venster ververst.
async function writeTokens(tokens, source) {
  if (source === 'keychain') {
    const data = JSON.parse(await readKeychain());
    Object.assign(data.claudeAiOauth, tokens);
    await writeKeychain(JSON.stringify(data));
    return;
  }
  const file = credentialsFile();
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  Object.assign(data.claudeAiOauth, tokens);
  const text = JSON.stringify(data);
  const tmp = `${file}.${process.pid}.tmp`;
  try {
    fs.writeFileSync(tmp, text, { mode: 0o600 });
    fs.renameSync(tmp, file);
  } catch {
    try { fs.unlinkSync(tmp); } catch { /* al weg */ }
    fs.writeFileSync(file, text, { mode: 0o600 });
  }
}

function stillValid(c) {
  return !!c.expiresAt && c.expiresAt - Date.now() > REFRESH_MARGIN_MS;
}

async function refreshTokens(creds, fetchImpl, log = noLog) {
  // Vlak ervoor opnieuw lezen: misschien heeft Claude Code net zelf ververst.
  const fresh = await readCredentials();
  if (fresh.accessToken !== creds.accessToken && stillValid(fresh)) return fresh;
  if (!['file', 'keychain'].includes(fresh.source) || !fresh.refreshToken) {
    throw new UsageError('expired', `Token verlopen. ${LOGIN_HINT}`);
  }
  let lastStatus = null;
  for (const url of TOKEN_URLS) {
    let res;
    try {
      res = await fetchImpl(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'User-Agent': 'claude-usage-widget/1.0' },
        body: JSON.stringify({ grant_type: 'refresh_token', refresh_token: fresh.refreshToken, client_id: CLIENT_ID }),
        signal: AbortSignal.timeout(15000),
      });
    } catch {
      continue; // volgende adres proberen
    }
    lastStatus = res.status;
    if (res.status === 400 || res.status === 401) {
      // Refresh-token geweigerd; misschien heeft Claude Code op hetzelfde moment ververst.
      unsaved = null; // dit refresh-token werkt niet meer: vanaf nu weer de opslag volgen
      log('token', `Anthropic weigerde het refresh-token (${res.status})`);
      const again = await readStored();
      if (again.accessToken !== fresh.accessToken && stillValid(again)) {
        log('token', 'Claude Code had intussen zelf ververst; dat token wordt gebruikt');
        return again;
      }
      keychainMemo = null;
      throw new UsageError('login-needed', `Inlog verlopen. ${LOGIN_HINT}`);
    }
    if (!res.ok) continue;
    const body = await res.json().catch(() => ({}));
    if (!body.access_token) continue;
    const tokens = {
      accessToken: body.access_token,
      refreshToken: body.refresh_token || fresh.refreshToken,
      expiresAt: Date.now() + (Number(body.expires_in) || 3600) * 1000,
    };
    if (body.scope) tokens.scopes = String(body.scope).split(' ');
    const next = { ...fresh, ...tokens };
    try {
      await writeTokens(tokens, fresh.source);
      unsaved = null;
      if (fresh.source === 'keychain') keychainMemo = { ...next };
      log('token', `Token vernieuwd en opgeslagen in de ${STORE_NAME[fresh.source] || fresh.source}`);
    } catch (err) {
      // Niet weg te schrijven (sleutelhanger weigerde of reageerde niet). Het oude refresh-token
      // werkt al niet meer, dus niet opgeven: in het geheugen houden en later opnieuw proberen.
      unsaved = { creds: next, replaced: unsaved ? unsaved.replaced : fresh.accessToken, source: fresh.source };
      log('token', `Token vernieuwd maar niet op te slaan in de ${STORE_NAME[fresh.source] || fresh.source} (${err.message}); bewaard in het geheugen, wordt later opnieuw geprobeerd`);
    }
    return next;
  }
  throw lastStatus
    ? new UsageError('http', `Token vernieuwen mislukt (${lastStatus}). Probeer het later opnieuw.`)
    : new UsageError('network', 'Geen verbinding met Anthropic.');
}

const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

function normalizeWindow(w) {
  if (!w || typeof w.utilization !== 'number') return null;
  const out = {
    percent: Math.max(0, Math.min(100, w.utilization)),
    resetsAt: w.resets_at || null,
  };
  // Sommige limieten (zoals het cloudtegoed) zijn een bedrag in dollars.
  if (num(w.limit_dollars) != null) {
    out.limitDollars = num(w.limit_dollars);
    out.usedDollars = num(w.used_dollars);
    out.remainingDollars = num(w.remaining_dollars);
  }
  return out;
}

// Aparte weeklimieten per model, bijvoorbeeld Fable. Sinds 2026 staan ze in de lijst "limits":
//   { kind: 'weekly_scoped', percent: 69, resets_at: '…', scope: { model: { display_name: 'Fable' } }, … }
// (niet gedocumenteerd; meerdere andere widgets lezen het zo). Velden als `is_active` zeggen niet of de
// limiet geldt, dus daar niet op filteren. De oude velden voor Opus en Sonnet zijn meestal leeg.
function normalizeModels(data) {
  const models = new Map();
  const add = (name, percent, resetsAt) => {
    const key = name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    if (!models.has(key)) models.set(key, { key, name, percent: Math.max(0, Math.min(100, percent)), resetsAt: resetsAt || null });
  };
  for (const l of Array.isArray(data.limits) ? data.limits : []) {
    const name = l && l.kind === 'weekly_scoped' && l.scope && l.scope.model && l.scope.model.display_name;
    if (typeof name === 'string' && name && num(l.percent) != null) add(name, l.percent, l.resets_at);
  }
  for (const [name, w] of [['Opus', data.seven_day_opus], ['Sonnet', data.seven_day_sonnet]]) {
    if (w && num(w.utilization) != null) add(name, w.utilization, w.resets_at);
  }
  return [...models.values()];
}

const KNOWN = new Set(['five_hour', 'seven_day', 'seven_day_opus', 'seven_day_sonnet', 'extra_usage']);

// Velden die in oktober 2026 in het antwoord zaten (de meeste leeg). Wordt een ander veld gevuld,
// dan is er iets nieuws, bijvoorbeeld een gratis limiet-reset; dat melden we in de widget.
const SEEN_KEYS = new Set([
  'five_hour', 'seven_day', 'seven_day_oauth_apps', 'seven_day_opus', 'seven_day_sonnet', 'seven_day_cowork',
  'seven_day_omelette', 'tangelo', 'iguana_necktie', 'omelette_promotional', 'nimbus_quill', 'cinder_cove',
  'copper_kite', 'brass_thimble', 'harbor_lantern', 'wattle_ember', 'amber_ladder', 'granite_teacup',
  'amber_cistern', 'amber_cistern_offer', 'juniper_tide', 'cedar_ember', 'starry_waterfall', 'amber_gauge',
  'pace', 'extra_usage', 'limits', 'spend', 'member_dashboard_available', 'seven_day_breakdown',
  'weekly_scoped_shares',
]);
// Velden die we zelf verwerken of bewust overslaan: geen melding "iets nieuws" als ze gevuld worden.
// `weekly_scoped_shares`: welk deel van je weeklimiet je aan één model kunt besteden (bijv. Fable 50%).
const QUIET_KEYS = new Set([...KNOWN, 'iguana_necktie', 'limits', 'spend', 'seven_day_breakdown', 'member_dashboard_available', 'weekly_scoped_shares']);

// Interne codenamen die Anthropic gebruikt, met wat ze betekenen. "iguana_necktie" komt overeen met
// het cloudsessietegoed op claude.ai (zelfde percentage, resets_at = vervaldatum van het tegoed).
const LABELS = {
  iguana_necktie: { label: 'Cloudsessietegoed', expires: true },
  seven_day_cowork: { label: 'Week · Cowork' },
  seven_day_oauth_apps: { label: 'Week · Apps' },
};

// "seven_day_oauth_apps" -> "Seven day oauth apps"
const labelFor = (key) =>
  (LABELS[key] && LABELS[key].label) || key.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());

// Verdeling van het weekverbruik over producten (Claude Code, Chats, Cowork, ...).
function normalizeProducts(b) {
  if (!b || !Array.isArray(b.rows)) return null;
  const rows = b.rows
    .filter((r) => r && typeof r.percent === 'number')
    .map((r) => ({ key: r.key, name: PRODUCT_NAMES[r.key] || r.display_name || r.key, percent: r.percent }));
  return rows.length ? { since: b.window_started_at || null, rows } : null;
}

const PRODUCT_NAMES = { claude_code: 'Claude Code', chat: 'Chats', cowork: 'Cowork', other: 'Overig' };

// Gevulde velden die we niet kennen of die tot nu toe leeg waren.
function newFields(data) {
  return Object.entries(data)
    .filter(([key, v]) => v != null && v !== false && !QUIET_KEYS.has(key) && !(typeof v === 'object' && typeof v.utilization === 'number'))
    .map(([key]) => ({ key, isNew: !SEEN_KEYS.has(key) }));
}

// Zet het API-antwoord om naar een vaste vorm voor de interface.
// Onbekende limieten (nieuwe velden van Anthropic) worden ook getoond, onder hun eigen naam.
function normalize(data, subscriptionType) {
  const extra = data.extra_usage;
  const other = Object.entries(data)
    .filter(([key, w]) => !KNOWN.has(key) && w && typeof w === 'object' && typeof w.utilization === 'number')
    .map(([key, w]) => ({ key, label: labelFor(key), expires: !!(LABELS[key] && LABELS[key].expires), ...normalizeWindow(w) }));
  return {
    fiveHour: normalizeWindow(data.five_hour),
    sevenDay: normalizeWindow(data.seven_day),
    models: normalizeModels(data),
    extra:
      extra && extra.is_enabled && typeof extra.utilization === 'number'
        ? { percent: Math.max(0, Math.min(100, extra.utilization)) }
        : null,
    other,
    products: normalizeProducts(data.seven_day_breakdown),
    newFields: newFields(data),
    plan: subscriptionType,
    fetchedAt: new Date().toISOString(),
  };
}

function requestUsage(creds, fetchImpl) {
  return Promise.resolve()
    .then(() =>
      fetchImpl(USAGE_URL, {
        headers: {
          Authorization: `Bearer ${creds.accessToken}`,
          'anthropic-beta': 'oauth-2025-04-20',
          'Content-Type': 'application/json',
          'User-Agent': 'claude-usage-widget/1.0',
        },
        signal: AbortSignal.timeout(15000),
      })
    )
    .catch(() => {
      throw new UsageError('network', 'Geen verbinding met Anthropic.');
    });
}

// Hoe lang Anthropic vraagt te wachten (retry-after: seconden of een datum), in ms.
function retryAfterMs(res) {
  const v = res.headers && typeof res.headers.get === 'function' ? res.headers.get('retry-after') : null;
  if (!v) return 0;
  const ms = /^\d+$/.test(v.trim()) ? Number(v) * 1000 : Date.parse(v) - Date.now();
  return Number.isFinite(ms) ? Math.max(0, ms) : 0;
}

async function fetchUsage({ fetchImpl = fetch, log = noLog } = {}) {
  await flushUnsaved(log);
  let creds = await readCredentials({ useMemo: true });
  if (creds.expiresAt && !stillValid(creds)) {
    creds = await refreshTokens(creds, fetchImpl, log);
  }
  let res = await requestUsage(creds, fetchImpl);
  if (res.status === 401 && (creds.source === 'file' || creds.source === 'keychain')) {
    // Token ingetrokken voor de verlooptijd: één keer vernieuwen en opnieuw proberen.
    creds = await refreshTokens(creds, fetchImpl, log);
    res = await requestUsage(creds, fetchImpl);
  }
  if (res.status === 401) {
    keychainMemo = null;
    throw new UsageError('login-needed', `Token geweigerd (401). ${LOGIN_HINT}`);
  }
  if (res.status === 403) {
    throw new UsageError(
      'forbidden',
      'Geen toegang tot gebruiksgegevens (403). Log in Claude Code opnieuw in met /login via je Claude-abonnement (niet met een API-sleutel of setup-token).'
    );
  }
  if (res.status === 429) {
    throw Object.assign(new UsageError('rate-limited', 'Te veel verzoeken; even wachten.'), { retryAfterMs: retryAfterMs(res) });
  }
  if (!res.ok) {
    throw new UsageError('http', `Onverwacht antwoord van de server (${res.status}).`);
  }
  let data;
  try {
    data = await res.json();
  } catch {
    throw new UsageError('http', 'Onleesbaar antwoord van de server.');
  }
  return { ...normalize(data, creds.subscriptionType), raw: data };
}

// Alleen voor de tests: geheugen leegmaken tussen twee gevallen, wachttijd korter maken.
const testing = {
  reset({ keychainTimeout = 45 * 1000 } = {}) {
    keychainMemo = null;
    unsaved = null;
    keychainTimeoutMs = keychainTimeout;
  },
};

module.exports = { fetchUsage, normalize, parseCredentials, testing, UsageError, USAGE_URL, TOKEN_URLS, CLIENT_ID };
