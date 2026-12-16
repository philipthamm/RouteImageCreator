# Reisekarten-Editor – Implementierungsplan

## 1. Ziel

Eine schlanke Web-App zur Erstellung hochauflösender Reisekarten für Fotobücher. Der Benutzer legt ein Druckformat und einen Kartenausschnitt fest, zeichnet eine ungefähre Reiseroute freihändig auf der Karte, markiert bei Bedarf einzelne Stopps und exportiert das gestaltete Kartenbild.

Die Route dient ausschließlich der visuellen Darstellung. Sie muss weder Straßen folgen noch geografisch exakt abgefahren werden. Auch Flug-, Schiffs- und Wanderrouten sollen möglich sein.

Die Anwendung soll ohne eigenes Backend, Benutzerkonto oder kostenpflichtige Karten-API auskommen und als statische Website (z. B. GitHub Pages) betrieben werden können.

## 2. Bedienkonzept

Ein einziger Editor mit durchgehend sichtbarer Karte. Keine mehrseitigen Assistenten, keine überflüssigen Überschriften, Erklärtexte oder dekorativen Elemente. Kompakte Werkzeugleiste und eine übersichtliche Einstellungsleiste. Die Karte steht im Mittelpunkt.

Empfohlener Ablauf:

1. Druckformat und Ausrichtung wählen.
2. Karte verschieben und zoomen, bis der gewünschte Ausschnitt im Auswahlrahmen liegt.
3. Kartenstil auswählen.
4. Route freihändig zeichnen und Stopps markieren.
5. Darstellung der Route und der Stopps anpassen.
6. Bild exportieren oder Projekt speichern.

Alle Einstellungen bleiben jederzeit änderbar. Ein Wechsel des Formats, des Kartenstils oder des Kartenausschnitts darf die gezeichnete Route nicht löschen oder verzerren.

## 3. Funktionale Anforderungen

### 3.1 Druckformat und Kartenausschnitt

Das Ausgabeformat muss vor der Auswahl des Kartenausschnitts festgelegt werden können. Der Auswahlrahmen entspricht jederzeit dem Seitenverhältnis des gewählten Druckformats.

Unterstützte Formate:

| Format | Abmessungen (Hochformat) | Pixel bei 300 dpi |
| --- | --- | --- |
| DIN A5 | 148 × 210 mm | 1748 × 2480 |
| DIN A4 | 210 × 297 mm | 2480 × 3508 |
| DIN A3 | 297 × 420 mm | 3508 × 4961 |
| Quadratisch | 300 × 300 mm (Vorgabe) | 3543 × 3543 |
| Benutzerdefiniert | Breite und Höhe in mm | Automatisch berechnet |

- Hoch- und Querformat für nicht quadratische Formate.
- Standardvorschlag: DIN A4, Querformat, 300 dpi.
- Fester, zentrierter Auswahlrahmen mit abgedunkeltem Kartenbereich außerhalb des Rahmens.
- Die Karte kann unter dem Rahmen frei verschoben und gezoomt werden.
- Der Rahmen passt sich an Fenstergröße und gewähltes Seitenverhältnis an.
- Abmessungen in mm und resultierende Pixelauflösung anzeigen.
- Nur der Inhalt innerhalb des Rahmens wird exportiert (WYSIWYG).
- Formatänderungen sind auch nach dem Zeichnen möglich; die Route bleibt geografisch unverändert.

### 3.2 Karte

- Interaktive vektorbasierte Karte auf Basis von OpenStreetMap-Daten.
- Verschieben, Zoomen und übliche Kartenbedienung.
- Für die erste Version eine zweidimensionale, nach Norden ausgerichtete Karte ohne Neigung verwenden, um Auswahl und Export einfach und reproduzierbar zu halten.
- Mehrere Kartenstile anbieten, zunächst verfügbare OpenFreeMap-Stile, beispielsweise Liberty, Positron und Bright.
- Minimalistische und kontrastarme Stile sollen sich besonders gut für Fotobücher eignen.
- Eine topografische Ansicht mit Gelände/Höhenlinien ist optional, sofern eine geeignete freie Datenquelle mit kompatiblen Nutzungsbedingungen und Exportmöglichkeiten verfügbar ist. Keine kostenpflichtige API als Voraussetzung.
- Beim Stilwechsel bleiben Route und Stopps erhalten.
- Erforderliche Quellen- und Lizenzangaben sowohl in der Anwendung als auch lesbar im exportierten Bild darstellen. Vor Implementierung die aktuellen Bedingungen der verwendeten Karten-, Stil- und Tile-Dienste prüfen.

