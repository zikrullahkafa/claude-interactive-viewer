# Claude Meter

Een kleine zwevende widget die altijd bovenop staat en laat zien hoeveel van je Claude-limieten je
hebt gebruikt. Hij start automatisch mee als je Claude Code opent.

- **Ingeklapt:** een pil met twee ringen (5 uur en week), de percentages en hoe lang het nog duurt
  tot elke reset. Na verplaatsen klikt hij vast aan de schermrand.
- **Klik erop:** een paneel met de **5-uurslimiet** en de **weeklimiet** in procenten, met balk,
  kleur (groen < 50%, oranje < 80%, rood daarboven) en wanneer elke limiet reset. Als je abonnement
  een aparte weeklimiet voor een model (zoals Fable) heeft, of extra gebruik aan heeft staan, staan die eronder.
- **Tabblad Mappen** (alleen zichtbaar als er de afgelopen 30 dagen lokale sessies waren): hoeveel elke map op je computer heeft gebruikt in Claude Code en Cowork (deze week vanaf je
  weekreset, vandaag of 30 dagen),
  gewogen naar geschatte API-waarde (Anthropic-prijzen per model, `lib/pricing.js`), met aandeel,
  sessies, modellen en (na klikken) invoer, uitvoer, cache, denktokens en effort-level. Dit komt uit de sessielogboeken van Claude Code (`~/.claude/projects`) en van Cowork
  (`local-agent-mode-sessions` van de desktop-app, ook de Windows Store-locatie onder `Packages`), per map die je in Cowork koos. Gewone chats en cloudsessies staan niet op je
  computer en worden daarom niet per project getoond (ze tellen wel mee in de limieten).
- **Tabblad Verloop:** grafieken over 24 uur, 7, 14 of 30 dagen. Bovenaan je weeklimiet door de
  tijd (bij 24 uur ook de 5-uurslimiet), uit metingen die de widget zelf opslaat zolang hij openstaat
  (`limietverloop.jsonl`, maximaal 62 dagen). Daaronder het verbruik per dag of per uur, gestapeld
  per map (in dollars API-waarde of in tokens), met een legenda met totalen. Daartussen het verbruik per
  product (Chats, Cowork, Claude Code) in procent van je weeklimiet, ook uit de eigen metingen,
  en **Patronen**: deze week tegenover vorige week en een heatmap van de dagen en tijden waarop je het
  meest verbruikt (laatste 4 weken). Elke staafgrafiek kan ook als tabel.
- **Instellingen** (tandwiel): thema, pilgrootte, doorzichtig in rust, menubalk/systeemvak,
  standaardgrootte, altijd bovenop, eigen sneltoets (klik en druk de
  combinatie), meestarten met Claude Code, Claude-app meeopenen, meldingen per soort, stille uren,
  een testmelding, exporteren en zoeken naar updates.
- **Exporteren:** een overzicht van de laatste 4 weken als PDF (per week, per dag en per map) of de
  cijfers per dag als CSV voor Excel (puntkomma's en decimale komma's, zoals Nederlandse Excel verwacht).
- **Meldingen** (Windows/Mac): één keer per limietvenster bij 80% en één keer bij 90% van je 5-uurs- of weeklimiet
  (is de eerste meting al boven 90%, dan alleen die van 90%). Heeft je account een aparte weeklimiet
  voor één model, zoals Fable, dan krijg je daar dezelfde meldingen voor. Verder een melding als je week te snel
  opraakt, na een reset, bij iets nieuws in je account (zoals een gratis reset) en als je cloudtegoed
  bijna verloopt. Per soort aan of uit in de instellingen. Verborgen kijkt de widget elke
  5 minuten (anders elke 3).
- **Per product:** hoe je weekverbruik verdeeld is over Claude Code, Chats en Cowork, en je
  cloudsessietegoed in dollars met vervaldatum.
