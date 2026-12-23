# Claude Meter — werkafspraken

Zwevende Electron-widget (Windows en macOS) die de Claude-limieten van de gebruiker toont.
Gebruiker: apotheker, werkt vooral in de Claude desktop-app (Cowork en chats), af en toe in de browser.
Alles wat de gebruiker ziet is Nederlands; code-identifiers Engels; commentaar Nederlands.

## Hoe het werkt

- `lib/usage.js` haalt `api.anthropic.com/api/oauth/usage` op met het OAuth-token van Claude Code
  (Windows/Linux: `~/.claude/.credentials.json`, macOS: sleutelhanger "Claude Code-credentials").
  Verlopen token wordt zelf vernieuwd en teruggeschreven (bestand of sleutelhanger via `security -i`).
  Vlak voor vernieuwen opnieuw lezen: Claude Code kan net zelf ververst hebben.
  Sleutelhanger: elke `security`-aanroep heeft een tijdslimiet (45 s; zonder limiet bleef een
  onbeantwoorde vraag van macOS eeuwig hangen en bevroor de widget). Een geldig token wordt
  onthouden (`keychainMemo`), dus niet elke meting lezen. Lukt terugschrijven niet, dan blijven de
  nieuwe tokens in het geheugen (`unsaved`; het oude refresh-token is dan al ongeldig) en worden ze
  bij de volgende meting alsnog weggeschreven, tenzij er intussen een ander token staat (opnieuw
  ingelogd). Lezen geweigerd of geen antwoord: code `keychain`, eigen melding, geen inlogverzoek.
- `lib/projects.js` leest lokale sessielogboeken (Claude Code `~/.claude/projects`, Cowork
  `local-agent-mode-sessions`) en telt per map, gewogen met `lib/pricing.js` (API-prijzen per model).
  Elk antwoord (message.id + requestId) telt één keer over alle bestanden heen: een vertakte sessie
  (`/branch`) kopieert het gesprek naar een nieuw logboek.
- `lib/pricing.js`: één regel per modelversie, nooit op voorvoegsel (Opus 5.6 viel zo stil onder de prijs
  van Opus 5). Onbekende versie: prijs van de nieuwste uit de familie; onbekende familie: $0. Beide
  meldt het tabblad Mappen (`priceNote`). Ook: Haiku 5.5 boven 100.000 prompttokens, snelle modus
  (`usage.speed`), zoeken op het web.
- `lib/safefile.js`: `widget.json` en het opschonen van `limietverloop.jsonl` via een tijdelijk bestand
  plus hernoemen. Instellingen onleesbaar: standaard gebruiken, loggen, en `hookOffered` aan laten.
- Opbouw: `main.js` start de app en knoopt de onderdelen aan elkaar. Alles met Electron staat in `main/`:
  `context` (instellingen, laatste stand, bestanden, foutenlogboek), `window`, `move` (slepen), `tray`,
  `notify`, `measure` (ophalen en verwerken), `update`, `claude` (Claude-app, hook, inloggen), `settings`,
  `export`, `ipc`. Ze verwijzen maar één kant op (context ← window ← tray/measure ← settings ← ipc); wat
  terug moet, geeft `main.js` mee (`setHooks`, `registerMove`, `createTray`). Rekenwerk zonder Electron
  staat in `lib/` en is getest: `geometry` (maten, vastklikken, hoek slepen), `settings` (laden, bewaren,
  regels per instelling), `demo`, `format` (teksten, resttijd, weektempo; ook als `<script>` in de
  renderer, dan `window.Format`). Nieuw bestand buiten de bestaande mappen: ook in `package.json` →
  `build.files`, anders start de geïnstalleerde app niet (`test/package.test.js` controleert dat).