### 3.3 Routen zeichnen und bearbeiten

- Werkzeugmodi: Karte verschieben, Route zeichnen, Stopp setzen.
- Im Zeichenmodus zeichnet der Benutzer mit gedrückter linker Maustaste eine beliebige Route. Währenddessen ist das Verschieben der Karte deaktiviert.
- Die Mauspositionen werden in geografische Koordinaten umgerechnet und gespeichert.
- Die Darstellung folgt nicht automatisch dem Straßennetz; keine Routing-API und kein Map Matching.
- Die Route kann als ein oder mehrere zusammenhängende Abschnitte gezeichnet werden; getrennte Abschnitte nicht unbeabsichtigt durch gerade Linien verbinden.
- Unnötig dicht erfasste Koordinaten reduzieren und die Linie behutsam glätten, ohne markante Richtungswechsel zu verlieren.
- Routenpunkte entlang der projizierten Linie mit gleichmäßigen visuellen Abständen darstellen. Die Mausgeschwindigkeit darf die Punktverteilung nicht beeinflussen.
- Zeichnung sofort in der Karte anzeigen.
- Undo/Redo für Bearbeitungsschritte (mindestens Zeichnen, Stopps und Löschen).
- Route löschen und neu zeichnen können.

### 3.4 Stopps

- Stopps durch Klick auf die Karte unabhängig von der gezeichneten Route setzen.
- Stopps als größere Markierungen darstellen, die sich von den normalen Routenpunkten unterscheiden.
- Stopps auswählen, verschieben und löschen können.
- Optionale Nummerierung in der Reihenfolge der Erstellung.
- Stopps müssen nicht auf Straßen oder direkt auf der Route liegen.

### 3.5 Gestaltung

Routenstil unabhängig von der gespeicherten Geometrie verwalten. Änderungen werden sofort in der Kartenansicht sichtbar.

Routeneinstellungen:

- Farbe (Farbauswahl und wenige sinnvolle Presets).
- Stil: gepunktet, gestrichelt oder durchgezogene Linie.
- Punktgröße bzw. Linienbreite.
- Punkt- bzw. Strichabstand.
- Deckkraft.

Stoppeinstellungen:

- Farbe und Größe.
- Optionaler kontrastierender Rand.
- Nummerierung ein-/ausblenden.

Die Standardgestaltung soll eine gut erkennbare, gepunktete Route auf einer zurückhaltenden Karte ergeben. Die visuelle Größe und Abstände der Symbole werden relativ zur Ausgabe bzw. zu einer festen logischen Entwurfsfläche definiert, damit sie bei unterschiedlichen Exportauflösungen proportional gleich aussehen.

### 3.6 Bildexport

- PNG als primäres, verlustfreies Exportformat.
- JPEG optional als weiteres Format.
- Auflösung: standardmäßig 300 dpi, optional 600 dpi.
- Pixelmaße pro Achse berechnen: `round(mm / 25.4 * dpi)`.
- Das Ergebnis enthält ausschließlich den gewählten Kartenausschnitt inklusive Route, Stopps und notwendiger Quellenangaben. Keine Werkzeugleisten, Bedienelemente, Auswahlrahmen oder abgedunkelten Bereiche.
- Kein bloßes Hochskalieren eines Screenshots der Browseransicht. Karte und Overlays müssen in der gewünschten Zielauflösung neu gerendert werden.
- Beim Export muss der geografische Ausschnitt exakt erhalten bleiben. Kartenbeschriftungen, Linienbreiten, Punktabstände und Marker sollen der Vorschau proportional entsprechen.
- Bei einer Ausgabe mit 600 dpi gegenüber 300 dpi sollen sich Pixelauflösung und Details erhöhen, nicht der dargestellte geografische Ausschnitt.
- Vor dem Auslesen warten, bis Stil, Kartenkacheln, Symbole, Schriften und Overlays geladen bzw. gerendert sind.
- Exportauflösung und tatsächliche DPI-Metadaten unterscheiden: DPI-Metadaten nach Möglichkeit explizit schreiben (PNG pHYs bzw. JPEG JFIF/EXIF). Die Pixelabmessungen sind für die Druckqualität maßgeblich; die Browser-Standardkodierung allein garantiert keine 300-dpi-Metadaten.
- WebGL-Textur-, Renderbuffer-, Canvas- und Speichergrenzen zur Laufzeit berücksichtigen. Falls eine Auflösung nicht unterstützt wird, eine verständliche Meldung ausgeben; segmentweiser Export ist eine mögliche spätere Erweiterung.
- Fehler durch fehlende Kartenkacheln, CORS oder WebGL-Kontextverlust sichtbar melden; keine unvollständigen Bilder stillschweigend exportieren.
- Dateiname sinnvoll vorbelegen, beispielsweise `reisekarte-a4-300dpi.png`.

