# Arcana Dice Mechanic – Einbindung in andere Seiten

Der Würfeltisch ist eine eigenständige, offline laufende Seite (`index.html` + `styles.css` + modulare Klassen unter `src/` + `three.min.js`). Für andere Seiten gibt es einen **kompakten Würfel-Widget-Modus** (`?embed=1`): kleines iframe, eigener Würfeln-Knopf, konfigurierbare Würfel, Bonus und Ziel (DC/SG) – und die volle 3D-Wurfmechanik inklusive Custom-Pool mit Hitbox-Kollisionen sowie **Becher-/Kniffel-Modus** (`mode: 'cup'`).

Zwei Wege:

1. **Schnell & bequem:** `dice-embed.js` einbinden und `ArcanaDiceEmbed.mount(...)` aufrufen.
2. **Direkt:** eigenes `<iframe>` auf `index.html?embed=1&…` setzen und per `postMessage` steuern.

Fertige fremde Beispielseite: **`beispiel-einbindung.html`** (einfach per Doppelklick öffnen – läuft per `file://` und über HTTP).

---

## 1. Schnellstart mit `dice-embed.js`

```html
<div id="dice"></div>
<script src="arcana-dice/dice-embed.js"></script>
<script>
  const tray = ArcanaDiceEmbed.mount('#dice', {
    dice: '1d20',            // Würfel: 'd20', '2d6', '3d6', '1d20+1d4', ['d6','d6'], { d6: 2 }
    bonus: 5,                // wird auf den Wurf addiert (auch '3+2' oder [3, 2])
    target: 15,              // Ziel / DC / SG – null/weglassen = kein Erfolgs-Check
    label: 'Angriff',        // Titel im Widget
    width: '360px',          // kompakter Viewport (Standard: min(100%, 360px))
    height: '260px',         // Standard: 260px
    reroll: 'label',         // Knopf nach Wurf: 'label' bleibt „Würfeln“ (Standard), 'Nochmal'/true = „Nochmal“, false = kein Knopf
    exportButton: true,      // Download-Symbol im Widget nach dem Ergebnis (Standard: an; false = aus)
    sound: false,
    onResult: (r) => {
      console.log(r.raw, r.bonus, r.total, r.target, r.success);
      if (r.success) heroHits();
    }
  });
</script>
```

Das Widget bringt seinen eigenen **Würfeln**-Knopf mit (in der kompakten Leiste unten rechts). Host-Code muss keinen eigenen Button bauen, kann aber jederzeit `tray.roll()` aufrufen. **„Nochmal“ ist optional:** Ohne Angabe bleibt der Knopf nach dem Wurf einfach auf **Würfeln**; mit `reroll: 'Nochmal'` (oder `true`) wird er zu **Nochmal**; mit `reroll: false` wird er nach dem Ergebnis ausgeblendet (die nächste Konfiguration über `setDie`/`setPool`/`setCheck` zeigt ihn wieder, und der Host kann weiterhin per `tray.roll()` werfen). Nach jedem Ergebnis erscheint außerdem ein kleiner **Download-Knopf** (nur die Würfel, transparent, WebP) – abschaltbar per `exportButton: false`; siehe **Bild-Export**.

`src` wird automatisch relativ zur Lage von `dice-embed.js` aufgelöst – die Würfelseite kann also in einem Unterordner liegen oder von einem anderen Host stammen. Der Helfer nutzt nur `iframe` + `postMessage` und braucht keine Build-Tools oder Bibliotheken.

### Optionen von `mount(ziel, optionen)`

| Option | Bedeutung |
| --- | --- |
| `src` | Pfad zu `index.html` (Standard: relativ zu `dice-embed.js`) |
| `dice` | Würfelvorgabe: `'d20'`, `'2d6'`, `'3d6'`, `'1d20+1d4'`, Array `['d6','d6','d20']` oder Objekt `{ d6: 3 }`. Ein einzelner Würfel startet im Einzelmodus, mehrere Würfel als Custom-Pool. |
| `pool` | Alias für `dice` (z. B. `'3d6'`). |
| `mode` | optional erzwingen: `'single'`, `'custom'` oder `'cup'` (z. B. `mode: 'custom', dice: '1d20'` für einen Pool aus einem W20; `mode: 'cup', dice: '5d6', rolls: 3` für den Becher). |
| `rolls` | Nur Cup-Modus: erlaubte Würfe/Schüttelvorgänge pro Zug, ganze Zahl `1`–`10` (Standard `3`). |
| `die` | Einzelwürfel direkt: `'d4'` … `'d100'`. |
| `bonus` | Flacher Bonus, der auf die Augensumme addiert wird: Zahl (auch negativ), additive Zeichenkette (`'3+2'`, `'+5'`, `'-1+2'`) oder Array (`[3, 2]`). |
| `target` / `dc` | Zielwert (DC/SG). Ist er gesetzt, liefert das Ergebnis `success: true/false` und das Widget zeigt **Erfolg** / **Fehlschlag**. |
| `label` | Titel oben links im Widget (z. B. `'Angriff'`, `'Rettung'`, `'Schaden'`). |
| `width`, `height` | Größe des iframes/Widgets. Standard: `min(100%, 360px)` × `260px`. Empfohlener kompakter Bereich: ca. 300–480 px breit, 220–300 px hoch. |
| `reroll` | Verhalten des eingebauten Knopfs nach einem Ergebnis: `'label'` (Standard) = bleibt **Würfeln**, `'Nochmal'` / `true` = zeigt **Nochmal**, `false` = Knopf verschwindet nach dem Wurf. Ein anderer String (z. B. `'Nochmal würfeln'`) wird als eigenes Label verwendet. |
| `exportButton` | `true` (Standard) = Download-Symbol für das Ergebnisbild erscheint nach dem Wurf im Widget; `false` = Symbol bleibt aus (die API `exportImage` funktioniert weiterhin). |
| `sound` | `true`/`false`; in Embeds standardmäßig aus (Autoplay-Regeln). |
| `autoRoll` | `true` = nach dem Laden automatisch einmal würfeln. |
| `transparent` | `true` = äußerer Hintergrund transparent. |
| `borderRadius` | CSS-Radius der Einbettung (z. B. `'16px'`). |
| `params` | weitere URL-Parameter als Objekt. |
| `onReady`, `onStart`, `onResult`, `onError`, `onState` | Callbacks für die Events. |

