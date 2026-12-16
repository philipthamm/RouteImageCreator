# Travel Map Editor Implementation Plan

## 1. Goal

Build a lightweight web app for creating high-resolution travel maps for photo books. The user chooses a print format and map area, sketches an approximate route freehand, adds optional stops, and exports the finished map image.

Routes are for display. A route may cross roads, water, or terrain and can represent flying, sailing, or walking.

The app runs without a backend, account, or paid map API and supports static hosting such as GitHub Pages.

## 2. Editor

Use a single editor with the map always visible, a compact toolbar, and focused settings. Keep labels and instructions brief. Use tabs so the map and settings are reachable together on mobile.

Suggested workflow

1. Choose the print format and orientation.
2. Pan and zoom the map until the desired area is inside the print frame.
3. Choose a map style.
4. Sketch the route and add stops.
5. Adjust route and stop styling.
6. Export the image or save the project.

Users can change settings at any time. Format, style, and map-area changes preserve the geographic route coordinates. An editing zoom provides a closer view while drawing routes or placing stops and keeps the print area fixed.

## 3. Functional requirements

### 3.1 Print format and map area

The user can choose the output format before positioning the map. The frame always matches the chosen paper aspect ratio.

| Format | Portrait dimensions | Pixels at 300 dpi |
| --- | --- | --- |
| A5 | 148 × 210 mm | 1748 × 2480 |
| A4 | 210 × 297 mm | 2480 × 3508 |
| A3 | 297 × 420 mm | 3508 × 4961 |
| Square | 300 × 300 mm by default | 3543 × 3543 |
| Custom | Width and height in mm | Calculated |

- Offer portrait and landscape for non-square formats.
- Default to A4 landscape at 300 dpi.
- Use a centered, fixed frame and shade the area outside it.
- Allow users to pan and zoom the map under the frame.
- Fit the frame to the window and paper aspect ratio.
- Show the dimensions in millimeters and pixels.
- Export the content inside the frame.
- Preserve geographic route coordinates when the paper format changes.

### 3.2 Map

- Use an interactive vector map based on OpenStreetMap data.
- Support panning, zooming, and familiar map interactions.
- Start with a two-dimensional, north-up map to keep framing and exports reproducible.
- Offer OpenFreeMap styles such as Liberty, Positron, and Bright.
- Include subtle, low-contrast styles suitable for photo books.
- Treat terrain or contour lines as an optional enhancement if a free source supports the required usage and export.
- Preserve routes and stops across map style changes.
- Review current terms for the map data, styles and tile service. Keep source credits legible in the app and in the default export, and make the credits available for placement beside the map in print layouts.

### 3.3 Drawing and editing routes

- Provide Pan, Draw, and Stop tools.
- In Draw mode, sketch freehand with the primary pointer. Reserve map panning for the Pan tool and keep the print frame fixed during editing.
- Let users zoom the editing view without changing the saved print area.
- Convert pointer positions to stored geographic coordinates.
- Let routes run independently of street geometry and avoid routing or map matching.
- Keep separate strokes as distinct route segments.
- Reduce overly dense points and gently smooth lines while preserving distinct turns.
- Space route dots evenly along the projected line, regardless of pointer speed.
- Show drawing feedback immediately.
- Support undo and redo for drawing, stops, and deletion.
- Allow users to clear and redraw the route.

### 3.4 Stops

- Let users place stops anywhere on the map independently of the route.
- Render stops larger than route dots.
- Allow selecting, moving, and deleting stops.
- Offer numbering in creation order.

### 3.5 Styling

Store route and stop styles independently from geometry and show changes immediately.

Route controls include a color picker and presets, dotted, dashed or solid patterns, dot size or line width, dot or dash spacing, and opacity.

Stop controls include color, size, a contrasting outline, and numbering.

Default to a visible dotted route on a restrained map. Define symbol sizes and spacing relative to a fixed logical design area to keep them proportional at different export resolutions.

### 3.6 Image export