### 3.7 Projekte speichern und laden

- Automatisches lokales Speichern des aktuellen Projekts im Browser (LocalStorage, bei Bedarf IndexedDB).
- Projekt als JSON-Datei exportieren und importieren.
- Speichern von Format, Ausrichtung, DPI, Kartenausschnitt, Kartenstil, Routengeometrie, Stopps und allen Darstellungsparametern.
- Versionsfeld für das Dateiformat vorsehen; importierte Daten validieren.
- Keine Bild- oder Kartenkacheldaten in die Projektdatei einbetten.
- Keine Cloud-Synchronisation oder Benutzerkonten.

## 4. Technologiestack

| Bereich | Vorschlag |
| --- | --- |
| Sprache | TypeScript |
| Frontend | React + Vite |
| Styling | Tailwind CSS |
| Kartenrenderer | MapLibre GL JS |
| Kartendaten und initiale Stile | OpenFreeMap / OpenStreetMap |
| Geometrie | GeoJSON, eigene einfache Algorithmen; Turf.js nur bei Bedarf |
| Export | MapLibre/WebGL + Canvas, bei Bedarf separater Export-Renderer |
| Speicherung | LocalStorage und versioniertes JSON |
| Tests | Vitest, Playwright |
| Deployment | Statischer Vite-Build auf GitHub Pages |

Referenzen (aktuelle API und Nutzungsbedingungen bei der Umsetzung prüfen):

- https://openfreemap.org/
- https://maplibre.org/maplibre-gl-js/docs/
- https://www.openstreetmap.org/copyright
- https://www.openstreetmap.org/about/attribution

Keine Google-Maps-API, keine Routing-API, kein eigener Tile-Server für die erste Version. OpenStreetMap-Daten sind frei lizenziert, aber konkrete Tile-Dienste können eigene Betriebs- und Nutzungsbedingungen haben. Insbesondere nicht auf die öffentlichen Standard-Rastertiles von OpenStreetMap als unbeschränkten Druck-/Exportdienst ausweichen. OpenFreeMap ist ein externer Dienst; kostenlose Nutzung bedeutet keine garantierte Verfügbarkeit. Bei Bedarf später alternative oder selbst gehostete Quellen ermöglichen.

## 5. Architektur und Datenmodell

Die Projektinformationen sollen unabhängig vom Kartenrenderer und vom aktuellen Browserfenster gespeichert werden. Bildschirmkoordinaten sind temporäre Eingabe- und Renderdaten, keine dauerhaften Routenkoordinaten.

Vorgeschlagene Module:

- `MapView`: MapLibre-Integration, Kamera, Kartenstile und Karteninteraktion.
- `PrintFrame`: Auswahlrahmen, Papierformat und Berechnung des exakten Exportausschnitts.
- `RouteEditor`: Pointer-Eingaben, Zeichnen, Geometrieverarbeitung und Bearbeitungsoperationen.
- `RouteRenderer`: Darstellung der Routen und Stopps, gleichmäßige Punktverteilung.
- `StylePanel`: Kompakte Einstellungen für Format, Kartenstil, Route und Stopps.
- `ProjectStore`: Zustand, Undo/Redo, Autosave und JSON-Serialisierung.
- `ExportService`: hochauflösendes Rendering, Attribution, Bildkodierung und Download.

Beispiel für ein versioniertes Datenmodell (konzeptionell):