Rückgabewert:

```js
{
  iframe, el, isReady(),
  roll(ziel?),          // ohne Argument: aktueller Wurf; 'd20' = Einzelwurf; '2d6' = Pool; Objekt { dice, bonus, target, label } möglich
  setMode(mode),        // 'single' | 'custom' | 'cup'
  setDie(die),          // 'd20', 'd100', …
  setPool(pool),        // '2d6', ['d6','d6'], { d6: 2 }
  setCup({ dice?, rolls? }), // Becher konfigurieren und in den Cup-Modus wechseln
  toggleHold(index),    // Würfel halten / wieder freigeben (nur Cup, nach einem Wurf)
  setHeld(indices|bools),     // Haltezustand als Indizes oder Boolean-Array setzen
  newTurn(),            // neuer Cup-Zug: rollsLeft = rolls, Halten aufgehoben, kein Wurf
  getCupState(),        // aktueller Cup-Zustand (rolls, rollsLeft, rollNumber, dice, held)
  addDie(die), removeDie(die),
  setCheck({ bonus, target, label }),   // Ziel/Bonus/Titel ändern (target: null entfernt das Ziel)
  setBonus(bonus), setTarget(target), setLabel(label),
  setReroll(reroll),    // 'label' | 'Nochmal' | true | false | eigener String – Knopfverhalten nach dem Wurf
  setExportButton(enabled),             // Download-Symbol im Widget ein-/ausblenden
  exportImage(options),                 // Promise<{ dataUrl, blob, width, height, bytes, mime, format, filename, ... }>
  clear(), setSound(on), getState(),
  on(name, fn),         // zusätzlicher Listener; gibt Abmelde-Funktion zurück
  destroy()
}
```

Beispiel: Konfiguration zur Laufzeit wechseln

```js
tray.setMode('custom');
tray.setPool('2d6');
tray.setCheck({ bonus: 3, target: null, label: 'Schaden' });
tray.roll(); // optional – oder den eingebauten Knopf im Widget nutzen
```

---

## 2. Direkt per iframe + URL-Parametern

```html
<iframe
  src="arcana-dice/index.html?embed=1&dice=1d20&bonus=5&target=15&label=Angriff&sound=0"
  title="W20-Angriff"
  style="width:360px;height:260px;border:0;border-radius:16px;display:block"
  allow="autoplay"></iframe>
```

| Parameter | Werte | Wirkung |
| --- | --- | --- |
| `embed=1` | `1` / `true` | Kompakter Widget-Modus: nur 3D-Tray + obere Infozeile + untere Ergebnis-/Button-Leiste. Kein `localStorage`-Zugriff. |
| `dice=…` | `d20`, `2d6`, `3d6`, `1d20+1d4`, `d6+d6+d20` … | Würfelvorgabe. **Ein** einzelner Würfel → Einzelmodus; mehrere → Custom-Pool. |
| `pool=…` | wie `dice` | Alias für `dice`. Mit explizitem `mode=custom` auch für einen einzelnen Würfel als Pool. |
| `die=d20` | `d4` … `d100` | Einzelwürfel direkt. |
| `mode=single\|custom\|cup` | optional | Erzwingt den Modus. Ohne `mode` entscheidet die Würfelanzahl. `mode=cup` startet den Becher-/Kniffel-Modus. |
| `rolls=3` | `1`–`10` | Erlaubte Würfe pro Cup-Zug (Standard `3`; ungültige Werte werden ignoriert). |
| `bonus=5` | Zahl oder additive Summe (`3+2`, `-1`) | Wird auf die Augensumme addiert. Mehrfaches `bonus=` wird summiert. |
| `target=15` / `dc=15` | Zahl | Zielwert (DC/SG) für Erfolg/Fehlschlag. |
| `label=Angriff` | Text (max. 48 Zeichen) | Titel im Widget. |
| `reroll=…` | `label` (Standard), `Nochmal`/`1`, `0`/`false`, oder eigener Text | Knopf nach dem Wurf: bleibt **Würfeln**, zeigt **Nochmal**, oder verschwindet (`0`). |
| `export=0` | `0` / `1` | Blendet den Download-Knopf im Widget aus (`1` = Standard). Die API `exportImage` bleibt nutzbar. |
| `sound=1` | `0` / `1` | Klang in Embeds (Standard `0`; bei iframes ggf. Interaktion im Frame nötig). |
| `autoroll=1` | `0` / `1` | Wirft nach dem Laden automatisch einmal. |
| `transparent=1` | `0` / `1` | Transparenter Außenhintergrund (für Overlays). |

Beispiele:

```text
index.html?embed=1&dice=1d20&bonus=5&target=15&label=Angriff
index.html?embed=1&dice=2d6&bonus=3&label=Schaden
index.html?embed=1&dice=3d6&bonus=2&target=12&label=Marvel-Pool
index.html?embed=1&die=d100&bonus=10&target=55&label=Probe
index.html?embed=1&mode=cup&dice=5d6&rolls=3&label=Kniffel
```