- Hoofdproces: venster (pil ↔ paneel), systeemvak/menubalk, sneltoets Ctrl/⌘+Alt+U, thema, polling
  (zichtbaar elke 3 min, verborgen elke 5 min als meldingen aan staan; 10 min na een 429, langer als
  `retry-after` dat vraagt, hooguit een uur; de pauze geldt ook voor zelf klikken, tonen en ontwaken). De regels
  voor wanneer er opgehaald wordt staan in `lib/refresher.js` (`createRefresher`, getest met een
  nepklok in `test/refresher.test.js`); `main/measure.js` geeft alleen ophalen, verwerken en zichtbaarheid
  mee. Nooit twee verzoeken tegelijk, anders vernieuwen ze allebei het token; één meting duurt
  hooguit 3 min (`withTimeLimit`), zodat er nooit een meting blijft hangen. Na een tijdelijke fout
  (netwerk, sleutelhanger, inloggen, time-out) na 1 min opnieuw. Logica liever in `lib/` (te testen)
  dan in `main/` (Electron, alleen de rooktest). `powerMonitor` `resume`/`unlock-screen`:
  na 8 s verversen en `invalidate()`. App Nap (macOS remt timers van een verborgen app): niet
  uitzetten, want `powerSaveBlocker` houdt ook de slaapstand tegen (batterij); `LSAppNapIsDisabled`
  staat niet in Apple's documentatie. In plaats daarvan `refreshIfStale` (ouder dan 2 min, niet
  tijdens 429-pauze) bij `menu-will-show` van het systeemvakmenu, `mouse-enter` (Mac) /
  `mouse-move` (Windows) op het icoon. Het systeemvakmenu wordt niet vervangen terwijl het open
  staat (`trayMenuOpen`/`trayMenuDirty`); de menubalktekst wel. Renderer tekent verborgen niet
  elke 15 s (`document.hidden`). Verborgen wordt ook
  opgehaald als de stand in systeemvak/menubalk aan staat. Startvlaggen:
  `--launch` (hook: los starten), `--remove-hook` (Windows-verwijderprogramma, `build/installer.nsh`),
  `--demo`. macOS stuurt bij opnieuw aanklikken `activate` in plaats van `second-instance`.
  Formaat: `config.pillScale` (0,7–2), `config.panelScale` (0,8–1,6) en `config.panelHeight`
  (CSS-px, standaard 560), toegepast met `webContents.setZoomFactor`; venster = CSS-maat (pil 216x64,
  paneel 340 × panelHeight) × schaal. Het paneel groeit nooit vanzelf mee met de inhoud (de
  gebruiker wil dat niet): `.panel-body` scrolt. Hoeken slepen via IPC `resize-start/move/end`
  (cursor uit `screen`, tegenoverliggende hoek blijft vast, niet voorbij de schermrand); pil
  schaalt in verhouding, bij het paneel volgt de hoek de muis (breedte → schaal, hoogte → panelHeight).
  `config.idleFade` (off/light/strong): de pil vervaagt zonder muis erop; alleen CSS
  (`body[data-fade]`, `--fade`), main stuurt `fade` naar de renderer.
- `renderer/`: interface, gewone scripts na elkaar (volgorde in `index.html`; ze delen hun namen, dus een
  naam op het hoogste niveau mag maar één keer voorkomen): `common` (hulpjes, laatste stand), `limits` (ook
  de pil), `projects`, `tips`, `charts` + `trend`, `settings`, `panel` (tabbladen, in-/uitklappen, slepen),
  `app` (knoppen, thema, start; als laatste). Tabbladen Limieten, Verloop (SVG-grafieken, zonder bibliotheek), Mappen
  (alleen als er 30 dagen lokale data is), Tips. Grafiekkleuren: `--s1`..`--s4` + `--s-other`,
  gevalideerd palet (dataviz-skill), aparte stappen voor licht en donker.
- Inloggen: bij een inlogfout (`expired`, `login-needed`, `forbidden`, `no-credentials`) toont het
  paneel een knop *Inloggen*. Het script staat in `lib/login.js` (getest): `inloggen.command` (Mac,
  `main/claude.js` opent het met `open -a Terminal`) of `inloggen.cmd` (Windows, CRLF, alleen ASCII,
  `shell.openPath`) in userData, met `claude auth login --claudeai`; daarna na 30 s opnieuw ophalen
  (`refresher.refreshIn`).