```ts
type LngLat = [longitude: number, latitude: number];
type RoutePattern = 'dots' | 'dashes' | 'solid';

interface Project {
  version: 1;
  paper: {
    preset: 'A3' | 'A4' | 'A5' | 'square' | 'custom';
    widthMm: number;
    heightMm: number;
    dpi: 300 | 600;
  };
  map: {
    styleId: string;
    center: LngLat;
    // Geografischer Ausschnitt bzw. äquivalenter normierter Kamerazustand.
    // Muss unabhängig von der Bildschirmgröße rekonstruierbar sein.
    extent: { west: number; south: number; east: number; north: number };
  };
  routes: {
    id: string;
    coordinates: LngLat[];
  }[];
  stops: {
    id: string;
    coordinate: LngLat;
  }[];
  routeStyle: {
    color: string;
    pattern: RoutePattern;
    size: number;
    spacing: number;
    opacity: number;
  };
  stopStyle: {
    color: string;
    size: number;
    outline: boolean;
    numbered: boolean;
  };
}
```

Das konkrete Datenmodell kann während der Umsetzung angepasst werden. Eine eindeutige Quelle für die Kamera-/Ausschnittdaten definieren; redundante Werte dürfen sich nicht widersprechen. Bei Sonderfällen wie dem Überschreiten des Antimeridians eine konsistente Koordinatenrepräsentation verwenden.

### Technischer Schwerpunkt: WYSIWYG-Export

Die Druckvorschau und der Export sollen dieselbe logische Entwurfsfläche mit festem Seitenverhältnis nutzen. Der sichtbare Rahmen kann entweder als eigener Kartenviewport oder als Ausschnitt einer größeren Karte implementiert werden. Bei letzterem die Kamera des Export-Renderers exakt aus dem Rahmen ableiten.

Eine separate MapLibre-Instanz mit passender logischer Viewportgröße und erhöhter Pixelratio ist ein möglicher Ansatz. Die MapLibre-Version und deren tatsächliches Verhalten bei hoher Pixelratio, Label-Platzierung und Export vorab testen. Bei Canvas-Overlays sicherstellen, dass sie in derselben Koordinatentransformation und Auflösung gerendert werden.

## 6. Umsetzung in Arbeitspaketen

### Phase 1 – Projektgrundlage und Export-Prototyp

- [x] React-/TypeScript-/Vite-Projekt initialisieren.
- [x] MapLibre GL JS mit OpenFreeMap integrieren.
- [x] Lizenzbedingungen, Attribution, CORS und unterstützte Kartenstile überprüfen.
- [x] Frühen Machbarkeitstest für echten hochauflösenden PNG-Export durchführen (DIN A4, 300 dpi).
- [x] Prüfen, dass ein hochauflösender Export denselben Ausschnitt und vergleichbare Beschriftungen wie die Vorschau enthält.

### Phase 2 – Format und Kartenausschnitt

- [x] Papierformate, Hoch-/Querformat und benutzerdefinierte Maße implementieren.
- [x] Auswahlrahmen mit korrekt berechnetem Seitenverhältnis und abgedunkeltem Außenbereich implementieren.
- [x] Verschieben und Zoomen unter dem Rahmen ermöglichen.
- [x] Druckabmessungen und Pixelmaße anzeigen.
- [x] Kamera-/Ausschnittzustand unabhängig von Fenstergröße speichern und wiederherstellen.
- [x] Kartenstilwechsel implementieren.

### Phase 3 – Routen und Stopps

- [x] Werkzeugmodi und Pointer-Eingaben implementieren.
- [x] Freihandzeichnung in geografische Koordinaten überführen.
- [x] Geometrie vereinfachen und behutsam glätten.
- [x] Gleichmäßige Punktverteilung und Linienrendering implementieren.
- [x] Getrennte Routenabschnitte unterstützen.
- [x] Stopps setzen, verschieben, nummerieren und löschen.
- [x] Undo/Redo und Löschen implementieren.

### Phase 4 – Gestaltung und Export

- [x] Kompakte Einstellungsleiste für Routen- und Stoppstile implementieren.
- [x] Live-Vorschau aller Parameter sicherstellen.
- [x] Export-Renderer für Karte und Overlays vervollständigen.
- [x] PNG-Download mit exakten Zielpixelmaßen und korrekter Attribution implementieren.
- [x] DPI-Metadaten, 600-dpi-Option und Fehlerbehandlung ergänzen.
- [ ] Optional JPEG unterstützen.

### Phase 5 – Speicherung, Qualität und Deployment

- [x] Versioniertes Projekt-JSON und Importvalidierung implementieren.
- [x] Autosave und Wiederherstellung implementieren.
- [x] Unit- und Browser-Tests erstellen.
- [x] Bedienoberfläche auf unnötige Elemente reduzieren und kleinere Fenstergrößen berücksichtigen.
- [x] README mit Start-, Build- und Deployment-Anleitung erstellen.
- [x] GitHub-Pages-Deployment konfigurieren.