**Hinweis:** `3×W6` wird ebenfalls akzeptiert. Maximal 10 Würfel. Einzelwürfel-Spezifikationen (`dice=1d20` bzw. `die=d20`) ohne `mode=custom` laufen im Einzelmodus; die Ergebnisliste `dice[]` ist nach Würfelart sortiert (`d4` → `d100`). In direkten URLs `+` am besten als `%2B` schreiben (`dice=1d20%2B1d4`); unkodierte `+` werden ebenfalls als Addition erkannt.

---

## 3. Ergebnis-Events & `postMessage`-Protokoll

Nachrichten an den iframe (`iframe.contentWindow.postMessage(msg, '*')`):

| Nachricht | Beispiel |
| --- | --- |
| Werfen | `{ type: 'arcana:roll' }` (aktuelle Konfiguration) |
| Werfen mit Vorgabe | `{ type: 'arcana:roll', pool: '1d20+2d6' }`, `{ type: 'arcana:roll', dice: 'd20', bonus: 5, target: 15, label: 'Angriff' }` |
| Ziel/Bonus/Titel setzen | `{ type: 'arcana:set-check', bonus: 5, target: 15, label: 'Angriff' }` (`target: null` entfernt das Ziel) |
| Knopf nach Wurf | `{ type: 'arcana:set-reroll', reroll: 'label' \| 'Nochmal' \| false }` |
| Export-Knopf ein/aus | `{ type: 'arcana:set-export', enabled: false }` |
| Ergebnisbild exportieren | `{ type: 'arcana:export-image', options: { format: 'webp', size: 512, quality: 0.86, download: false, filename: 'wurf.webp' } }` |
| Modus wechseln | `{ type: 'arcana:set-mode', mode: 'custom' \| 'single' \| 'cup' }` |
| Becher konfigurieren | `{ type: 'arcana:set-cup', dice: '5d6', rolls: 3 }` (`dice` optional, `rolls` optional; `pool` als Alias möglich) |
| Würfel halten/freigeben | `{ type: 'arcana:hold', index: 2 }` oder `{ type: 'arcana:hold', held: [true, false, true, false, false] }` bzw. Indizes `[0, 2]` |
| Neuer Cup-Zug | `{ type: 'arcana:new-turn' }` |
| Pool setzen | `{ type: 'arcana:set-pool', pool: '3d6' }` (auch Objekt `{ d6: 3 }`; im Cup-Modus setzt das den Becher-Pool zurück) |
| Einzelwürfel wählen | `{ type: 'arcana:set-die', die: 'd20' }` |
| Pool bearbeiten | `{ type: 'arcana:add-die', die: 'd6' }`, `{ type: 'arcana:remove-die', die: 'd6' }` |
| Zurücksetzen | `{ type: 'arcana:clear' }` |
| Klang | `{ type: 'arcana:set-sound', on: true }` |
| Zustand abfragen | `{ type: 'arcana:get-state' }` |

Nachrichten vom iframe an das Elternfenster (`event.data.source === 'arcana-dice'`):

```js
// Bereit
{ source: 'arcana-dice', type: 'arcana:ready', version: '1.1', mode: 'single', die: 'd20',
  poolExpr: '', check: { bonus: 5, target: 15, label: 'Angriff' }, reroll: 'label', exportButton: true, formula: 'W20 +5' }

// Wurf gestartet
{ source: 'arcana-dice', type: 'arcana:start', mode: 'single', die: 'd20', check: {...}, formula: 'W20 +5' }

// Einzelwurf fertig (W20 14 + 5 gegen Ziel 15 → Erfolg)
{ source: 'arcana-dice', type: 'arcana:result', mode: 'single', die: 'd20', label: 'W20',
  value: 14, raw: 14, bonus: 5, total: 19, target: 15, success: true,
  natural20: false, natural1: false, checkLabel: 'Angriff',
  dice: [{ type: 'd20', label: 'W20', value: 14, max: 20 }],
  verdict: 'good', title: 'Sicherer Wurf' }

// Custom-Pool fertig (2W6 + 3 gegen Ziel 10)
{ source: 'arcana-dice', type: 'arcana:result', mode: 'custom',
  raw: 7, bonus: 3, total: 10, target: 10, success: true,
  natural20: false, natural1: false, checkLabel: 'Schaden',
  dice: [{ type: 'd6', label: 'W6', value: 4, max: 6 }, { type: 'd6', label: 'W6', value: 3, max: 6 }],
  verdict: 'ok', title: 'Ordentlicher Wurf',
  poolExpr: '2d6', counts: { d4:0, d6:2, ... } }

// Antwort auf arcana:get-state
{ source: 'arcana-dice', type: 'arcana:state', state: { uiMode: 'single', check: { bonus: 5, target: 15, label: 'Angriff' }, ... } }

// Fehler (z. B. ungültiger Pool, Wurf während eines laufenden Wurfs)
{ source: 'arcana-dice', type: 'arcana:error', message: '...' }

// Ergebnisbild-Export (Antwort auf arcana:export-image)
{ source: 'arcana-dice', type: 'arcana:image', dataUrl: 'data:image/webp;base64,...',
  mime: 'image/webp', format: 'webp', width: 512, height: 512, bytes: 17354,
  filename: 'arcana-angriff-19.webp', cols: 1, rows: 1, cellSize: 512, diceCount: 1, mode: 'single' }
```

**Bedeutung der Ergebnis-Felder:**