- `lib/errorlog.js`: foutenlogboek `foutenlogboek.txt` in userData (leesbare tekst, hooguit 400
  regels, uitleg met `#` bovenaan). `scrub` poetst tokens weg (`sk-ant-…`, `Bearer …`, reeksen van
  40+ tekens zonder `/`). `createFailureTracker`: alleen de eerste fout, een andere fout, elk uur
  "nog steeds" en "hersteld". `fetchUsage({ log })` meldt tokengebeurtenissen (vernieuwd, niet op
  te slaan, alsnog opgeslagen, geweigerd). Het hoofdproces logt ook start, slaapstand/ontwaken, de knop
  Inloggen, `uncaughtException`/`unhandledRejection` en een vastgelopen of gecrasht venster
  (`render-process-gone`: opnieuw laden, hooguit 3 keer per 10 min, `createReloadLimiter`). Openen: knop `#pill-log`
  op de pil (zichtbaar bij aanwijzen; bij een fout altijd, rood: vervangt het oude
  waarschuwingslampje; links van de greep `.rz-ne`, niet laten overlappen), contextmenu,
  systeemvakmenu, instellingen. Nooit in de demo.
- `lib/history.js`: het usage-endpoint geeft alleen de huidige stand; de widget slaat zelf metingen
  op (`limietverloop.jsonl` in userData: tijd, 5 uur, week, aandelen per product) voor de grafieken,
  het verbruik per product en de patronen. Geschiedenis begint dus pas bij installatie. Sinds december
  2026 ook de resettijden (`fr`, `wr`) en de weeklimieten per model (`m`, bijv. `{ fable: 42 }`), nog niet in de grafieken.
  `productUsage`: percentages en aandelen zijn afgerond en schommelen dus; alleen tellen wat boven de
  hoogste stand van die week uitkomt (elke stijging optellen gaf tot 40% te veel). Een nieuwe week
  herkennen aan `wr`, bij oude regels aan een daling.
- `lib/alerts.js`: regels voor meldingen (pure functie, getest); `main/notify.js` toont ze en onthoudt wat
  al gemeld is (`config.notified`, sleutel `soort@ms`). Van de drempels 80/90 alleen de hoogste.
  Soort `model`: zelfde drempels voor de aparte weeklimieten per model (`usage.models`, bijv. Fable), plus
  "gereset" vanaf 80% (niet samen met de gewone weekreset). Let op: `resets_at` van de API verschuift
  per meting een fractie (microseconden, steeds opnieuw berekend); vergelijk resettijden daarom
  nooit als tekst maar met een marge (5 uur: 1 uur, week: 1 dag). Verborgen wordt elke 5 min
  opgehaald als meldingen aan staan.
- Verbergen/tonen: klik op het systeemvakicoon toont altijd (geen wissel); `showWidget` zet het
  venster terug op een zichtbaar scherm, opnieuw bovenop (`moveTop`) en stuurt `shown` (even helder).
  De eerste keer verbergen met × geeft één melding hoe je hem terughaalt (`config.hideHintShown`).
- Toetsenbord: de pil is `role="button"` (Enter/spatie opent, Esc klapt in; de focus gaat mee, `renderer/panel.js`),
  een map in Mappen is een echte knop (`.proj-top`). `showWidget({ focus: true })` alleen als de gebruiker de
  widget zelf met een icoon opent (bureaublad, *Apps*, systeemvak op Windows); bij de sneltoets, een melding of de
  Claude Code-hook (`startedByClaude`) niet, want dan is hij in een ander programma aan het typen.
- `lib/updates.js`: Windows via electron-updater. Mac via `lib/macupdate.js` (Squirrel.Mac kan
  niet zonder echte ondertekening): dmg uit de release downloaden, sha512 uit `latest-mac.yml`
  controleren, met `hdiutil`/`ditto` uitpakken en versie nakijken (`defaults read`); na klikken
  wisselt een los shellscript de app om (oude terug bij een fout) en start hem met `open`. Kan de
  app zichzelf niet vervangen (niet schrijfbaar, AppTranslocation), dan downloadpagina.
  Alleen bij opstarten (na 15 s) en via *Controleren* in de instellingen; geen periodieke controle.
  "Je hebt de nieuwste versie" alleen na een geslaagde controle (`describeUpdate`, `checkState`).