## 7. Abnahmekriterien

- DIN A4 und A5 lassen sich vor der Ausschnittwahl in Hoch- und Querformat einstellen; der sichtbare Rahmen entspricht den jeweiligen Papierabmessungen.
- Freihand gezeichnete Routen können beliebig über Straßen, Wasser und Gelände verlaufen.
- Unterschiedliche Zeichengeschwindigkeiten führen nicht zu unterschiedlich dichten sichtbaren Punkten.
- Punktgröße, Punktabstand, Farbe und Routenstil lassen sich nachträglich ändern.
- Stopps lassen sich unabhängig von der Route platzieren und bearbeiten.
- Format-, Stil-, Zoom- und Fenstergrößenänderungen löschen oder verzerren die geografische Route nicht.
- Ein PNG-Export in DIN A4 quer bei 300 dpi besitzt exakt 3508 × 2480 Pixel und entspricht dem Auswahlrahmen einschließlich Route, Stopps und Attribution.
- Das Exportbild enthält keine Editor-Bedienelemente.
- Der Export in höherer Auflösung zeigt denselben geografischen Ausschnitt.
- JSON-Export und anschließender Import stellen das Projekt vollständig wieder her.
- Nach einem Neuladen der Seite kann das zuletzt lokal gespeicherte Projekt wiederhergestellt werden.
- Die App funktioniert als statische Website ohne eigenes Backend, Login oder kostenpflichtigen API-Key.

## 8. Bewusst nicht im Umfang der ersten Version

- Navigation, Routenberechnung und automatische Straßenanpassung.
- GPS-Tracking, GPX-Import und Reiseverwaltung.
- Benutzerkonten, Datenbank und Cloud-Synchronisation.
- Satellitenbilder oder 3D-Gelände als Pflichtfunktion.
- Fotoverwaltung und Fotobuch-Layout.
- Eigener Kartenserver oder Offline-Karten.

## 9. Hinweise für Codex

- Vor der Implementierung vorhandenes Repository und Abhängigkeiten prüfen.
- Diesen Plan als schlanke Aufgabenliste verwenden. Arbeitspakete um konkrete technische Teilschritte ergänzen, falls nötig, aber keine umfangreiche zusätzliche Spezifikationsstruktur erzeugen.
- Den hochauflösenden WYSIWYG-Export früh validieren, da er das größte technische Risiko darstellt.
- Aufgaben schrittweise implementieren, testen und in diesem Plan abhaken. Die Liste nicht als Ersatz für die Implementierung behandeln.
- Bei Arbeitsbeginn kurz das konkrete Vorgehen mitteilen und während längerer Arbeiten nach abgeschlossenen Arbeitspaketen über relevante Fortschritte und Probleme informieren.
- UI-Texte auf notwendige Bezeichnungen beschränken; keine redundanten Überschriften oder erklärenden Textblöcke.
- Sinnvolle technische Entscheidungen eigenständig treffen; keine zusätzlichen Produktfunktionen ohne erkennbaren Bedarf einführen. Abweichungen vom Plan und Einschränkungen dokumentieren.
- Zum Abschluss Build und Tests ausführen und verbleibende Einschränkungen transparent nennen.

## 10. Umsetzung und Prüfung

- Die Druckvorschau und der Export nutzen dieselbe logische Kartenfläche. Die Vorschau zeigt außerhalb des Druckrahmens eine abgedunkelte Umgebungskarte.
- Kartendaten, Stile und Attribution wurden anhand der öffentlichen [OpenFreeMap-Nutzungsbedingungen](https://openfreemap.org/tos/), der [OpenFreeMap-Stillizenzen](https://github.com/hyperknot/openfreemap-styles) und der [OpenStreetMap-Attributionsrichtlinien](https://osmfoundation.org/wiki/Licence/Attribution_Guidelines) geprüft.
- Der Browser-Test mit OpenFreeMap bestätigt A4 quer bei 300 dpi mit 3508 × 2480 Pixeln. Der Test mit lokalen Kartenfixtures vergleicht Karte und Overlays bei A5 quer in 300 und 600 dpi.
- Das Laufzeitlimit des Software-WebGL-Renderers im Testbrowser greift bei A4 quer in 600 dpi. Der Editor meldet die verfügbare Grafikgrenze. JPEG und Topografie bleiben optionale Erweiterungen.