| Feld | Bedeutung |
| --- | --- |
| `raw` | Augensumme der Würfel (ohne Bonus) |
| `bonus` | angewandter Bonus (0, wenn keiner gesetzt) |
| `total` | **Endsumme inkl. Bonus** (`raw + bonus`) |
| `target` | Zielwert oder `null` |
| `success` | `true`/`false`, wenn `target` gesetzt ist, sonst `null` (`total >= target`) |
| `natural20` / `natural1` | nur bei genau einem W20: Augenzahl 20 bzw. 1 |
| `value` | nur Einzelmodus: Augenzahl des Würfels (ohne Bonus) |
| `dice` | alle Einzelwürfel `{ type, label, value, max }`; im Cup-Modus zusätzlich `held: true/false` |
| `mode` | `'single'`, `'custom'` oder `'cup'` |
| `sum` | Cup-Modus: Augensumme (identisch zu `raw` ohne Bonus) |
| `values` | Cup-Modus: Werte in Würfelreihenfolge |
| `held` | Cup-Modus: Boolean-Array je Würfel |
| `rolls` / `rollsLeft` / `rollNumber` | Cup-Modus: erlaubte Würfe, verbleibende Würfe, laufende Wurfnummer im Zug |

`event.source === iframe.contentWindow` prüfen, dann funktioniert das auch von `file://` oder zwischen verschiedenen Ursprüngen.

### Widget-Anzeige

- **Obere Leiste:** `label` (oder Formel, falls kein Label) · Formel z. B. `W20 +5` · Ziel-Badge `Ziel 15`.
- **Mittig:** 3D-Tray mit echten Würfeln, Physik und beim Pool Hitbox-Kollisionen. Das Tray wird im Embed kompakt beschnitten, damit die Würfel groß und lesbar bleiben.
- **Untere Leiste:** großer Gesamtwert (`total`), Statuszeile (**Erfolg** / **Fehlschlag** / **Nat 20** / **Nat 1** / **Ergebnis**), Zerlegung (`W20 14 + 5 = 19` bzw. `W6 4 · W6 3 + 3 = 10`) und der eingebaute **Würfeln**-Knopf.
- **Knopf nach dem Wurf:** Standardmäßig bleibt er auf **Würfeln** (kein automatisches „Nochmal“). Mit `reroll: 'Nochmal'` bzw. `reroll: true` (URL `reroll=Nochmal` / `1`) zeigt er **Nochmal**; mit `reroll: false` (URL `reroll=0`) verschwindet er nach dem Ergebnis samt Tastatur-/Drag-Wiederholung – der Host kann weiterhin per `tray.roll()` oder `ArcanaDice.roll()` neu werfen. Ein eigener String wird als Button-Text verwendet.
- Bei neu gesetzter Konfiguration (`setDie`, `setPool`, `setCheck`, Preset-/Pool-Wechsel) springt das Widget zurück auf **Bereit** und der Knopf **Würfeln** ist wieder da.
- **Download-Knopf:** Nach einem Ergebnis erscheint links neben dem Würfeln-Knopf ein kleines Download-Symbol (wenn `exportButton` nicht `false` ist). Ein Klick speichert das Ergebnisbild direkt (siehe unten).

### Bild-Export (nur die Würfel, transparent, komprimiert)

Nach jedem abgeschlossenen Wurf kann das Ergebnis als Bild exportiert werden – **nur die Würfel**, ohne Tray, Hintergrund, Schatten, HUD oder Rahmen, auf transparentem Hintergrund. Die Würfel werden einzeln scharf und mittig gerendert; bei einem Custom-Pool landen sie in einem kompakten Raster (z. B. 2×2, 3×3 oder 4×3).

- **Standard:** WebP, 512 px Kantenlänge (Einzelwürfel 512×512), Qualität `0.86`. Typische Größe: **ca. 15–20 KB** für einen Einzelwürfel, ca. 7 KB für einen 3×W6-Pool – deutlich kleiner als PNG (gleicher Würfel als PNG: ~70–240 KB) und trotzdem scharf.
- **Formate:** `format: 'webp'` (Standard, klein, Alpha-Transparenz) oder `'png'` (verlustfrei, größer). Fällt WebP im Browser aus, wird automatisch PNG verwendet (`format`/`mime` im Ergebnis prüfen).
- **Optionen:** `size` (Ziellänge in px, Standard 512; z. B. 256, 384, 512, 768), `quality` (WebP 0.3–1, Standard 0.86; kleiner = leichter), `download` (`true` speichert direkt als Datei), `filename` (eigener Dateiname; sonst z. B. `arcana-angriff-19.webp`).
- **Raster bei Pools:** 1 Würfel = 1×1; 2 = 2×1; 3–4 = 2×2; 5–9 = 3×…; 10 = 4×3. Pro Feld mindestens 160 px (bei `size=512`), damit auch W100-Zahlen lesbar bleiben; Ausgabegröße kann daher z. B. 640×480 sein. `cols`, `rows`, `cellSize`, `width`, `height` stehen im Ergebnis.
- **Aufruf im Widget / über die API:**
  ```js
  // eingebauter Download-Knopf im Widget: passiert automatisch
  const img = await tray.exportImage({ size: 512, format: 'webp', quality: 0.86, download: true });
  // img = { dataUrl: 'data:image/webp;base64,...', blob, width, height, bytes, mime, format, filename, cols, rows, cellSize, diceCount }
  ```
  Ohne `download` liefert `tray.exportImage()` bzw. `ArcanaDice.exportImage()` die DataURL/Blob für eigene Zwecke (z. B. `<img src={dataUrl}>`, Chat, Discord, Upload). Der eingebaute Widget-Knopf und `download: true` lösen im iframe einen normalen Datei-Download aus (bei eigenen Sandbox-iframes `allow-downloads` erlauben).
