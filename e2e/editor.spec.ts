import { expect, test, type Download, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { PNG } from 'pngjs'
import { defaultProject, type Project } from '../src/project'

const styleEndpoint = 'https://tiles.openfreemap.org/styles/*'
const key = 'route-image-creator/project-v1'
const fixture = {
  version: 8,
  sources: {
    landmarks: {
      type: 'geojson',
      data: {
        type: 'Feature',
        properties: {},
        geometry: {
          type: 'Polygon',
          coordinates: [[[1, 49], [10, 49], [10, 43], [1, 43], [1, 49]]],
        },
      },
    },
  },
  layers: [
    { id: 'land', type: 'background', paint: { 'background-color': '#f0f3e7' } },
    { id: 'water', type: 'fill', source: 'landmarks', paint: { 'fill-color': '#94bed3' } },
  ],
}

async function open(page: Page, fixtureMap = true) {
  if (fixtureMap) await page.route(styleEndpoint, (route) => route.fulfill({ json: fixture }))
  await page.goto('./')
  await expect(page.getByTestId('print-frame')).toHaveAttribute('data-map-status', 'ready', { timeout: 40_000 })
}

const saved = (page: Page) => page.evaluate((name): Project => JSON.parse(localStorage.getItem(name)!), key)

async function framePoint(page: Page, x: number, y: number) {
  const frame = (await page.getByTestId('print-frame').boundingBox())!
  return { x: frame.x + x * frame.width, y: frame.y + y * frame.height }
}

async function stroke(page: Page, points: [number, number][]) {
  const coordinates = await Promise.all(points.map(([x, y]) => framePoint(page, x, y)))
  const [start, ...rest] = coordinates
  await page.mouse.move(start.x, start.y)
  await page.mouse.down()
  for (const point of rest) await page.mouse.move(point.x, point.y, { steps: 8 })
  await page.mouse.up()
}

async function downloadFile(page: Page, label: string) {
  const result = page.waitForEvent('download')
  await page.getByRole('button', { name: label, exact: true }).click()
  return result
}

async function content(file: Download) {
  return readFile((await file.path())!)
}

function inspectPng(bytes: Buffer, width: number, height: number, dpi: number) {
  const decoded = PNG.sync.read(bytes)
  expect([decoded.width, decoded.height]).toEqual([width, height])
  const pHYs = bytes.indexOf('pHYs')
  expect(pHYs).toBeGreaterThan(0)
  expect(bytes.readUInt32BE(pHYs + 4)).toBe(Math.round(dpi / 0.0254))
  expect(bytes.readUInt32BE(pHYs + 8)).toBe(Math.round(dpi / 0.0254))
  const pixel = (x: number, y: number) => {
    const start = (Math.round(y * height) * width + Math.round(x * width)) * 4
    return Array.from(decoded.data.subarray(start, start + 3))
  }
  return pixel
}

test('edits geographic routes and stops, changes the frame, and restores a JSON project', async ({ page }) => {
  await open(page)
  await page.getByLabel('Papierformat').selectOption('A5')
  await page.getByRole('button', { name: 'Hochformat' }).click()
  const portrait = (await page.getByTestId('print-frame').boundingBox())!
  expect(portrait.width / portrait.height).toBeCloseTo(148 / 210, 2)
  await page.getByRole('button', { name: 'Route zeichnen' }).click()
  await stroke(page, [[0.21, 0.28], [0.45, 0.34], [0.37, 0.51]])
  await stroke(page, [[0.63, 0.64], [0.78, 0.72]])
  await expect.poll(async () => (await saved(page)).routes.length).toBe(2)

  await page.getByRole('button', { name: 'Stopp setzen' }).click()
  const start = await framePoint(page, 0.3, 0.75)
  const end = await framePoint(page, 0.4, 0.69)
  await page.mouse.click(start.x, start.y)
  await expect.poll(async () => (await saved(page)).stops.length).toBe(1)
  const originalStop = (await saved(page)).stops[0]
  await page.mouse.move(start.x, start.y)
  await page.mouse.down()
  await page.mouse.move(end.x, end.y, { steps: 8 })
  await page.mouse.up()
  await expect.poll(async () => (await saved(page)).stops[0].coordinate).not.toEqual(originalStop.coordinate)
  await page.getByRole('button', { name: 'Stopp 1 löschen' }).click()
  await expect.poll(async () => (await saved(page)).stops.length).toBe(0)
  await page.getByRole('button', { name: 'Rückgängig', exact: true }).click()
  await expect.poll(async () => (await saved(page)).stops.length).toBe(1)
  await page.getByRole('button', { name: 'Wiederholen', exact: true }).click()
  await expect.poll(async () => (await saved(page)).stops.length).toBe(0)
  await page.getByRole('button', { name: 'Rückgängig', exact: true }).click()

  const before = await saved(page)
  await page.getByLabel('Papierformat').selectOption('A4')
  await page.getByRole('button', { name: 'Querformat' }).click()
  await page.getByRole('button', { name: 'Liberty', exact: true }).click()
  await expect(page.getByTestId('print-frame')).toHaveAttribute('data-map-status', 'ready')
  await page.getByRole('button', { name: 'Linie', exact: true }).click()
  await page.getByRole('button', { name: 'Petrol', exact: true }).click()
  await page.getByRole('button', { name: 'Karte verschieben' }).click()
  await stroke(page, [[0.5, 0.5], [0.58, 0.56]])
  await page.getByRole('button', { name: 'Vergrößern' }).click()
  await expect.poll(async () => (await saved(page)).map.zoom).toBeGreaterThan(before.map.zoom + 0.8)
  const current = await saved(page)
  expect(current.routes).toEqual(before.routes)
  expect(current.map.center).not.toEqual(before.map.center)
  await page.setViewportSize({ width: 320, height: 720 })
  await expect(page.getByTestId('print-frame')).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
  const exportButton = (await page.getByRole('button', { name: 'PNG exportieren' }).boundingBox())!
  expect(exportButton.x + exportButton.width).toBeLessThan(320)

  const backup = await content(await downloadFile(page, 'Projekt speichern'))
  const exported = JSON.parse(backup.toString()) as Project
  expect(exported.routes).toEqual(before.routes)
  expect(exported.stops).toEqual(current.stops)
  expect(exported.map).toEqual(current.map)
  await page.getByRole('button', { name: 'Route löschen' }).click()
  await expect.poll(async () => (await saved(page)).routes.length).toBe(0)
  await page.getByLabel('Projektdatei').setInputFiles({ name: 'backup.json', mimeType: 'application/json', buffer: backup })
  await expect(page.getByText('Projekt geöffnet.', { exact: true })).toBeVisible()
  await expect.poll(() => saved(page)).toEqual(exported)
  await page.reload()
  await expect(page.getByLabel('Papierformat')).toHaveValue('A4')
  expect(await saved(page)).toEqual(exported)
})

test('renders the same map and overlays at both print resolutions', async ({ page }) => {
  await open(page)
  await page.getByLabel('Papierformat').selectOption('A5')
  await page.getByRole('button', { name: 'Route zeichnen' }).click()
  await page.getByRole('button', { name: 'Linie', exact: true }).click()
  await stroke(page, [[0.2, 0.33], [0.5, 0.33], [0.7, 0.33]])
  await page.getByRole('button', { name: 'Stopp setzen' }).click()
  await page.getByLabel('Nummerierung', { exact: true }).uncheck()
  const stop = await framePoint(page, 0.66, 0.61)
  await page.mouse.click(stop.x, stop.y)
  const paper = page.getByTestId('print-frame')
  const preview = PNG.sync.read(await paper.screenshot())
  const file = await downloadFile(page, 'PNG exportieren')
  expect(file.suggestedFilename()).toBe('reisekarte-a5-300dpi.png')
  const standard = inspectPng(await content(file), 2480, 1748, 300)
  await page.getByRole('button', { name: '600 dpi' }).click()
  const high = inspectPng(await content(await downloadFile(page, 'PNG exportieren')), 4961, 3496, 600)

  for (const [x, y, color] of [
    [0.48, 0.33, [185, 57, 39]],
    [0.66, 0.61, [158, 48, 36]],
    [0.37, 0.51, [148, 190, 211]],
    [0.85, 0.45, [240, 243, 231]],
  ] as const) {
    expect(standard(x, y)).toEqual([...color])
    expect(high(x, y)).toEqual(standard(x, y))
    const offset = (Math.round(y * preview.height) * preview.width + Math.round(x * preview.width)) * 4
    expect(Array.from(preview.data.subarray(offset, offset + 3))).toEqual([...color])
  }
  expect(standard(0.98, 0.97)).not.toEqual(standard(0.85, 0.45))
})

test('reports invalid projects, missing map resources, and excessive resolutions', async ({ page }) => {

  let missingTiles = false
  await page.route('https://tiles.openfreemap.org/fixture-vector/**', (route) => route.fulfill({ status: 404 }))
  await page.route(styleEndpoint, (route) => route.fulfill({ json: missingTiles ? {
    ...fixture,
    sources: {
      vector: { type: 'vector', tiles: ['https://tiles.openfreemap.org/fixture-vector/{z}/{x}/{y}.pbf'] },
    },
    layers: [
      fixture.layers[0],
      { id: 'water', type: 'fill', source: 'vector', 'source-layer': 'water' },
    ],
  } : fixture }))
  await page.goto('./')
  await expect(page.getByTestId('print-frame')).toHaveAttribute('data-map-status', 'ready')
  await page.getByLabel('Projektdatei').setInputFiles({ name: 'invalid.json', mimeType: 'application/json', buffer: Buffer.from('{') })
  await expect(page.getByRole('alert')).toContainText('kein gültiges JSON')
  const large = { ...defaultProject, paper: { preset: 'custom', widthMm: 1000, heightMm: 1000, dpi: 600 } }
  await page.getByLabel('Projektdatei').setInputFiles({ name: 'large.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(large)) })
  await page.getByRole('button', { name: 'PNG exportieren' }).click()
  await expect(page.getByRole('alert')).toContainText('Grafik- oder Speichergrenzen')
  await page.getByLabel('Papierformat').selectOption('A4')
  await page.getByRole('button', { name: '300 dpi' }).click()
  missingTiles = true
  await page.getByRole('button', { name: 'PNG exportieren' }).click()
  await expect(page.getByRole('alert')).toContainText('konnten für den Export nicht geladen werden')
})

test('exports real OpenFreeMap tiles, symbols and labels', async ({ page }) => {
  test.skip(process.env.ROUTE_TEST_LIVE !== '1', 'Uses the live OpenFreeMap endpoint')
  await open(page, false)
  const preview = PNG.sync.read(await page.getByTestId('print-frame').screenshot())
  const pixels = inspectPng(await content(await downloadFile(page, 'PNG exportieren')), 3508, 2480, 300)
  let matches = 0
  let samples = 0
  for (let x = 0.05; x < 0.95; x += 0.05) {
    for (let y = 0.05; y < 0.93; y += 0.05) {
      const offset = (Math.round(y * preview.height) * preview.width + Math.round(x * preview.width)) * 4
      matches += Number(pixels(x, y).every((channel, i) => Math.abs(channel - preview.data[offset + i]) < 22))
      samples++
    }
  }
  // Printed labels, roads and coastlines have different subpixel coverage.
  expect(matches / samples).toBeGreaterThan(0.88)
})
