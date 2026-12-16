# RouteImageCreator

Make a travel map for a photo book, print, or trip journal. Draw your route, mark stops, add text, and download the finished map as a high-resolution PNG.

**[Open RouteImageCreator](https://philipthamm.github.io/RouteImageCreator/)**

![RouteImageCreator on desktop with an annotated Alpine road trip and the Paper settings beside the print frame](docs/screenshots/desktop-editor.png)

## Make your first map

1. **Pick a paper size.** In **Paper**, choose a format and orientation. For a photo book, match the space available on your page.
2. **Set the area to export.** Select **Frame**, then drag or zoom the map until the area you want fits inside the white border.
3. **Draw your trip.** Select **Draw** and drag along your route. Use **Stop** to place markers and **Text** to add names or notes.
4. **Download the map.** Select **Export PNG**. Use **Save project** to keep an editable backup you can reopen later with **Open project**.

## Explore without changing the export

**Navigate** is selected when the editor opens. Drag or zoom to explore while the print frame stays tied to the same geographic area. The area inside the frame stays in color and the surrounding map is shaded gray. **Reset editing view** brings the whole frame back into view. Select **Frame** when you want to change the area that will appear in the PNG.

On a phone, use two fingers to pan or pinch while drawing or placing markers. On a computer, use the scroll wheel to zoom and **Shift+drag** or the middle mouse button to pan in an editing tool.

<img src="docs/screenshots/mobile-editor.png" width="360" alt="RouteImageCreator on a phone, zoomed in with the print frame locked and an individual stop selected in the Stops tab">

## Edit routes, stops, and text

| To change | What to do |
| --- | --- |
| Route | Open **Route** to change the line style, width, or color. Enable **Route eraser** and drag across the part you want to remove. |
| Stops | Drag a stop with the **Stop** tool to move it. To delete one, pick it in **Stops** and select **Delete stop**. You can also change the marker size, color, and numbering in this tab. |
| Text | Tap or click with **Text** and type directly on the map. Double-click or double-tap an existing label to edit it. Use **Enter** to save, **Shift+Enter** for a new line, and **Escape** to cancel. |
| Text formatting | Change the font, size, color, and outline in **Labels**. New labels inherit the last edited style. Use **Copy label** and **Paste label** to duplicate a formatted label. With the **Text** tool active and focus outside a text field, you can also use **Ctrl+C** and **Ctrl+V** or **Command+C** and **Command+V** on macOS. |
| Place names on the base map | Open **Map** to choose a map style. Clear **Show map labels** to hide the base map’s place names and other labels. Your own text labels remain visible. |

Use **Undo** and **Redo** in the toolbar to step through changes to routes, stops, and labels.

## Export and save your work

- **Export PNG** renders the selected print area with the map, route, stops, text, and DPI metadata. A4 landscape is **3508 × 2480 px** at 300 dpi or **7016 × 4961 px** at 600 dpi. The available export size depends on your browser and device.
- **Save project** downloads a JSON copy of the editable map. The editor also saves your current project in this browser. Use the JSON file to back it up or open it on another device.
- **Map credits** appear on the PNG by default. If your photo-book layout has a separate place for credits, **No info Container** in **Paper** removes the credit block from the image. Use **Download map credits** to add the credits to your layout. Keep the inline credits on a standalone published PNG. [OpenStreetMap attribution guidelines](https://osmfoundation.org/wiki/Licence/Attribution_Guidelines) · [OpenMapTiles attribution](https://openmaptiles.org/docs/terminology/attribution/)

The editor loads map data and styles from OpenFreeMap. Your project edits and PNG export are processed in your browser. [OpenFreeMap terms](https://openfreemap.org/tos/)

<details>
<summary>Local development</summary>

Use Node.js 24, npm, and a browser with WebGL 2.

```sh
npm ci
npm run dev
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

The browser tests use local map fixtures by default. To run the live OpenFreeMap check, use:

```sh
ROUTE_TEST_LIVE=1 npm run test:e2e -g 'real OpenFreeMap'
```

GitHub Actions runs the unit tests, production build, and browser tests for pull requests. Ready pull requests from this repository are squash-merged into `main` after CI passes. GitHub Pages publishes the tested build. To deploy to another static host, publish the contents of `dist/`.

</details>

## License

The application code is available under the [MIT license](LICENSE). The production build includes dependency notices in `THIRD_PARTY_LICENSES.txt`.