- **Events:** Jeder Export feuert `arcana:image` (DOM: `window.addEventListener('arcana:image', …)`) mit `{ dataUrl, mime, format, width, height, bytes, filename, cols, rows, cellSize, diceCount, mode }`. Auf Host-Seiten liefert `tray.exportImage()` genau dieses Objekt als Promise.
- **Abschalten:** `exportButton: false` (URL `export=0`) blendet nur den Widget-Knopf aus; `ArcanaDice.exportImage()` / `tray.exportImage()` bleiben verfügbar. `ArcanaDice.setExportButton(true/false)` schaltet den Knopf zur Laufzeit. Auch auf der Hauptseite gibt es neben dem Ergebnis-Chip einen kleinen Download-Knopf.
- Export ist nur im Leerlauf (`phase === 'idle'`) mit vorhandenem Ergebnis möglich; während eines Wurfs oder ohne Ergebnis wird mit klarer Meldung abgelehnt (`exportImage`-Promise rejected).

---

## 4. Direkte JS-API (gleiche Seite bzw. gleicher Origin)

Im iframe (oder direkt auf der Würfelseite) stehen `window.ArcanaDice` und `window.ArcanaD20` bereit:

```js
ArcanaDice.setDie('d20');
ArcanaDice.setCheck({ bonus: 5, target: 15, label: 'Angriff' });
const result = await ArcanaDice.roll();
// result = { mode:'single', raw: 14, bonus: 5, total: 19, target: 15, success: true, ... }

ArcanaDice.setPool('2d6');
ArcanaDice.setCheck({ bonus: 3, target: null, label: 'Schaden' });
const dmg = await ArcanaDice.roll();          // { raw, bonus, total, dice: [...] }
```

Weitere Methoden: `setMode`, `setBonus`, `setTarget`, `setLabel`, `setReroll`, `setExportButton`, `exportImage`, `addDie`, `removeDie`, `setCup`, `toggleHold`, `setHeld`, `newTurn`, `getCupState`, `clear`, `setSound`, `getState`, `on(name, fn)`, `off(name, fn)`. Events: `ready`, `start`, `result`, `state`, `image`, `error` – jeweils auch als DOM-Event `arcana:result` / `arcana:image` usw. auf `window`.

`ArcanaDice.roll(...)` lehnt ab, solange noch ein Wurf läuft (`busy`). Reihenfolge: `start` → (nach Physik-Settle) → `result`.

`window.ArcanaD20` bleibt als Debug-/Test-Schnittstelle erhalten (`getState()`, `selectDie()`, `autoThrow()`, `setMode()`, `setPool()`, `setCheck()`, `screenCenter()`, …).

---

## 5. Becher-/Kniffel-Modus (`mode: 'cup'`)

Ein additiver Modus neben `single` und `custom`: Die Würfel werden im sichtbaren, außen **opaken** dunkel-burgunder/goldenen 3D-Becher geschüttelt, anschließend **mit viel Schwung** ausgekippt und landen mit der bestehenden `DieBody`-/`PoolSystem`-Physik auf der Matte. In allen Nicht-Embed-Viewports (Desktop, Tablet, Smartphone) liegen Becher und Ablage als Dock-Zeile **über** dem Tray; das Embed behält das 3-Zonen-Layout (Becher links, Tray mittig, Ablage rechts). Der Becher parkt im Leerlauf oben links im Dock und kehrt nach jedem Wurf dorthin zurück; beim Schütteln (Drag/auto) darf er über das Tray bewegt werden. Die Würfel sind nur durch die offene Becheröffnung sichtbar (Kamera schaut schräg von oben hinein). Gehaltene Würfel werden per Klick/API sichtbar auf eine **Ablage außerhalb der Spielfläche** bewegt (bis 10 Würfel, eigene Bank mit Goldrahmen); ein erneuter Klick holt sie in den Becher zurück, `newTurn()` holt alle zurück und `roll()` lässt Ablage-Würfel unberührt. Die Ablage hat genau einen Platz pro Würfel im aktuellen Pool, ordnet bis 5 Würfel in einer Reihe und ab 6 Würfeln in zwei Reihen (5 + Rest) an und richtet die Zellgröße am größten tatsächlich enthaltenen Würfeltyp aus; Rahmen, Pad und Kamera-Fit wachsen bzw. schrumpfen mit. Der Becher kann per Maus/Touch gegriffen und hin- und herbewegt werden; die echten Würfel-Meshes fliegen dabei sichtbar im Becher (leichte MVP-Innenphysik in `src/core/CupInterior.js`: Kegelgrenzen, Gravitation, Wand-/Bodenabprall, Dämpfung – kein voller Starrkörper). Ausgekippt wird erst beim Loslassen des Zeigers (`pointerup`/`pointercancel`) bzw. bei explizitem `releaseManualShake()`; solange der Zeiger gedrückt bleibt, bleibt der Becher in der Hand (auch bei Bewegungspause). Kamera/Ausschnitt berücksichtigen Dock + Tray in allen Größen.

**Schnellstart (Embed):**

```html
<div id="dice"></div>
<script src="arcana-dice/dice-embed.js"></script>
<script>
  const cup = ArcanaDiceEmbed.mount('#dice', {
    mode: 'cup',
    dice: '5d6',          // Pool-Spec: '5d6', '3d6+2d8', ['d6','d6'], { d6: 5 }
    rolls: 3,             // erlaubte Würfe pro Zug: 1..10 (Standard 3)
    label: 'Kniffel',
    width: '360px',
    height: '300px',
    onResult: (r) => {
      // r = { mode:'cup', raw, sum, bonus, total, target, success,
      //       dice:[{ type, label, value, max, held }], values, held,
      //       rolls, rollsLeft, rollNumber, ... }
      console.log(r.values, r.held, r.rollsLeft, r.dice);
    }
  });

  // Host-steuerung (z. B. Kniffel-Spielerzug):
  // cup.setCup({ dice: '5d6', rolls: 3 });  // Konfiguration setzen, wechselt in den Cup-Modus
  // cup.toggleHold(1);                      // Würfel 1 halten / wieder freigeben
  // cup.setHeld([0, 2]);                    // oder Indizes / Boolean-Array setzen
  // cup.roll();                             // schütteln; hält gehaltene Würfel fest
  // cup.newTurn();                          // rollsLeft = rolls, Halten aufheben, kein Wurf
</script>
```