- Use lossless PNG as the primary format. JPEG is optional.
- Default to 300 dpi and offer 600 dpi.
- Compute each output dimension with `round(mm / 25.4 * dpi)`.
- Include the selected map area, route, stops, and the default credit block. Keep toolbar, frame, and the shaded area outside the output.
- Offer **No info Container** for layouts that place map credits separately.
- Render the map and overlays again at the requested resolution.
- Preserve the exact geographic area and keep label placement, stroke weights, spacing, and markers proportional to the print preview.
- Preserve the geographic area when increasing the resolution to 600 dpi.
- Wait for styles, tiles, symbols, fonts, and overlays before reading the image.
- Write DPI metadata explicitly when possible (PNG pHYs or JPEG JFIF/EXIF). Pixel dimensions determine how much detail is available for printing.
- Respect WebGL texture, renderbuffer, canvas, and memory limits. Report unsupported resolutions. Segmented export is a possible later enhancement.
- Report missing tiles, CORS errors, and WebGL context loss before exporting.
- Use a descriptive filename such as `travel-map-a4-300dpi.png`.

### 3.7 Saving and restoring projects

- Save the current project automatically in the browser using LocalStorage, with IndexedDB available if needed.
- Allow exporting and importing project JSON.
- Save format, orientation, DPI, map area, map style, route geometry, stops, and appearance settings.
- Version the project format and validate imports.
- Keep project files limited to project settings and geometry.
- Keep storage local to the browser.

## 4. Technology

| Area | Choice |
| --- | --- |
| Language | TypeScript |
| Frontend | React + Vite |
| Styling | Tailwind CSS |
| Map renderer | MapLibre GL JS |
| Map data and initial styles | OpenFreeMap / OpenStreetMap |
| Geometry | GeoJSON and small geometry algorithms, with Turf.js available if needed |
| Export | MapLibre/WebGL + Canvas with a separate export renderer as needed |
| Storage | LocalStorage and versioned JSON |
| Tests | Vitest and Playwright |
| Deployment | Static Vite build on GitHub Pages |