- `lib/tips.js`: inhoud van het tabblad Tips (pure functie, getest; ook als `<script>` in de renderer,
  dan `window.Tips`). Per tip: wat, waarom, stappen (tekst, `prompt` of `cmd` met kopieerknop),
  effect 1–3 met uitleg. Knopnamen en commando's komen uit Anthropic's Help Center en Claude
  Code-documentatie (`SOURCES`, stand oktober 2026); controleer ze als Anthropic de app aanpast.
  Effecten zijn schattingen (API-prijzen, eigen logboeken), nooit verzonnen percentages.
- Volledig scherm: `config.hideInFullscreen`. Windows: `lib/fullscreen.js` (PowerShell-lusje met
  `SHQueryUserNotificationState`, status 2/3/4; niet 7, want dat is elke Store-app zoals Claude;
  stopt als de app-PID weg is; stopt PowerShell zelf, dan 3 keer per 10 min opnieuw starten en anders
  de widget terugzetten). macOS: `setVisibleOnAllWorkspaces(..., { visibleOnFullScreen })`.
  Alleen terugzetten wat we zelf verborgen (`hiddenForFullscreen`).
- `lib/trayicon.js`: stand buiten de widget (`config.trayStatus`: both/fiveHour/sevenDay/off).
  macOS: `tray.setTitle` in de menubalk; Windows/Linux: ringicoon als PNG (eigen encoder, geen
  pakketten) op 16–32 px. Staat het aan, dan wordt ook verborgen elke 5 min opgehaald.
- Instellingen: `SETTERS` in `main/settings.js` + scherm `data-view="settings"` in de renderer; het
  systeemvakmenu biedt dezelfde opties. Sneltoets: `config.shortcut` (Electron-accelerator of
  `'none'`), opnemen in de renderer, omzetten in `lib/shortcut.js`. Stille uren: `config.quietHours`
  (`lib/alerts.js` `inQuietHours`); tijdens stille uren wordt niets als gemeld onthouden.
- `lib/report.js`: export van de laatste 4 weken; CSV met `;` en decimale komma (Nederlandse Excel),
  PDF via een verborgen venster en `printToPDF`. Weken lopen van reset tot reset: `buildWeeks` splitst de
  resetdag op dat tijdstip en krijgt de lokale tijdlijn per uur (niet per dag).
- `scripts/hook.js` (SessionStart-hook), `scripts/shortcut.js` (bureaubladiconen .lnk / .app).

## Wat we hebben ontdekt (oktober 2026)

- Het usage-endpoint is ongedocumenteerd. Velden met codenamen; de meeste zijn `null`.
  `iguana_necktie` = cloudsessietegoed (met `limit_dollars`, `remaining_dollars`, `resets_at` = vervaldatum).
  `seven_day_breakdown.rows` = verdeling per product (claude_code, chat, cowork, other).
  `limits` = lijst met alle limieten; `kind: 'weekly_scoped'` met `scope.model.display_name` is een aparte
  weeklimiet voor één model (`normalizeModels`). `seven_day_opus`/`seven_day_sonnet` zijn volgens andere widgets
  sinds 2026 leeg; niet op `is_active` filteren. Formaat uit openbare meldingen van andere projecten
  (december 2026), nog niet op het account van de gebruiker bevestigd.
  `SEEN_KEYS` in `lib/usage.js` is de lijst van bekende velden; wordt een ander veld gevuld, dan meldt
  de widget dat (bedoeld om gratis "limit resets" te herkennen — formaat daarvan nog onbekend).
- Cowork van de gebruiker draait in de cloud: daar staan geen logboeken van op de computer.
  Chats (ook claude.ai-projecten) staan alleen bij Anthropic. Per-project-verbruik daarvan is niet
  beschikbaar; het tabblad Mappen meldt welk deel van het weekverbruik niet lokaal staat.
- Claude Code-logboeken bevatten per antwoord `effort`/`perTurnEffort` en
  `usage.output_tokens_details.thinking_tokens`. Cowork schrijft elk gesprek dubbel (transcript +
  `audit.jsonl`); audit wordt overgeslagen. Cowork-sessiemetadata staat in `local_<id>.json`
  (o.a. `title`, `userSelectedFolders`).