**Direkte URL:**

```text
index.html?embed=1&mode=cup&dice=5d6&rolls=3
index.html?mode=cup&pool=3d6%2B2d8&rolls=4&autoroll=1
```

**Ablauf & Verhalten:**

- **Becher schütteln per Drag:** Im Cup-Modus den Becher mit Maus/Touch anfassen und hin- und herbewegen. Der Becher folgt dem Zeiger, die echten Würfel-Meshes fliegen sichtbar durch die offene Öffnung im opaken Becher (MVP-Innenphysik: Kegelgrenzen, Gravitation, Wand-/Bodenabprall, Dämpfung, `src/core/CupInterior.js`). Erst das Loslassen (`pointerup`/`pointercancel`) beendet das Schütteln und kippt die Würfel auf die Matte; solange der Zeiger gedrückt ist, bleibt der Becher in der Hand, auch wenn die Bewegung ruht. Die Intensität folgt der Drag-Geschwindigkeit, der Becher kehrt danach an seinen Platz im Dock oben links (bzw. im Embed links außen) zurück. Die Becher-Hitfläche ist separat und kollidiert nicht mit dem bestehenden Würfel-Drag in Single/Custom.
- **Dock über dem Tray (alle Nicht-Embed-Viewports):** Über dem Tray liegt eine Dock-Zeile mit kompaktem Becher oben links und der dynamischen Ablage oben rechts (ein Platz pro Pool-Würfel, bis 5 in einer Reihe, ab 6 in zwei Reihen); das Tray nutzt darunter die verfügbare Breite. Der Kamera-Fit (`CupBench.mobileStageFit`) nutzt ein asymmetrisches orthografisches Frustum (Dock oben, Tray unten), hält die Viewport-Proportion exakt ein (keine Stauchung/Verzerrung) und passt sich an Poolanzahl/-typ sowie die Ablage-Skalierung an: Desktop/Landscape `1.05`, schmales Hochformat ≤ 560 px `0.90`. Auf schmalen Hochformat-Smartphones steht die Hinweis-Pille unter der Bühne („TIPPEN“ statt „Klick“). Der Embed-Modus (`embed=1`, 360×260) behält das 3-Zonen-Layout (Becher links · Tray Mitte · Ablage rechts, Ablage-Skalierung `0.90`) mit dynamischer rechter Ablage.
- **Settle-Pop:** Sobald die geworfenen Matte-Würfel nach Physik/Abwurf zur Ruhe gekommen sind (auch nach Drag-Würfen), vergrößern sie sich einmalig kurz und dezent um ca. 12 % (ca. 200 ms hoch, ca. 260 ms zurück, leichte Staffelung) und kehren exakt auf den normalen Tray-Faktor `0.75` zurück. Der Effekt ist reine Präsentation (Physik/Kollisionen bleiben unverändert), betrifft nur Würfel auf der Matte (nicht Ablage-/Becherwürfel) und ist bei `prefers-reduced-motion` vollständig deaktiviert.
- **Kräftiger Auswurf & Richtung:** `src/core/CupPour.js` berechnet das Wurfprofil. Beim manuellen Schütteln zeigt der Auswurf in die **letzte Drag-Geschwindigkeitsrichtung**; die Stärke hängt von der erreichten Schwinggeschwindigkeit ab (bis zu sehr kräftigem, hoch angesetztem Maximum mit viel Spin, Höhe und Bandenladung). Beim automatischen Schütteln (`roll()`/Button) wird eine kräftige Standardrichtung (Becher-Ausrichtung zum Tray) verwendet. Die bestehende `DieBody`-/`PoolSystem`-Physik inklusive Banden, Matte und Ruhelage bleibt die Wahrheit; Würfel bleiben im Tray.
- **Becher-Parkplatz im Dock:** In allen Nicht-Embed-Viewports steht der Becher im Leerlauf oben links im Dock über dem Tray (`CupBench.mobileDock`), die dynamische Ablage oben rechts daneben. Beim Schütteln darf er über das Tray bewegt werden; nach dem Auskippen kehrt er automatisch in den Dock zurück. Im Embed bleibt der Becher links außen neben dem Tray (`CupBench.cupParking`).
- **Ablage außerhalb der Matte:** Klick/Tap auf einen Würfel nach dem Wurf (oder `toggleHold`/`setHeld`) legt ihn sichtbar auf die Bank rechts außerhalb des Tray-Rahmens (`src/core/CupBench.js`, bis 10 Würfel, im Embed sichtbar). Die Ablage hat genau einen Platz pro Würfel im Pool (kein festes 5×2-Raster mit leeren Extras), ordnet bis 5 Würfel in einer Reihe und ab 6 in zwei Reihen (5 + Rest) an und nutzt als Zellgröße den größten Würfeltyp im Pool (gemessene Footprints, W100 als Worst Case). Die Ablage-Würfel sind **größer als die Tray-Würfel** (Standard ca. Faktor `1.05`, im Embed `0.90`, nie unter dem Tray-Faktor `0.75`) und werden beim Wechsel sichtbar auf die Zielgröße skaliert; Bank/Pad wachsen mit, sodass alle Pool-Würfel ohne Überlappung und ohne Überstand vollständig in der Ablage liegen. Der Wert bleibt lesbar; der Würfel ist nicht mehr Teil der Tray-Physik und bleibt beim nächsten `roll()` auf der Ablage. Erneuter Klick auf den abgelegten Würfel (oder API-Freigabe) bewegt ihn zurück in den Becher; `newTurn()` holt alle Würfel in den Becher und leert die Ablage. Die frühere Ring-Markierung auf der Matte entfällt. Kamera/Ausschnitt reservieren Platz für Tray + dynamische Ablage (das Tray wird im Cup-Modus ggf. etwas kleiner).
- **Initial & `newTurn()`:** Die Würfel liegen sichtbar **im Becher**, nicht als Startwerte auf der Matte. Erst nach dem Schütteln/Auskippen stehen Werte auf der Matte; nach einem Wurf zeigt die Statuszeile Summe/verbleibende Würfe, und der Becher steht wieder als Aufnahme bereit.
- `roll()` / Schütteln wirft nur **nicht gehaltene** Würfel neu (`held=false`); gehaltene/abgelegte behalten Typ und Wert. `rollsLeft` sinkt um 1, `rollNumber` steigt um 1. Bei `rollsLeft === 0` wird sauber abgelehnt (Promise rejected; Button deaktiviert mit Hinweis „Neuer Zug nötig“).
- `toggleHold(index)` / `setHeld(indices|bools)` sind nach einem Wurf und nur im Leerlauf erlaubt (während Schüttel-/Wurf-Animation gesperrt). Klick/Tap auf einen Würfel im 3D-Tray legt ihn auf die Ablage; Klick/Tap auf einen abgelegten Würfel holt ihn in den Becher zurück.
- `newTurn()` setzt `rollsLeft = rolls`, `rollNumber = 0`, hebt alle Halte-Flags auf, holt alle Würfel in den Becher und wirft **nicht**.
- `setCup({ dice?, rolls? })` validiert atomar (`rolls` ganze Zahl 1–10, Pool über bestehende Pool-Spec, max. 10 Würfel, mind. 1 Würfel), setzt die Konfiguration zurück und wechselt in den Cup-Modus.
- In `ArcanaDice.getState()` bzw. `ArcanaDice.getCupState()` steht additiv `cup: { rolls, rollsLeft, rollNumber, dice:[{type,value,held}], held:[...], pool, poolExpr, rolling, lastResult }` bereit; `getState()` enthält weiterhin alle bisherigen Felder.
- `postMessage`: `arcana:set-cup` `{ dice?, rolls? }`, `arcana:hold` `{ index? }` oder `{ held: [...] }`, `arcana:new-turn`; `arcana:roll`, `arcana:get-state`, `arcana:set-check` usw. funktionieren auch im Cup-Modus.
- Das erweiterte `result`-Event enthält zusätzlich zu den bestehenden Feldern (`raw`, `bonus`, `total`, `target`, `success`, `dice` …) die Cup-Felder `mode: 'cup'`, `sum`, `values`, `held`, `rolls`, `rollsLeft`, `rollNumber`; `dice` enthält alle Würfel inklusive `held`.