- **Menubalk en systeemvak:** op de Mac staan je percentages naast het icoon in de menubalk
  (bijv. `5u 77% · wk 61%`); op Windows wordt het systeemvakicoon een ring die meekleurt
  (groen, oranje, rood), met de exacte cijfers als je erop wijst. Kies in de instellingen *Beide*,
  *5 uur*, *Week* of *Uit*. Zo zie je je limiet ook als de widget verborgen is; hij blijft dan
  elke 5 minuten bijwerken. Een Mac remt de timers van een verborgen app af (App Nap), waardoor
  de cijfers soms even achterlopen; daarom ververst de widget ook zodra je kijkt: als je het
  menu opent, met de muis op het icoon gaat of de widget toont (hooguit eens per 2 minuten).
  App Nap helemaal uitzetten doet hij bewust niet: dat kan alleen door ook de slaapstand van je
  Mac tegen te houden, en dat kost batterij. Windows 11 verstopt nieuwe icoontjes achter het pijltje `^` in de
  taakbalk: sleep het icoon naar de taakbalk, of zet het aan bij *Instellingen* → *Persoonlijke
  instellingen* → *Taakbalk* → *Andere systeemvakpictogrammen*.
- **Thema:** standaard donker; wisselen met de maan/zon-knop, of kies *Systeem* in de instellingen
  om Windows/macOS te volgen.
- **Tempo:** bovenaan staat of je in dit tempo de weekreset haalt, zoals op claude.ai.
- **Tabblad Tips:** per tip kort wat het is en waarom het helpt, dan stap voor stap hoe (welk
  scherm, welke knop, welk commando of welke prompt, met een kopieerknop) en hoeveel effect het
  heeft. Op volgorde van wat bij jou het meest oplevert: naar je verdeling over Chats, Cowork en
  Claude Code van deze week, en voor Claude Code naar je eigen sessies (modelkeuze, effort,
  denkwerk, lengte van de context). Met links naar de bronnen bij Anthropic.
- **Slepen** om hem te verplaatsen; de plek wordt onthouden.
- **Volledig scherm:** draait er een game, presentatie of video op volledig scherm, dan gaat de
  widget vanzelf weg en komt hij daarna terug. Op Windows kijkt daarvoor, zolang Claude Meter open
  is, een klein PowerShell-lusje elke 2 seconden mee (het stopt met de app); op de Mac doet de widget
  gewoon niet mee op schermen met een app op volledig scherm. Uit te zetten in de instellingen.
- **Doorzichtig in rust:** staat je muis even niet op de pil, dan vervaagt hij (*Iets* of *Veel*);
  wijs hem aan en hij is meteen weer helder. Het paneel vervaagt nooit. Uitzetten in de instellingen.
- **Groter of kleiner:** sleep aan een hoek van de pil of het paneel; de hoek tegenover de hoek
  waaraan je sleept, blijft staan. De pil schaalt in verhouding mee (70–200%). Bij het paneel volgt
  de hoek je muis: de breedte bepaalt hoe groot alles is (80–160%), de hoogte hoeveel je ziet.
  Het paneel houdt die maat op elk tabblad; langere inhoud (Verloop, Instellingen) scrolt, de
  bovenbalk en tabbladen blijven staan. Pil en paneel onthouden elk hun eigen grootte. Terug naar
  normaal: instellingen → *Standaardgrootte*; voor de pil kan ook Klein/Normaal/Groot.

## Installeren