- Geen achtergrondproces of autostart met het besturingssysteem: de gebruiker wil dat niet.
  Starten gaat via het bureaubladicoon, "Claude + Meter" (opent ook de app) of de Claude Code-hook.

## Afspraken met de gebruiker

- Geef stappen voor **Windows en Mac altijd apart** (PowerShell vs. Terminal, eigen paden:
  Windows `C:\Users\Dopex\claude-interactive-viewer`, Mac `~/claude-interactive-viewer`).
- Alles op `main` zetten via een PR (de gebruiker heeft daar toestemming voor gegeven).

## Uitbrengen

`package.json` → `version` verhogen, op `main` zetten, dan workflow *Release* (handmatig of tag `v*`).
Volgorde: concept aanmaken → Windows en Mac bouwen en uploaden → `scripts/check-release.js` (alle
bestanden, versie, sha512) → openbaar maken. Mislukt een bouw, dan blijft het een concept: *Re-run failed
jobs*. Een al openbare versie wordt geweigerd. Invoer `proef` (proefrun): alles behalve openbaar maken,
vanaf elke branch; echt uitbrengen alleen vanaf `main` of met een tag die bij de versie hoort.
electron-builder bouwt NSIS (Windows, werkt zichzelf bij via electron-updater) en een universele
dmg (Mac, ad-hoc ondertekend; werkt zichzelf bij via `lib/macupdate.js`, dus de dmg-naam en
`latest-mac.yml` moeten in elke release zitten). Eerste start van de geïnstalleerde app zet de Claude Code-hook aan
(`<exe> --launch --claude-usage-widget`); `--launch` start de app los en stopt meteen.

Mac-ondertekening: `electron-builder.config.js` (altijd met `--config`, ook `npm run dist`) neemt
`package.json` → `build` over. Zonder `CSC_LINK`: ongewijzigd (ad-hoc, `identity: "-"`). Met
`CSC_LINK`: `identity` weg, `hardenedRuntime`, `build/entitlements.mac.plist` (= standaard van
electron-builder 26), `notarize: true`; vereist ook `CSC_KEY_PASSWORD` en `APPLE_API_KEY` (pad naar
.p8), `APPLE_API_KEY_ID`, `APPLE_API_ISSUER`, anders een fout (nooit stil een niet-genotariseerde
app). Workflow: GitHub-geheimen `MAC_CERTIFICATE` (base64 .p12), `MAC_CERTIFICATE_PASSWORD`,
`APPLE_API_KEY_P8`, `APPLE_API_KEY_ID`, `APPLE_API_ISSUER`; stap *Ondertekening controleren*
(`codesign --verify`, bij echte ondertekening ook `spctl` en `stapler validate`). Let op:
electron-builder gebruikt `build/entitlements.mac.plist` ook bij ad-hoc als het bestand bestaat
(geen effect zonder hardened runtime). Bijwerken blijft via `lib/macupdate.js`.

## Testen

`npm test` (node:test, geen extra pakketten). `npm run demo` toont de widget met nepgegevens.
`npm run test:app` (`test/app/smoke.js`): rooktest met de echte app in demomodus en een tijdelijke
map: pil, alle tabbladen, instelling bewaren, klembord, export, verbergen/tonen, en geen enkele fout of
waarschuwing. Resultaat en schermafbeeldingen in `dist-smoke/`. `test.yml` draait hem op Windows en Mac
(schermafbeeldingen bij *Artifacts*). Altijd draaien na een Electron-update: bij 45 vond hij een
`webContents`-aanroep vlak vóór `loadFile` die voortaan mislukt. `setSpellCheckerLanguages([])` bij het
starten, anders haalt Electron een woordenboek op bij Google; `spellcheck: false` op een venster of
`setSpellCheckerEnabled(false)` houdt dat niet tegen (gemeten met een eigen proxy).
Prijzen in `lib/pricing.js` bijwerken als Anthropic nieuwe modellen of prijzen uitbrengt.
