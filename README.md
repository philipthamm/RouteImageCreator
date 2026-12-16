# RouteImageCreator

Statischer Editor für Reisekarten im Fotobuch. Zeichne freie Routen und Stopps über OpenStreetMap-Karten und exportiere den gewählten Druckausschnitt als PNG.

[Editor öffnen](https://philipthamm.github.io/RouteImageCreator/)

## Bedienung

1. Papierformat, Ausrichtung, Auflösung und Kartenstil wählen.
2. Die Karte unter dem Druckrahmen verschieben und zoomen.
3. Im Werkzeug **Zeichnen** die Route mit gedrücktem Zeiger skizzieren. Jeder Strich wird als eigener Abschnitt gespeichert.
4. Mit **Stopp** Marker setzen, durch Ziehen verschieben und ausgewählte Marker löschen. Die Werkzeugleiste bietet Rückgängig und Wiederholen.
5. Mit **PNG exportieren** den Druckausschnitt herunterladen. **Projektdatei** speichert alle Einstellungen und Koordinaten als JSON. **Öffnen** lädt die Datei. Der Browser speichert das aktuelle Projekt zusätzlich lokal.

## Entwicklung

Voraussetzungen sind Node.js 24, npm und ein Browser mit WebGL 2.

```sh
npm ci
npm run dev
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

Der Browser-Test verwendet lokale Kartenfixtures. Ein zusätzlicher Test überprüft den öffentlichen OpenFreeMap-Dienst und vergleicht seine Druckvorschau mit dem PNG.

```sh
ROUTE_TEST_LIVE=1 npm run test:e2e -g 'real OpenFreeMap'
```

GitHub Actions prüft Pull Requests mit Vitest, einem Produktionsbuild und Playwright. Erfolgreich geprüfte, veröffentlichte Pull Requests aus dem eigenen Repository werden per Squash in `main` übernommen. GitHub Pages veröffentlicht den geprüften Build aus `main`. Für andere statische Hostings genügt der Inhalt von `dist/`.

## Druckexport

MapLibre rendert den Kartenausschnitt mit derselben logischen Kamerafläche wie die Vorschau und mit der für den Druck erforderlichen Pixelzahl. Das PNG enthält die Karte, Routen, Stopps, Quellenangaben und die DPI-Metadaten. A4 quer ergibt 3508 × 2480 Pixel bei 300 dpi und 7016 × 4961 Pixel bei 600 dpi.

Benutzerdefinierte Seitenlängen liegen zwischen 10 und 1000 mm. Das tatsächliche Exportlimit hängt von GPU, Browser und Auflösung ab. Der Editor begrenzt zudem den Renderpuffer auf 72 Megapixel und meldet das Überschreiten der Grenzen. JPEG und eine topografische Ansicht sind optionale Erweiterungen.

## Kartendaten und Lizenz

Der Anwendungscode steht unter der MIT-Lizenz. Der Produktionsbuild enthält die Lizenzhinweise der gebündelten Abhängigkeiten in `THIRD_PARTY_LICENSES.txt`. [MIT-Lizenz](LICENSE)

Die Kartenstile Positron, Liberty und Bright kommen aus [OpenFreeMap Styles](https://github.com/hyperknot/openfreemap-styles). Stile, Kartenkacheln und Kartenbeschriftungen werden beim Anzeigen und Rendern über den öffentlichen [OpenFreeMap-Dienst](https://openfreemap.org/tos/) geladen. Projektdaten und Bildexport bleiben im Browser.

Die Karte enthält Daten von © OpenStreetMap-Mitwirkenden (ODbL), bereitgestellt über OpenMapTiles und OpenFreeMap. Der Editor zeigt die Quellen auf der Seite und im PNG. [OpenStreetMap-Lizenz und Quellenangaben](https://www.openstreetmap.org/copyright)