**Ergebnisbeispiel (Auszug):**

```js
{
  mode: 'cup',
  raw: 18, sum: 18, bonus: 2, total: 20, target: 15, success: true,
  natural20: false, natural1: false, checkLabel: 'Probe',
  dice: [
    { type: 'd6', label: 'W6', value: 4, max: 6, held: true },
    { type: 'd6', label: 'W6', value: 6, max: 6, held: false }
    // … alle Würfel in fester Pool-Reihenfolge
  ],
  values: [4, 6], held: [true, false],
  rolls: 3, rollsLeft: 2, rollNumber: 1,
  verdict: 'ok', title: 'Ordentlicher Pool', counts: { d6: 5 }, poolExpr: '5d6'
}
```

Die DOM-freie Zustandslogik liegt in `src/core/CupState.js`, das dynamische Ablage-/Becher-/Dock-Layout in `src/core/CupBench.js`, das Auskipp-Profil in `src/core/CupPour.js`, die Becher-Innenphysik in `src/core/CupInterior.js` und der Settle-Pop-Faktor in `src/core/SettlePop.js`; testbar per `node --test tests/cup-mode.test.cjs tests/cup-interior.test.cjs tests/cup-bench.test.cjs tests/cup-pour.test.cjs tests/cup-tray.test.cjs tests/cup-mobile-layout.test.cjs tests/settle-pop.test.cjs`. Im Cup-Modus werden die **Tray-Würfel auf der Matte** auf 75 % skaliert (`Rules.CUP_TRAY_DIE_SCALE`); Geometrie, `R`, Inradius, `hitR`, Kollisionskugeln und Rest-Lage werden gemeinsam mitskaliert, damit sie korrekt auf der Matte liegen, an den Banden abprallen und nicht ineinander clippen. Single-/Custom-Würfel bleiben unverändert. Die Würfel **im Becher** behalten ihre bisherige Größe (`CupInterior.DIE_SCALE`, Kollisionsradius aus dem unskalierten Asset-Radius); ihre Kollisionsgrenzen nutzen den vollen sichtbaren Mesh-Radius inklusive Sicherheitsmarge, sodass rotierte Würfel weder durch Wand/Boden noch über die Öffnung ragen. Die Innenphysik ist bewusst eine leichte Partikel-/Kugel-Approximation (kein Starrkörper, keine vollständige Würfel-gegen-Würfel-Innenkollision), reicht aber für sichtbar fliegende Würfel im Becher.

---

## 6. Custom-Pool & Physik