Review the current APIs and usage terms during implementation. [OpenFreeMap](https://openfreemap.org/) · [MapLibre GL JS documentation](https://maplibre.org/maplibre-gl-js/docs/) · [OpenStreetMap copyright](https://www.openstreetmap.org/copyright) · [OpenStreetMap attribution](https://www.openstreetmap.org/about/attribution)

The first version uses the external OpenFreeMap service without an availability guarantee. Map tile providers can impose their own usage terms. Use OpenFreeMap for exports and consider compatible alternatives or self-hosting in the future.

## 5. Architecture and data model

Store project information independently of the renderer and browser dimensions. Use screen coordinates for transient input and rendering, and geographic coordinates for persistent routes and stops.

Proposed modules

- `MapView` integrates MapLibre and handles camera, style, and map interactions.
- `PrintFrame` fits the frame to the paper format and resolves the export area.
- `RouteEditor` handles pointer input, drawing, and feature editing.
- `RouteRenderer` draws routes and stops and spaces dots evenly.
- `StylePanel` contains tabs for paper, map, route, and stop settings.
- `ProjectStore` manages state, undo and redo, autosave, and JSON.
- `ExportService` handles high-resolution rendering, attribution, image encoding, and download.

Conceptual versioned model

```ts
type LngLat = [longitude: number, latitude: number]
type RoutePattern = 'dots' | 'dashes' | 'solid'

interface Project {
  version: 1
  noInfoContainer: boolean
  paper: {
    preset: 'A3' | 'A4' | 'A5' | 'square' | 'custom'
    widthMm: number
    heightMm: number
    dpi: 300 | 600
  }
  map: {
    styleId: string
    center: LngLat
    // Zoom on the logical print area, independent of the window dimensions.
    zoom: number
  }
  routes: {
    id: string
    coordinates: LngLat[]
  }[]
  stops: {
    id: string
    coordinate: LngLat
  }[]
  routeStyle: {
    color: string
    pattern: RoutePattern
    size: number
    spacing: number
    opacity: number
  }
  stopStyle: {
    color: string
    size: number
    outline: boolean
    numbered: boolean
  }
}
```

Keep a single source of truth for the print camera, and use a consistent representation for antimeridian crossings. Editing zoom is temporary UI state.

### Print preview and export

Use the same logical design area and aspect ratio for the print preview and export. The frame can be a separate map viewport or a crop of a larger map. Derive the export camera from the exact selected area.

Test a separate MapLibre instance at the logical viewport size with a higher pixel ratio. Verify label placement and high-resolution export behavior. Keep the canvas overlays on the same geographic transform and resolution.

## 6. Implementation phases

### Phase 1 — Setup and export prototype

- [x] Set up React, TypeScript, and Vite.
- [x] Integrate MapLibre GL JS with OpenFreeMap.
- [x] Check license terms, attribution, CORS, and map styles.
- [x] Prototype a genuinely high-resolution A4 PNG at 300 dpi.
- [x] Compare the geographic area and labels between preview and export.

### Phase 2 — Print format and map area

- [x] Implement paper sizes, orientations, and custom dimensions.
- [x] Fit the frame to the correct aspect ratio and shade the surrounding map.
- [x] Allow panning and zooming under the frame.
- [x] Show print dimensions and output pixel dimensions.
- [x] Save and restore the map area independently of the window size.
- [x] Support changing the map style.

### Phase 3 — Routes and stops

- [x] Implement tools and pointer input.
- [x] Convert freehand input to geographic coordinates.
- [x] Simplify and gently smooth geometry.
- [x] Render lines and evenly spaced dots.
- [x] Store separate route segments.
- [x] Add, move, number, and delete stops.
- [x] Implement undo, redo, and clearing the route.
- [x] Support editing zoom and touch pinch without changing the print area.

### Phase 4 — Styling and export

- [x] Add compact styling controls for routes and stops.
- [x] Preview styling changes immediately.
- [x] Finish rendering the map and overlays for export.
- [x] Download PNGs at the exact requested dimensions with default inline attribution.
- [x] Provide separate credits for layouts using **No info Container**.
- [x] Add DPI metadata, 600 dpi, and export error handling.
- [ ] Optionally support JPEG.

### Phase 5 — Storage, testing, and deployment

- [x] Version and validate project JSON.
- [x] Implement autosave and restore.
- [x] Add unit and browser tests.
- [x] Keep the interface compact and use tabs on small screens.
- [x] Document development, builds, and deployment in the README.
- [x] Deploy to GitHub Pages.

## 7. Acceptance criteria

- A4 and A5 are available in portrait and landscape before positioning the map. The frame matches the paper dimensions.
- Freehand routes can cross roads, water, and terrain.
- Route dot density stays even across drawing speeds.
- Dot size, spacing, color, and route pattern are editable later.
- Stops can be placed and edited independently of the route.
- Format, style, zoom, and window changes preserve the geographic route.
- Editing zoom supports accurate placement without changing the print area.
- An A4 landscape PNG at 300 dpi is exactly 3508 × 2480 pixels and matches the print area, route, stops, and default attribution.
- Exported maps contain only map content and overlays.
- Higher resolutions cover the same geographic area.
- Importing a saved JSON file restores the project.
- A reload restores the locally saved project.
- The app works as a static website without a backend, login, or paid API key.

## 8. Outside the first release

- Navigation, routing, and automatic road alignment.
- GPS tracking, GPX import, and travel management.
- Accounts, database, and cloud synchronization.
- Mandatory satellite imagery or 3D terrain.
- Photo management and photo book layout.
- Self-hosted or offline maps.

## 9. Implementation notes

- Inspect the repository and dependencies first.
- Maintain this focused task list and add concrete technical steps where needed.
- Validate the high-resolution print export early.
- Implement and test in stages and mark completed tasks here.
- Share the planned approach at the start and report progress and issues after major stages.
- Keep the interface copy focused on necessary labels and actions.
- Make routine technical choices as needed and document material departures or limits.
- Run the build and tests before completion and report remaining limits.
- Use English throughout the repository and app.

## 10. Verification

- The print preview and PNG use the same logical map area. The area outside the print frame shows a shaded continuation of the map.
- The OpenFreeMap browser test confirms an A4 landscape PNG at 300 dpi with 3508 × 2480 pixels. Local fixtures compare the map and overlays at A5 landscape at 300 and 600 dpi.
- The software WebGL renderer used for testing reaches its buffer limit at A4 landscape at 600 dpi. The editor reports available graphics limits. JPEG and a topographic view are optional future additions.
- The mobile browser test checks settings navigation at 320 pixels and verifies that pinching and zoom buttons leave the saved print camera intact.
- A separate browser test verifies the export option and the downloadable credits for layouts. [OpenFreeMap terms](https://openfreemap.org/tos/) · [OpenFreeMap style licenses](https://github.com/hyperknot/openfreemap-styles) · [OpenStreetMap attribution guidelines](https://osmfoundation.org/wiki/Licence/Attribution_Guidelines) · [OpenMapTiles attribution](https://openmaptiles.org/docs/terminology/attribution/)