Download de nieuwste versie bij
[Releases](https://github.com/zikrullahkafa/claude-interactive-viewer/releases/latest).
Je moet in Claude Code ingelogd zijn met je Claude-abonnement (één keer per computer: `claude` in
een terminal en inloggen).

### Windows

1. Download `Claude-Meter-Setup-<versie>.exe` en open het.
2. Windows SmartScreen kan waarschuwen omdat de app niet betaald ondertekend is: klik op
   *Meer informatie* → *Toch uitvoeren*.
3. De app installeert zich, zet *Claude Meter* op je bureaublad en in het startmenu, en start.

Bij het opstarten kijkt de app of er een nieuwe versie is en downloadt die zelf; bovenin het paneel
verschijnt dan *klik om te herstarten en bij te werken*. Tussendoor zoeken kan via het tandwiel →
*Controleren*.

### Mac

1. Download `Claude-Meter-<versie>.dmg`, open het en sleep *Claude Meter* naar *Apps*.
2. Open de app. Is de release nog niet echt ondertekend (zie *Apple-ondertekening instellen*
   hieronder), dan meldt macOS dat het de ontwikkelaar niet kan controleren: kies *Gereed*, ga naar
   *Systeeminstellingen* → *Privacy en beveiliging* en klik onderaan op *Open toch*. Een echt
   ondertekende en door Apple genotariseerde versie opent zonder die waarschuwing.
3. Kies bij de vraag om de sleutelhanger-item “Claude Code-credentials” te gebruiken *Altijd toestaan*.

De widget leest de sleutelhanger alleen als het nodig is (bij de start en als het token bijna
verloopt), niet bij elke meting. Reageert de sleutelhanger niet of weigert hij, dan blijft de
widget werken met wat hij al weet en probeert hij het een minuut later opnieuw; hij loopt daar niet
meer op vast.

Ook de Mac-app werkt zichzelf bij (vanaf versie 1.6.0): vindt hij bij het opstarten (of via
tandwiel → *Controleren*) een nieuwe versie, dan downloadt hij die en verschijnt bovenin het paneel
*klik om te herstarten en bij te werken*. De app vervangt dan zichzelf in *Apps* en start opnieuw.
Kan dat niet (bijvoorbeeld als de app niet in *Apps* staat), dan staat er *klik om te downloaden*
en installeer je de nieuwe `.dmg` zelf. Vraagt macOS na een update opnieuw of de app de
sleutelhanger mag gebruiken: kies *Altijd toestaan*.

### Na installeren

Open de instellingen met het tandwiel rechtsboven in het paneel:

- **Meestarten met Claude Code**: de widget verschijnt als je `claude` start (staat na installatie aan).
- **Claude-app meeopenen**: als je Claude Meter opent, gaat de Claude desktop-app ook open.

### Verwijderen

- **Windows:** *Instellingen* → *Apps* → *Claude Meter* → *Verwijderen*. De koppeling met Claude Code
  wordt daarbij ook weggehaald.
- **Mac:** zet eerst in de instellingen *Meestarten met Claude Code* uit, sluit de app
  (rechtsklik → *Afsluiten*) en sleep *Claude Meter* uit *Apps* naar de prullenbak.

Je metingen en instellingen blijven bewaard in `%APPDATA%\claude-usage-widget` (Windows) of
`~/Library/Application Support/claude-usage-widget` (Mac); verwijder die map als je alles kwijt wilt.

### Vanaf de broncode (voor ontwikkelen)

```bash
git clone https://github.com/zikrullahkafa/claude-interactive-viewer.git
cd claude-interactive-viewer
npm install
npm start            # of: npm run setup voor hook + bureaubladiconen van de ontwikkelversie
```

Een nieuwe release maken: verhoog `version` in `package.json`, zet het op `main` en start op GitHub
*Actions* → *Release* → *Run workflow* (of push een tag `v<versie>`). De workflow maakt eerst een
concept dat alleen jij ziet, bouwt de Windows- en Mac-versie en controleert of alles erin staat. Pas
dan wordt de release openbaar en zien de geïnstalleerde apps hem.

- **Mislukt er een bouw?** Dan blijft het een concept en merkt niemand er iets van. Open de mislukte
  run en kies *Re-run failed jobs*.
- **Eerst proberen?** Zet bij *Run workflow* het vinkje *Proefrun*: alles wordt gebouwd en
  gecontroleerd, maar niet openbaar gemaakt. Dat mag vanaf elke branch; echt uitbrengen alleen vanaf
  `main`.
- **Versie al uitgebracht?** Dan stopt de workflow met de melding dat je `version` moet verhogen;
  bestanden van een openbare release worden nooit overschreven.

### Apple-ondertekening instellen (eenmalig)

Zonder Apple-certificaat is de Mac-versie *ad-hoc* ondertekend: hij werkt, maar macOS waarschuwt
bij de eerste start (*Open toch*). Met een Developer ID-certificaat ondertekent de workflow de app
echt, laat Apple hem notariseren (een automatische controle op schadelijke code) en opent hij
zonder waarschuwing. De workflow kiest zelf: staan de geheimen hieronder in GitHub, dan echt
ondertekend; anders ad-hoc zoals voorheen.

Nodig: lidmaatschap van het [Apple Developer Program](https://developer.apple.com/programs/)
(99 dollar per jaar; als particulier staat je eigen naam als ontwikkelaar).

**1. Certificaat maken (op de Mac)**

1. Open *Sleutelhangertoegang* → menu *Sleutelhangertoegang* → *Certificaatassistent* → vraag een
   certificaat aan bij een certificaatautoriteit. Vul je e-mailadres in, kies *Bewaard op schijf*.
2. Ga naar [developer.apple.com/account](https://developer.apple.com/account) → *Certificates* →
   **+** → *Developer ID Application* → upload het bestand uit stap 1 → download het certificaat
   en dubbelklik erop (het komt in je sleutelhanger).
3. In *Sleutelhangertoegang* → *Mijn certificaten*: rechtsklik op *Developer ID Application: …* →
   *Exporteer* → bewaar als `DeveloperID.p12` op je bureaublad, met een zelfgekozen wachtwoord.
4. Zet het bestand om naar tekst (komt op je klembord), in Terminal:

```bash
base64 -i ~/Desktop/DeveloperID.p12 | pbcopy
```

**2. API-sleutel voor notariseren**

1. Ga naar [App Store Connect](https://appstoreconnect.apple.com) → *Gebruikers en toegang* →
   *Integraties* → *App Store Connect API* → *Teamsleutels* → **+**, naam bijvoorbeeld
   `Claude Meter`, toegang *Developer*.
2. Download het `.p8`-bestand (kan maar één keer) en noteer de *Sleutel-ID* en de *Issuer-ID*
   (staat boven de lijst).

**3. Geheimen in GitHub zetten**

Op GitHub: deze repository → *Settings* → *Secrets and variables* → *Actions* → *New repository
secret*. Maak er vijf:

| Naam | Inhoud |
|---|---|
| `MAC_CERTIFICATE` | de tekst uit stap 1.4 (plakken) |
| `MAC_CERTIFICATE_PASSWORD` | het wachtwoord van `DeveloperID.p12` |
| `APPLE_API_KEY_P8` | de hele inhoud van het `.p8`-bestand (open het met Teksteditor) |
| `APPLE_API_KEY_ID` | de Sleutel-ID |
| `APPLE_API_ISSUER` | de Issuer-ID |

Deel deze waarden met niemand en plak ze nergens anders (ook niet in een chat). Verwijder daarna
`DeveloperID.p12` van je bureaublad; het certificaat staat veilig in je sleutelhanger.

**4. Uitbrengen**

Verhoog de versie en start de release zoals hierboven. In het logboek van de stap *Bouwen (Mac)*
staat dan *Ondertekenen met Developer ID-certificaat en notariseren bij Apple*; de stap
*Ondertekening controleren* laat Gatekeeper de app beoordelen en stopt de release als dat niet
lukt. Ontbreekt een van de geheimen, dan stopt de release met een melding welke.

## Wegklikken en weer aanzetten

| Wat | Hoe |
|---|---|
| Inklappen | klik op de bovenbalk van het paneel (bij „Claude Meter”), of `Esc` |
| Met het toetsenbord | open de widget met zijn icoon, druk op `Tab` tot de pil een rand krijgt en dan op `Enter`; daarna met `Tab` door de knoppen en mappen, `Enter` om te kiezen, `Esc` om in te klappen |
| Groter of kleiner | sleep aan een hoek (de grepen verschijnen als je muis boven de widget is) |
| Verbergen | ×-knop in het paneel, of rechtermuisknop → Verbergen (de eerste keer legt een melding uit hoe je hem terughaalt) |
| Weer tonen | klik op het icoon in het systeemvak (Mac: menubalk → *Widget tonen*); dat haalt hem altijd tevoorschijn, ook als hij achter een venster of op een losgekoppeld scherm stond. Of de sneltoets (standaard `Ctrl+Alt+U`, op de Mac `⌘⌥U`; te wijzigen in de instellingen), of start Claude Code opnieuw |
| Helemaal afsluiten | systeemvak → Afsluiten, of rechtermuisknop → Afsluiten |

In het systeemvakmenu kun je ook “Altijd bovenop” uitzetten.

De widget start nooit vanzelf met Windows; hij draait alleen als jij hem opent (icoon, Claude Code).
Verborgen haalt hij alleen gegevens op als er meldingen aan staan of als je stand in het systeemvak
(Mac: de menubalk) te zien is. Zet je allebei uit, dan doet hij verborgen niets.

Niet meer meestarten met Claude Code: zet het uit in de instellingen (ontwikkelversie:
`npm run uninstall-hook`).

## Waar de cijfers vandaan komen

De widget gebruikt hetzelfde endpoint als het `/usage`-commando in Claude Code
(`api.anthropic.com/api/oauth/usage`), met het inlogtoken dat Claude Code al op je computer bewaart:

- Windows/Linux: `~/.claude/.credentials.json`
- macOS: de sleutelhanger (item “Claude Code-credentials”); macOS vraagt de eerste keer om toestemming
  om te lezen en, bij het eerste vernieuwen, om te schrijven

Het token gaat alleen naar Anthropic en wordt nergens anders opgeslagen. Is het verlopen, dan
vernieuwt de widget het zelf, net zoals Claude Code dat doet, en schrijft het nieuwe token terug in
hetzelfde bestand (alle andere velden blijven staan). Daardoor blijft de widget werken als je alleen
de desktop-app gebruikt. Lukt terugschrijven even niet (sleutelhanger weigert of reageert niet), dan
houdt de widget het nieuwe token in het geheugen en schrijft hij het later alsnog weg, zodat ook
Claude Code ingelogd blijft. Dit mechanisme is niet officieel gedocumenteerd.

Moet je toch opnieuw inloggen, dan staat er in het paneel een knop **Inloggen**. Die opent Terminal
(Mac) of een opdrachtvenster (Windows) met `claude auth login`; je browser toont dan de inlogpagina
van Claude. Daarna pakt de widget het binnen een minuut zelf op; je hoeft niets te typen.

De limieten gelden voor je hele account, dus het gebruik via claude.ai en de desktop-app telt mee.

Stuurt Anthropic een limiet mee die de widget nog niet kent, dan verschijnt die automatisch als
extra regel onder de ringen. Het laatste ruwe antwoord (zonder token) staat in
`laatste-antwoord.json`; open het via de rechtermuisknop → “Ruwe gegevens bekijken”. Wordt
een veld gevuld dat tot nu toe leeg was (bijvoorbeeld bij een gratis reset), dan toont de widget
een melding. “Logboeken controleren” laat zien welke sessielogboeken gevonden zijn (alleen
aantallen en veldnamen, geen inhoud).

**Foutenlogboek:** de widget houdt in `foutenlogboek.txt` bij wat er misging en wanneer het weer
lukte: geen verbinding, sleutelhanger geweigerd, opnieuw inloggen nodig, een token dat vernieuwd
of (nog) niet opgeslagen kon worden, slaapstand en ontwaken, en een venster dat vastliep of
crashte (dat laadt hij dan zelf opnieuw). Een fout die blijft duren, krijgt hooguit één regel per
uur. Er staan geen tokens, wachtwoorden of gesprekken in; je kunt het veilig delen als iets niet
werkt. Openen: het knopje rechtsboven op de pil (verschijnt als je de pil aanwijst en is rood
zolang er iets misgaat), rechtermuisknop → *Foutenlogboek bekijken*, of tandwiel → *Foutenlogboek*. Het
bestand blijft klein (hooguit 400 regels).

Het endpoint is niet officieel gedocumenteerd en kan veranderen. Het wordt elke 3 minuten bevraagd
(bij een rate limit 10 minuten, na een tijdelijke fout na 1 minuut); met de ververs-knop kan het
eerder. Na de slaapstand of het ontgrendelen van je computer ververst de widget na een paar seconden
vanzelf. Eén meting duurt nooit langer dan 3 minuten: daarna geeft de widget een melding en gaat hij
gewoon door.

## Ontwikkelen

```bash
npm test     # unit-tests voor het ophalen en voor de hook-installer
npm run test:app # start de echte app in demomodus en loopt alle schermen na (zie dist-smoke/)
npm run demo
```

| Bestand | Rol |
|---|---|
| `main.js` | start van de app: knoopt de onderdelen uit `main/` aan elkaar |
| `main/` | alles met Electron: venster, slepen, systeemvak, ophalen, meldingen, instellingen, export |
| `lib/geometry.js` | maten en posities: pil en paneel, vastklikken aan de rand, een hoek slepen |
| `lib/settings.js` | instellingen laden en bewaren, met de regels per instelling |
| `lib/format.js` | teksten en rekenregels van de interface: resttijd, bedragen, tempo van je week |
| `lib/demo.js` | nepgegevens voor `npm run demo` |
| `lib/usage.js` | token lezen en vernieuwen, endpoint aanroepen, antwoord normaliseren |
| `lib/projects.js` | verbruik per map uit de Claude Code- en Cowork-logboeken |
| `lib/pricing.js` | API-prijzen per model, om verbruik te wegen |
| `lib/history.js` | eigen metingen van de limieten opslaan voor de grafiek |
| `lib/safefile.js` | instellingen en metingen zo opslaan dat er nooit een half bestand achterblijft |
| `lib/report.js` | overzicht voor export (CSV en HTML voor de PDF) |
| `lib/shortcut.js` | toetscombinatie omzetten naar een sneltoets en terug |
| `lib/alerts.js` | regels voor meldingen en stille uren |
| `lib/refresher.js` | wanneer en hoe vaak de limieten worden opgehaald (tijdslimiet, opnieuw proberen, verversen als je kijkt) |
| `lib/login.js` | het inlogscript achter de knop Inloggen (Terminal / opdrachtvenster) |
| `lib/errorlog.js` | foutenlogboek: wat er misging en wanneer het weer lukte (zonder tokens) |
| `lib/trayicon.js` | ringicoon (Windows) en tekst (menubalk Mac) met de limieten |
| `lib/tips.js` | de tips: wat, waarom, stappen en effect, gesorteerd voor deze gebruiker |
| `lib/fullscreen.js` | Windows: merken dat een programma op volledig scherm draait |
| `lib/updates.js` | nieuwe versies zoeken en installeren |
| `lib/macupdate.js` | zelf bijwerken op de Mac (dmg downloaden, controleren, omwisselen) |
| `renderer/` | de interface (pil en paneel), één script per tabblad |
| `bin/launch.js` | start de widget losgekoppeld; toont hem weer als hij al draait |
| `scripts/hook.js` | hook in `~/.claude/settings.json` zetten of verwijderen |
| `scripts/shortcut.js` | bureaubladiconen maken (Windows: .lnk, macOS: .app) |
| `scripts/check-release.js` | controleert of een release compleet is voordat hij openbaar wordt |
| `electron-builder.config.js` | bouwinstellingen: Mac echt ondertekenen en notariseren als de geheimen er zijn |
| `build/entitlements.mac.plist` | rechten van de Mac-app bij echte ondertekening |

## Licentie

[MIT](LICENSE): je mag de code gebruiken, aanpassen en verspreiden, zolang de licentietekst erbij blijft.
Claude Meter is een eigen project en hoort niet bij Anthropic.