- Pool-Größe: 1–10 Würfel, frei mischbar aus W4, W6, W8, W10, W12, W20, W100.
- Jeder Würfel bleibt ein echter Starrkörper mit Tisch- und Bandkontakten, Tumble und Settle auf der obersten Fläche.
- **Hitboxen:** Jeder Würfel hat eine Kugel-Hitbox aus seinem typischen horizontalen Fußabdruck. Bei Überlappung werden Positionen getrennt, Impulse (Restitution 0.62 bei harten Treffern), Tangentialreibung und Chaos-Spin übertragen. Ein schlafender Würfel wird von einem Treffer aufgeweckt und rollt weiter.
- **Alle auf einmal:** Der goldene Button (bzw. Leertaste/R) schleudert alle Pool-Würfel im selben Moment in Richtung Tray-Mitte, sodass sie in der Luft und auf der Matte zusammenprallen, auseinanderstieben und an den Bändern abprallen.
- **Einzeln schleudern:** Jeder Würfel kann gegriffen, gezogen, umkreist und losgelassen werden. Trifft er andere, fliegen diese mit. Nach dem Settle werden alle aktuellen Oberseiten als Pool-Ergebnis gebucht (plus Bonus/Ziel, falls konfiguriert).
- **Bande aufladen:** Die Bande ist jetzt ein echter Bumper. Je härter ein Würfel auftrifft, desto höher die Restitution: sanfte Treffer ~0,7, harte Treffer über 1,0 (bis 1,2 mit voller Aufladung) – ein harter Wurf kommt also schneller zurück, als er ankam. Die Aufladung (`railCharge`) kommt aus dem Whirl-Spin beim Loslassen (mehr Kreisen = mehr Ladung) und wird bei jedem harten Bandentreffer durch Aufprallwucht + Eigendspin nachgeladen; sie steigert Abprall und Extra-Spin des nächsten Treffers und klingt im Flug langsam ab. Harte Bandentreffer leuchten weiter an der Bande und erzeugen mehr Chaos-Spin. Geschwindigkeits- und Spin-Caps (23 horizontal, 11 vertikal, 24 rad/s) verhindern Ausreißer; alle bisherigen Ruhe-/Settle-Tests bleiben grün.
- **Ganzen Pool werfen:** Im Custom-Modus greift ein Drag auf der leeren Matte den **ganzen Pool** auf einmal – wie einen einzelnen Würfel: Alle Würfel heben gemeinsam ab, werden dabei so nah wie möglich zu einem kompakten Haufen zusammengeführt (dichteste Kreis-Packung mit etwas Luft) und drehen sich sofort in der Hand. Ziehen und Kreisen lädt die Gruppe auf (HUD-Tempo ×3.2), ein Leuchtring zeigt die Gruppe, der Pfeil die Wurfrichtung. Beim Loslassen fliegen alle im selben Moment in Wurfrichtung mit verteiltem Eigendreh, kollidieren, prallen an den Bändern ab und werden als ein Pool-Wurf gebucht. Positionen werden an die Bande geklemmt. Einzelne Würfel lassen sich weiterhin direkt greifen, ziehen, kreisen und schleudern.
- **Klassische Zahlenanordnung:** W6 rechtshändig (Gegenseiten 7), W8 mit Gegenseiten 9 und ausgewogenen Ecksummen (10/16/18/18/20/26), W10 mit ungeraden Zahlen am einen und geraden am anderen Pol (Gegenseiten 11), W12 mit Gegenseiten 13 und 1 umgeben von 4-6-5-10-2, W20 mit Gegenseiten 21, 20 umgeben von 2/14/8 und der Standard-Ringfolge 2-18-4-14-6-16-8-10-12.
- **Eigendspin in der Hand:** Beim Greifen beginnt der Würfel sofort, für sich allein zu rotieren (zufällige, leicht gekippte Achse, ca. 4–5 rad/s). Ziehen und Kreisen beschleunigen den Eigendspin (bis ~24 rad/s, HUD-Tempo ×3.2). Beim Loslassen geht die Drehung als Drehimpuls in den Flug über – der Wurf startet also schon mit Schwung.
- **Wertung im Vollmodus (neutral, ohne offizielle Lizenzregeln):** „Perfekter Pool“ (alle Maximum), „Fantastischer Wurf“ (reiner W6-Pool mit mindestens zwei Sechsen), „Starker Pool“, „Ordentlicher Pool“, „Knapper Pool“, „Patzer-Pool“ (zu viele Einsen), „Totalausfall“ (nur Einsen). Im Embed-Widget zählt bei gesetztem Ziel der Vergleich `total >= target`.
- Der W100 ist ein eigener angenäherter 100-Flächen-Konvexkörper (52 Ecken, 100 Dreiecksflächen, 1–100), kein Nachbau des patentierten Zocchihedron.
- Fairer Zufall: Es gibt keine Anti-Wiederholungs-Sperre; gleiche Zahlen direkt nacheinander sind normaler Zufall.

---

## 7. Dateien

| Datei | Zweck |
| --- | --- |
| `index.html`, `styles.css`, `three.min.js` | der Würfeltisch selbst (Vollmodus + kompakter Embed-Widget-Modus, offline) |
| `src/` | OOP-Klassen (klassische Scripts, kein Build): `core/` Regeln/State/Events, `dice/` Geometrie & Atlas, `physics/` Starrkörper, `scene/` Tray/Pool/Drag/Export, `ui/` Views & Audio, `app/` Session/Bridge/Bootstrap |
| `dice-embed.js` | optionaler Einbindungs-Helfer für andere Seiten |
| `beispiel-einbindung.html` | fremde Beispielseite mit kompaktem D&D-Widget, Presets, Umschalter für „Würfeln“ / „Nochmal“ / „Kein Knopf“, Bild-Export per Widget-Knopf und API, Konfigurations-Snippet und Event-Log |
| `EINBAU.md` | diese Doku |
