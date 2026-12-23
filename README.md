<div align="center">

# 🎲 Arcana Dice Tray

**3D-Würfeltray mit echter Starrkörper-Physik – W4 bis W100, Custom-Pool und einbettbares Widget für D&D & Pen-&-Paper.**

<a href="https://nschmidtdev.github.io/Arcana-Dice/">
  <img src="docs/demo.gif" width="560" alt="Demo: W20 greifen, in der Hand kreisen, aufladen und werfen – zur interaktiven Live-Demo">
</a>

**[🎲 Live-Demo ausprobieren](https://nschmidtdev.github.io/Arcana-Dice/)** · [Widget-Demo](https://nschmidtdev.github.io/Arcana-Dice/beispiel-einbindung.html)

<sub>W20 greifen, in der Hand kreisen lassen, aufladen und loslassen – die Drehung geht als Schwung in den Flug über.</sub>

</div>

---

## Überblick

Ein eigenständiges, offline lauffähiges 3D-Würfel-PoC im Browser: keine Installation, kein Build, kein Server nötig. Einfach `index.html` öffnen – oder das kompakte Widget per `<iframe>` / `dice-embed.js` in eine eigene Seite einbetten.

<img src="docs/screenshot-main.png" width="820" alt="Hauptseite mit 3D-Tray, Einzelwurf und Custom-Pool">

### Highlights

- **Echte Physik statt vorberechneter Ergebnisse:** Jeder Würfel ist ein Starrkörper mit Tisch- und Bandkontakten, Tumble, Abprallern und Settle auf der obersten Fläche.
- **W4, W6, W8, W10, W12, W20 und W100:** Der W100 ist ein eigener angenäherter 100-Flächen-Konvexkörper (52 Ecken, 100 Dreiecksflächen, 1–100). Die übrigen Würfel tragen die klassische Zahlenanordnung: Gegenflächen summieren sich auf N+1, D20 mit 20 umgeben von 2/14/8 (gerade Hemisphäre), D12 mit 1 umgeben von 4-6-5-10-2, D10 mit geraden/ungeraden Zahlen an gegenüberliegenden Polen, D8 mit ausgewogenen Ecksummen und rechtshändiger D6.
- **Greifen, ziehen, kreisen, loslassen:** Der Würfel dreht sich sofort in der Hand, Kreisen lädt den Spin auf (HUD ×1.0 bis ×3.2) und der Schwung geht beim Abwurf in den Flug über.
- **Aufladbare Bande:** Je härter der Aufprall, desto stärker der Abprall – harte Treffer können schneller zurückkommen, als sie ankamen. Aufgeladene Bandentreffer laden die Bande für den nächsten Abpraller weiter auf.
- **Custom-Pool bis 10 Würfel:** Frei mischbar, mit Hitbox-Kollisionen untereinander. „Alle auf einmal werfen“ oder den **ganzen Pool** auf der leeren Matte greifen: Die Würfel werden so nah wie möglich zu einem kompakten Haufen zusammengeführt, kreisen gemeinsam und fliegen zusammen los.
- **Becher-/Kniffel-Modus (`mode=cup`):** Würfel im 3D-Becher sichtbar schütteln – automatisch per Button/API oder mit Maus/Touch greifen und hin- und herbewegen (kleine Becher-Innenphysik mit Abprallen/Dämpfung), erst beim Loslassen mit viel Schwung in die letzte Schwingrichtung auskippen und auf der Matte landen lassen. Im Cup-Modus sind die Matte-/Tray-Würfel 25 % kleiner (inklusive konsistent skalierter Physik); die Würfel im Becher behalten ihre Größe. Einzelne Würfel per Klick **auf eine Ablage außerhalb der Spielfläche weglegen** (bis 10 Würfel, auch im Embed sichtbar; Ablage-Würfel größer als Tray-Würfel) oder per erneutem Klick wieder in den Becher holen. Außerhalb des Embeds liegen Becher und Ablage als Dock-Zeile **über** dem Tray (Becher links, Ablage rechts), das Tray nutzt darunter maximalen Platz; das Embed behält das 3-Zonen-Layout (Becher links · Tray Mitte · Ablage rechts). Die Ablage passt sich dynamisch dem tatsächlichen Pool an: ein Platz pro Würfel, eine Reihe bis 5 Würfel, zwei Reihen ab 6 (5 + Rest), Zellgröße nach dem größten Würfeltyp im Pool. Nach dem Auskippen machen die Matte-Würfel einen kurzen, dezenten Settle-Pop (+12 %, einmal pro Wurf, bei `prefers-reduced-motion` aus). Begrenzte Wurfanzahl pro Zug (`rolls`, Standard 3), `newTurn()` und erweitertes Ergebnis inklusive `dice`/`values`/`held`. Der Becher ist außen opak (dunkel/burgunder + Gold), die Würfel sind nur durch die offene Öffnung sichtbar. Bestehende Modi bleiben unverändert.
- **Einbettbares Widget:** Kompakter Modus (`?embed=1`) mit eigenem Würfeln-Knopf, Bonus, Ziel/DC, optionalem „Nochmal“, Bild-Export und JS-/`postMessage`-API.
- **Bild-Export:** Nur die Würfel, transparent, scharf und komprimiert als WebP (optional PNG) – z. B. für Chat, Discord oder Uploads.
- **Läuft offline per `file://`:** Three.js r160 ist lokal eingebunden, keine externen Requests, keine Abhängigkeiten zur Laufzeit.

---

## Schnellstart

```powershell
# 1) Einfach öffnen (offline, per file://)
start index.html
start beispiel-einbindung.html

# 2) Oder lokal servieren (hilfreich für iframe-/Embed-Tests)
python -m http.server 8765
# → http://127.0.0.1:8765/                      Hauptseite
# → http://127.0.0.1:8765/beispiel-einbindung.html   fertige D&D-Einbindungsdemo
```

- `index.html` – Hauptseite mit Einzelwurf, Custom-Pool, Verlauf, Statistik und Sound.
- `beispiel-einbindung.html` – Beispiel-Hostseite mit Presets, Reroll-Auswahl, „Bild per API“ und Event-Log.

---

## Das Widget einbetten

### Variante 1: `dice-embed.js` (empfohlen)

Einfach das Script einbinden und `ArcanaDiceEmbed.mount(...)` aufrufen. Der Helfer nutzt nur ein `<iframe>` + `postMessage` und braucht keine Build-Tools oder Bibliotheken.

```html
<div id="dice"></div>
<script src="dice-embed.js"></script>
<script>
  const tray = ArcanaDiceEmbed.mount('#dice', {
    dice: '1d20',            // 'd20', '2d6', '3d6', '1d20+1d4', ['d6','d6'], { d6: 2 } …
    bonus: 5,                // wird auf die Augensumme addiert
    target: 15,              // Ziel / DC / SG – weglassen oder null = kein Erfolgs-Check
    label: 'Angriff',        // Titel im Widget
    // mode: 'cup', dice: '5d6', rolls: 3,   // optional: Becher/Kniffel-Modus
    width: '360px',          // Standard: min(100%, 360px)
    height: '260px',         // Standard: 260px
    reroll: 'label',         // 'label' = „Würfeln“ bleibt, 'Nochmal'/true = „Nochmal“, false = kein Knopf nach dem Wurf
    exportButton: true,      // Download-Symbol nach dem Ergebnis (Standard: an)
    onResult: (r) => {
      console.log(r.raw, r.bonus, r.total, r.target, r.success);
    }
  });

  // Optional: später per Code würfeln
  // await tray.roll();
</script>
```

Das Widget bringt seinen eigenen **Würfeln**-Knopf mit. Wichtige Optionen: `dice`/`pool`, `mode` (`single`/`custom`/`cup`), `rolls`, `die`, `bonus`, `target`/`dc`, `label`, `width`, `height`, `reroll`, `exportButton`, `sound`, `autoRoll`, `transparent`, `borderRadius`, `onResult`, `onReady`, `onStart`, `onError`.

<p>
  <img src="docs/screenshot-embed.png" width="480" alt="Eingebettetes Widget nach einem Wurf mit Bonus, Ziel und Download-Knopf">
</p>

### Variante 2: Direkt als `<iframe>`

```html
<iframe
  src="index.html?embed=1&dice=1d20&bonus=5&target=15&label=Angriff&sound=0"
  title="W20-Angriff"
  style="width:360px;height:260px;border:0;border-radius:16px;display:block"
  allow="autoplay">
</iframe>
```

Wichtige URL-Parameter:

| Parameter | Werte | Wirkung |
| --- | --- | --- |
| `embed=1` | `1` / `true` | Kompakter Widget-Modus (nur Tray + Info-/Ergebnisleisten) |
| `dice=…` / `pool=…` | `1d20`, `2d6`, `3d6`, `1d20+1d4`, `d6+d6+d20` | Ein einzelner Würfel → Einzelmodus, mehrere → Custom-Pool |
| `die=d20` | `d4` … `d100` | Einzelwürfel direkt wählen |
| `mode=single\|custom\|cup` | optional | Modus erzwingen (z. B. `mode=custom&dice=1d20` für einen 1er-Pool oder `mode=cup&dice=5d6` für den Becher) |
| `rolls=3` | 1–10 | Erlaubte Schüttelwürfe pro Zug im Cup-Modus (Standard 3) |
| `bonus=5` | Zahl oder Summe (`3+2`, `-1`) | Bonus auf die Augensumme |
| `target=15` / `dc=15` | Zahl | Zielwert; Ergebnis enthält `success` (`total >= target`) |
| `label=Angriff` | Text | Titel im Widget |
| `reroll=…` | `label` (Standard), `Nochmal`/`1`, `0`/`false` | Knopfverhalten nach dem Wurf |
| `export=0` | `0` / `1` | Download-Symbol im Widget ausblenden |
| `sound=1` | `0` / `1` | Klang (in Embeds standardmäßig aus) |
| `autoroll=1` | `0` / `1` | Nach dem Laden automatisch einmal würfeln |
| `transparent=1` | `0` / `1` | Transparenter Außenhintergrund (z. B. für Overlays) |

> **Hinweis:** GitHub rendert READMEs ohne JavaScript und ohne `<iframe>` – deshalb zeigen die GIFs oben die Mechanik als animierte Vorschau. Interaktiv läuft das Widget direkt in `beispiel-einbindung.html` oder auf jeder eigenen Seite mit den Snippets oben. Bei eigenen Sandbox-iframes ggf. `allow-downloads` erlauben, damit der Export-Knopf speichern darf.

---

## JavaScript-API

### Über den Embed-Helfer

```js
// Konfiguration zur Laufzeit ändern
tray.setCheck({ bonus: 3, target: null, label: 'Schaden' });
tray.setPool('2d6');              // oder ['d6', 'd6'], { d6: 2 }
tray.setReroll('Nochmal');        // 'label' | 'Nochmal' | true | false | eigener Text
tray.setExportButton(false);

// Werfen (Promise mit dem Ergebnis)
const result = await tray.roll(); // { raw, bonus, total, target, success, dice, ... }

// Eigenes Ergebnisbild holen
const img = await tray.exportImage({ size: 512, format: 'webp', quality: 0.86 });
document.querySelector('#preview').src = img.dataUrl;
```

Rückgabewert von `mount`: `roll`, `setMode`, `setDie`, `setPool`, `setCup`, `toggleHold`, `setHeld`, `newTurn`, `addDie`, `removeDie`, `setCheck`, `setBonus`, `setTarget`, `setLabel`, `setReroll`, `setExportButton`, `exportImage`, `clear`, `setSound`, `getState`, `on`, `destroy`.

### Direkt im iframe / auf der Würfelseite

Im iframe (und direkt auf `index.html`) stehen `window.ArcanaDice` und `window.ArcanaD20` bereit:

```js
ArcanaDice.setDie('d20');
ArcanaDice.setCheck({ bonus: 5, target: 15, label: 'Angriff' });
const hit = await ArcanaDice.roll();
// hit = { mode: 'single', raw: 14, bonus: 5, total: 19, target: 15, success: true, ... }

ArcanaDice.setPool('2d6');
ArcanaDice.setCheck({ bonus: 3, target: null, label: 'Schaden' });
const dmg = await ArcanaDice.roll();
// dmg = { raw: 7, bonus: 3, total: 10, target: null, success: null, dice: [...] }

// Becher/Kniffel: 5 W6, 3 Würfe pro Zug
ArcanaDice.setMode('cup');
ArcanaDice.setCup({ dice: '5d6', rolls: 3 });
const first = await ArcanaDice.roll();   // Becher schüttelt automatisch, Würfel fliegen sichtbar im Becher und werden ausgekippt
// first = { mode: 'cup', raw, sum, bonus, total, target, success, dice: [{ type, label, value, max, held }], values, held, rolls, rollsLeft, rollNumber, ... }
ArcanaDice.toggleHold(0);        // Würfel 0 halten / wieder freigeben
await ArcanaDice.roll();          // nur nicht gehaltene Würfel werden neu geschüttelt
ArcanaDice.setHeld([0, 2]);      // alternativ Indizes oder Boolean-Array setzen
ArcanaDice.newTurn();             // rollsLeft = rolls, Halten aufgehoben, kein Wurf
```

Events: `ready`, `start`, `result`, `state`, `image`, `error` – über `ArcanaDice.on(name, fn)` oder als DOM-Event `arcana:result` / `arcana:image` usw. auf `window`.

### `postMessage` (Host ↔ iframe, auch über `file://`)

```js
const frame = document.querySelector('#diceFrame');

// Wurf starten
frame.contentWindow.postMessage({ type: 'arcana:roll' }, '*');

// Konfiguration setzen
frame.contentWindow.postMessage(
  { type: 'arcana:set-check', bonus: 5, target: 15, label: 'Angriff' },
  '*'
);

// Ergebnis empfangen
window.addEventListener('message', (event) => {
  if (event.source !== frame.contentWindow) return;
  if (event.data?.source !== 'arcana-dice') return;
  if (event.data.type === 'arcana:result') {
    console.log(event.data.raw, event.data.bonus, event.data.total, event.data.success);
  }
});
```

Weitere Nachrichten: `arcana:set-pool`, `arcana:set-mode`, `arcana:set-die`, `arcana:add-die`, `arcana:remove-die`, `arcana:set-reroll`, `arcana:set-export`, `arcana:set-sound`, `arcana:clear`, `arcana:get-state`, `arcana:export-image` sowie für den Cup-Modus `arcana:set-cup` (`{ dice?, rolls? }`), `arcana:hold` (`{ index? }` oder `{ held: [...] }`) und `arcana:new-turn`.

---

## Custom-Pool & Physik

<img src="docs/pool.gif" width="560" alt="Custom-Pool: drei W6 zusammenführen, kreisen und gemeinsam werfen">

- **Bis zu 10 Würfel**, frei mischbar aus W4, W6, W8, W10, W12, W20 und W100.
- **Hitbox-Kollisionen:** Überlappende Würfel werden getrennt, Impulse, Reibung und Chaos-Spin übertragen; schlafende Würfel werden von Treffern aufgeweckt.
- **Alle auf einmal:** Der goldene Button (bzw. Leertaste/R) schleudert alle Pool-Würfel gleichzeitig in Richtung Tray-Mitte.
- **Ganzen Pool greifen:** Drag auf der leeren Matte führt alle Würfel zu einem kompakten Haufen zusammen. Die Gruppe folgt dem Zeiger, lädt beim Kreisen auf und fliegt beim Loslassen gemeinsam mit verteiltem Eigendreh – ein regulärer Pool-Wurf.
- **Einzeln schleudern:** Direkt auf einen Würfel greifen funktioniert weiterhin nur für diesen; getroffene Nachbarn fliegen mit.
- **Bande aufladen:** Sanfte Treffer prallen mit ~0,7 ab, harte über 1,0 (bis 1,2 mit voller Aufladung). Whirl-Spin lädt `railCharge` vor; harte Bandentreffer plus Eigendspin laden weiter auf und klingen im Flug langsam ab. Geschwindigkeits- und Spin-Caps verhindern Ausreißer.
- **Eigendspin in der Hand:** Sofort beim Greifen (~4–5 rad/s), durch Ziehen/Kreisen bis ~24 rad/s; beim Loslassen wird der Drehimpuls in den Flug übernommen.
- **Fairer Zufall:** Keine Anti-Wiederholungs-Sperre – gleiche Zahlen direkt nacheinander sind normaler Zufall.

---

## Bild-Export

Nach jedem abgeschlossenen Wurf kann das Ergebnis als Bild exportiert werden – **nur die Würfel**, ohne Tray/Hintergrund, auf transparentem Hintergrund. Bei Pools landen die Würfel in einem kompakten Raster.

- **Standard:** WebP, 512 px, Qualität `0.86` (typisch ~15–20 KB pro Einzelwürfel).
- **Formate:** `webp` (Standard) oder `png`; fällt WebP aus, wird automatisch PNG verwendet.
- **Optionen:** `size`, `quality`, `format`, `download`, `filename`.
- **Aufruf:**

```js
const img = await tray.exportImage({
  size: 512,
  format: 'webp',
  quality: 0.86,
  download: true
});
// img: { dataUrl, blob, width, height, bytes, mime, format, filename, cols, rows, cellSize, diceCount }
```

Ohne `download: true` liefert der Aufruf DataURL/Blob für eigene Zwecke (z. B. `<img>`, Chat-Upload). Der eingebaute Download-Knopf im Widget erscheint nach dem Ergebnis, solange `exportButton` nicht `false` ist; auf der Hauptseite gibt es den Export neben dem Ergebnis-Chip.

---

## Projektstruktur

```text
arcana-dice/
├─ index.html                Hauptseite + Embed-Modus (?embed=1)
├─ styles.css                Layout, Widget-, Animations- und Embed-Styles
├─ three.min.js              Three.js r160 (lokal, offline)
├─ dice-embed.js             Einbindungshelfer: mount(), API, postMessage
├─ beispiel-einbindung.html  Kompakte D&D-Beispielseite mit Presets & Export
├─ EINBAU.md                 Vollständige Einbindungs- und API-Doku
├─ README.md
├─ src/                      OOP-Klassen als klassische Scripts (kein Build, file://-fähig)
│  ├─ core/
│  │  ├─ Rules.js            Würfel-Konstanten, Notation, Checks, Verdicts
│  │  ├─ CupBench.js        Dynamische Dock-above-/3-Zonen-Ablage- und Becher-Geometrie (Desktop, Mobile, Embed)
│  │  ├─ CupPour.js         Auskipp-Richtung/Schwungprofil (letzte Drag-Richtung, starkes Maximum)
│  │  ├─ CupInterior.js      Leichtgewichtige Becher-Innenphysik (Kegel, Gravitation, Abprallen, Dämpfung)
│  │  ├─ CupState.js         DOM-freie Becher-/Kniffel-Zustandslogik (rolls, Halten, Ergebnis)
│  │  ├─ SettlePop.js        DOM-freier Settle-Pop-Faktor für Tray-Würfel (einmal pro Wurf, Reduced-Motion-Guard)
│  │  ├─ AppState.js         Zustand, Statistik, LocalStorage
│  │  └─ EventBus.js         Host-Callbacks, DOM-Events, postMessage-Payloads
│  ├─ dice/
│  │  └─ DiceCatalog.js      W4–W100: Geometrie, Nummerierung, Atlas
│  ├─ physics/
│  │  └─ DieBody.js          Starrkörper, Kontakte, Bande, Rest-Pose
│  ├─ scene/
│  │  ├─ TrayScene.js        Renderer, Kamera, Licht, Tray, Loop
│  │  ├─ PoolSystem.js       Custom-Pool, Hitboxen, Cluster, Deadline
│  │  ├─ CupSystem.js        Opaker Becher, Innenwürfel, Schüttel-/Auskipp-Animation, Ablage-Animation
│  │  ├─ DragController.js   Greifen/Ziehen/Kreisen/Werfen (Einzel, Pool, Gruppe) + Cup-Klick
│  │  ├─ MatTexture.js       Prozedurale Filz-/Ring-Textur
│  │  └─ ResultExporter.js   Transparenter Bild-Export (WebP/PNG)
│  ├─ ui/
│  │  ├─ MainView.js         Ergebnis, Stats, Verlauf, Pool-Picker, HUD
│  │  ├─ WidgetView.js       Embed-Leisten, Button-/Reroll-Zustände
│  │  └─ AudioEngine.js      Synthetische Sounds
│  └─ app/
│     ├─ GameSession.js      Roll-Flow, Zustandsautomat, Persistenz
│     ├─ EmbedBridge.js      URL-Parameter, postMessage, ArcanaDice-API
│     └─ App.js              Composition Root / Bootstrap
└─ docs/
   ├─ demo.gif               Animierte Vorschau: Einzelwurf mit Whirl
   ├─ pool.gif               Animierte Vorschau: Custom-Pool gemeinsam werfen
   ├─ screenshot-main.png
   └─ screenshot-embed.png
```

Alle Klassen hängen sich an den Namespace `window.Arcana` und werden in `index.html` als klassische Scripts geladen – kein Bundler, kein Node, weiterhin voll offline per `file://` und im Embed nutzbar.

**Weiterführend:** Alle Optionen, Event-Payloads, `postMessage`-Nachrichten und Exportdetails stehen ausführlich in [`EINBAU.md`](EINBAU.md).
