# RouteImageCreator

A static editor for photo book travel maps. Draw routes and stops over OpenStreetMap maps and export the print area as a high-resolution PNG.

[Open the editor](https://philipthamm.github.io/RouteImageCreator/)

## Editor

1. Set the paper size, orientation and resolution in **Paper**. Choose a style in **Map**. Clear **Show map labels** to hide map text, including city names, in the editor and PNG export.
2. **Navigate** is selected when the editor opens. Drag or zoom to explore the map while keeping the print frame locked. Use **Frame** to set the area that will appear in the export.
3. Use **Draw** to sketch the route and **Stop** to add markers. Each stroke is saved as a separate segment. Drag a stop to move it, or select it in **Stops** to delete it. In **Route**, select **Route eraser** and drag across the part to remove. Use **Undo** to restore an erased section.
4. In **Draw** or **Stop**, drag with two fingers, hold **Shift** while dragging, or drag with the middle mouse button to move the map. Pinch, scroll, or use the zoom buttons to zoom. The frame stays attached to the same geographic area. The area inside stays in color and the surrounding map is shaded gray. Select **Frame** or **Reset editing view** to see the full print frame again. The PNG and project file use the locked print area.
5. Use **Export PNG** to download the picture. **Save project** downloads the settings and coordinates as JSON. **Open project** restores them. The browser also saves the current project locally.

Use **Text** and click the map to type at the cursor. Double-click an existing label to edit it in place. Press **Enter** to save, **Shift+Enter** for a new line, or **Escape** to cancel. Drag a label with the **Text** tool to move it. Use **Labels** to set its font, size, color, and outline. Labels scale with the print frame while you zoom and keep their chosen size in the exported PNG.

New labels use the style of the last edited label. Use **Copy label** and **Paste label** in **Labels** to duplicate a label with its formatting. In the **Text** tool, use **Ctrl+C** and **Ctrl+V**, or **Command+C** and **Command+V** on macOS, with focus outside the text fields.

## Development

Use Node.js 24, npm, and a browser with WebGL 2.

```sh
npm ci
npm run dev
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

The browser tests use local map fixtures. An additional test loads real OpenFreeMap tiles and compares the print preview to the exported PNG.

```sh
ROUTE_TEST_LIVE=1 npm run test:e2e -g 'real OpenFreeMap'
```

GitHub Actions runs Vitest, a production build, and Playwright for pull requests. Ready pull requests from this repository are squash-merged into `main` after CI passes. GitHub Pages publishes the tested build from `main`. To deploy to another static host, publish the contents of `dist/`.

## Print export

MapLibre renders the saved print area at the requested pixel dimensions. The PNG includes the map, routes, stops, and DPI metadata. A4 landscape is 3508 × 2480 pixels at 300 dpi and 7016 × 4961 pixels at 600 dpi.

Custom side lengths range from 10 to 1000 mm. The export limit depends on the GPU, browser, and resolution. The editor caps the render buffer at 72 megapixels and reports when the selected resolution exceeds the available limits. JPEG and a topographic style are optional future additions.

## Map data and licenses

The application code is under the MIT license. The production build includes bundled dependency notices in `THIRD_PARTY_LICENSES.txt`. [MIT license](LICENSE)

The editor loads Positron, Liberty, and Bright styles, map tiles, and fonts from OpenFreeMap. The browser keeps project data and performs the image export locally. [OpenFreeMap styles](https://github.com/hyperknot/openfreemap-styles) · [OpenFreeMap terms](https://openfreemap.org/tos/)

The editor credits OpenStreetMap contributors (ODbL), OpenMapTiles, and OpenFreeMap on the page and in the default PNG. **No info Container** in **Paper** exports the map without the on-image credit block. Use **Download map credits** to place the credits alongside the map when publishing it in a layout, including the printed credit URL for a photo book. Keep the default inline credits for a standalone published PNG. [OpenStreetMap attribution guidelines](https://osmfoundation.org/wiki/Licence/Attribution_Guidelines) · [OpenMapTiles attribution](https://openmaptiles.org/docs/terminology/attribution/)
