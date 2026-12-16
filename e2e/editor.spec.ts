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

test('places, styles, moves and exports custom map text', async ({ page }) => {
  await open(page)
  await page.getByLabel('Paper size').selectOption('A5')
  await page.getByRole('tab', { name: 'Map', exact: true }).click()
  await page.getByLabel('Show map labels', { exact: true }).uncheck()
  await expect(page.getByTestId('print-frame')).toHaveAttribute('data-map-status', 'ready')
  await page.getByRole('button', { name: 'Add text label' }).click()
  const start = await framePoint(page, 0.4, 0.42)
  await page.mouse.click(start.x, start.y)
  await expect(page.getByRole('tabpanel', { name: 'Labels' })).toBeVisible()
  const inlineText = page.getByRole('textbox', { name: 'Map text', exact: true })
  await expect(inlineText).toBeFocused()
  await inlineText.fill('Trail summit')
  await inlineText.press('Enter')
  await page.mouse.dblclick(start.x, start.y)
  await expect(inlineText).toBeFocused()
  await inlineText.fill('Trail summit\nViewpoint')
  await inlineText.press('Enter')
  await page.getByLabel('Font', { exact: true }).selectOption('serif')
  await page.getByRole('slider', { name: /^Label size/ }).press('End')
  await page.getByLabel('Label text color', { exact: true }).fill('#ff00ff')
  await page.getByLabel('Label outline color', { exact: true }).fill('#00ffff')
  await expect.poll(async () => (await saved(page)).labels[0]).toMatchObject({
    text: 'Trail summit\nViewpoint', font: 'serif', size: 72, color: '#ff00ff', outline: true, outlineColor: '#00ffff',
  })
  const before = (await saved(page)).labels[0]
  await stroke(page, [[0.4, 0.42], [0.58, 0.56]])
  await expect.poll(async () => (await saved(page)).labels[0].coordinate).not.toEqual(before.coordinate)
  const label = (await saved(page)).labels[0]
  await page.getByRole('button', { name: 'Set print frame' }).click()
  const moved = await framePoint(page, 0.58, 0.56)
  await page.mouse.dblclick(moved.x, moved.y)
  await expect(inlineText).toBeFocused()
  await inlineText.fill('Discard this change')
  await inlineText.press('Escape')
  await expect(page.getByLabel('Label text', { exact: true })).toHaveValue(label.text)

  const inkHeight = () => page.getByTestId('route-overlay').evaluate((element: HTMLCanvasElement) => {
    const { width, height } = element
    const { data } = element.getContext('2d')!.getImageData(0, 0, width, height)
    let first = height
    let last = -1
    for (let offset = 0; offset < data.length; offset += 4) {
      if (data[offset] !== 255 || data[offset + 1] !== 0 || data[offset + 2] !== 255 || data[offset + 3] !== 255) continue
      const row = Math.floor(offset / (width * 4))
      first = Math.min(row, first)
      last = row
    }
    return Math.max(0, last - first + 1)
  })
  const baseHeight = await inkHeight()
  expect(baseHeight).toBeGreaterThan(0)
  await page.getByRole('button', { name: 'Zoom in' }).click()
  await expect.poll(inkHeight).toBeGreaterThan(baseHeight * 1.8)
  expect(await inkHeight()).toBeLessThan(baseHeight * 2.2)

  const image = PNG.sync.read(await content(await downloadFile(page, 'Export PNG')))
  const colors = new Set<string>()
  for (let y = Math.floor(image.height * 0.45); y < image.height * 0.67; y++) {
    for (let x = Math.floor(image.width * 0.34); x < image.width * 0.82; x++) {
      const offset = (y * image.width + x) * 4
      const { data } = image
      if (data[offset] === 255 && data[offset + 1] === 0 && data[offset + 2] === 255) colors.add('text')
      if (data[offset] === 0 && data[offset + 1] === 255 && data[offset + 2] === 255) colors.add('outline')
    }
  }
  expect(colors).toEqual(new Set(['text', 'outline']))

  const projectFile = await content(await downloadFile(page, 'Save project'))
  expect((JSON.parse(projectFile.toString()) as Project).labels).toEqual([label])
  await page.getByRole('button', { name: 'Delete label' }).click()
  await expect.poll(async () => (await saved(page)).labels).toEqual([])
  await page.getByRole('button', { name: 'Undo', exact: true }).click()
  await expect.poll(async () => (await saved(page)).labels).toEqual([label])
  await page.reload()
  await page.getByRole('tab', { name: 'Labels' }).click()
  await page.getByLabel('Map label', { exact: true }).selectOption(label.id)
  await expect(page.getByLabel('Label text', { exact: true })).toHaveValue(label.text)
  await page.getByRole('button', { name: 'Copy label' }).click()
  await page.keyboard.press('Control+v')
  await expect.poll(async () => (await saved(page)).labels.length).toBe(2)
  const duplicate = (await saved(page)).labels[1]
  expect(duplicate).toMatchObject({
    text: label.text, font: label.font, size: label.size, color: label.color,
    outline: label.outline, outlineColor: label.outlineColor,
  })
  expect(duplicate.id).not.toBe(label.id)
  expect(duplicate.coordinate).not.toEqual(label.coordinate)
  await page.getByLabel('Map label', { exact: true }).selectOption(label.id)
  await page.getByRole('slider', { name: /^Label size/ }).press('Home')
  await page.getByLabel('Text outline', { exact: true }).uncheck()
  const newLabel = await framePoint(page, 0.25, 0.72)
  await page.mouse.click(newLabel.x, newLabel.y)
  await inlineText.fill('Trailhead')
  await inlineText.press('Enter')
  await expect.poll(async () => (await saved(page)).labels[2]).toMatchObject({
    text: 'Trailhead', font: label.font, size: 10, color: label.color, outline: false, outlineColor: label.outlineColor,
  })
})

test('edits geographic routes and stops, changes the frame, and restores a JSON project', async ({ page }) => {
  await open(page)
  await page.getByLabel('Paper size').selectOption('A5')
  await page.getByRole('button', { name: 'Portrait' }).click()
  const portrait = (await page.getByTestId('print-frame').boundingBox())!
  expect(portrait.width / portrait.height).toBeCloseTo(148 / 210, 2)
  await page.getByRole('button', { name: 'Draw route' }).click()
  await expect.poll(async () => (await saved(page))?.paper).toMatchObject({ preset: 'A5', widthMm: 148, heightMm: 210 })
  const camera = (await saved(page)).map
  await page.keyboard.down('Shift')
  await stroke(page, [[0.35, 0.4], [0.5, 0.45]])
  await page.keyboard.up('Shift')
  const shifted = (await page.getByTestId('print-frame').boundingBox())!
  expect(shifted.x - portrait.x).toBeCloseTo(portrait.width * 0.15, 0)
  expect((await saved(page)).map).toEqual(camera)
  expect((await saved(page)).routes).toHaveLength(0)
  await page.getByRole('button', { name: 'Reset editing view' }).click()
  expect(await page.getByTestId('print-frame').boundingBox()).toEqual(portrait)
  await stroke(page, [[0.21, 0.28], [0.45, 0.34], [0.37, 0.51]])
  await stroke(page, [[0.63, 0.64], [0.78, 0.72]])
  await expect.poll(async () => (await saved(page)).routes.length).toBe(2)

  await page.getByRole('button', { name: 'Add stop' }).click()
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
  await page.getByRole('tab', { name: 'Stops' }).click()
  await page.getByRole('button', { name: 'Delete stop 1' }).click()
  await expect.poll(async () => (await saved(page)).stops.length).toBe(0)
  await page.getByRole('button', { name: 'Undo', exact: true }).click()
  await expect.poll(async () => (await saved(page)).stops.length).toBe(1)
  await page.getByRole('button', { name: 'Redo', exact: true }).click()
  await expect.poll(async () => (await saved(page)).stops.length).toBe(0)
  await page.getByRole('button', { name: 'Undo', exact: true }).click()

  const before = await saved(page)
  await page.getByRole('tab', { name: 'Paper' }).click()
  await page.getByLabel('Paper size').selectOption('A4')
  await page.getByRole('button', { name: 'Landscape' }).click()
  await page.getByRole('tab', { name: 'Map', exact: true }).click()
  await page.getByRole('button', { name: 'Liberty', exact: true }).click()
  await expect(page.getByTestId('print-frame')).toHaveAttribute('data-map-status', 'ready')
  const styled = JSON.parse((await content(await downloadFile(page, 'Save project'))).toString()) as Project
  expect(styled.map.styleId).toBe('liberty')
  await page.getByRole('tab', { name: 'Route', exact: true }).click()
  await page.getByRole('button', { name: 'Solid', exact: true }).click()
  await page.getByRole('button', { name: 'Petrol', exact: true }).click()
  await page.getByRole('button', { name: 'Set print frame' }).click()
  await stroke(page, [[0.5, 0.5], [0.58, 0.56]])
  await page.getByRole('button', { name: 'Zoom in' }).click()
  await expect.poll(async () => (await saved(page)).map.zoom).toBeGreaterThan(before.map.zoom + 0.8)
  const current = await saved(page)
  expect(current.routes).toEqual(before.routes)
  expect(current.map.center).not.toEqual(before.map.center)
  await page.setViewportSize({ width: 320, height: 720 })
  await expect(page.getByTestId('print-frame')).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
  const exportButton = (await page.getByRole('button', { name: 'Export PNG' }).boundingBox())!
  expect(exportButton.x + exportButton.width).toBeLessThan(320)

  const backup = await content(await downloadFile(page, 'Save project'))
  const exported = JSON.parse(backup.toString()) as Project
  expect(exported.routes).toEqual(before.routes)
  expect(exported.stops).toEqual(current.stops)
  expect(exported.map).toEqual(current.map)
  await page.getByRole('button', { name: 'Delete route' }).click()
  await expect.poll(async () => (await saved(page)).routes.length).toBe(0)
  await page.getByLabel('Project file').setInputFiles({ name: 'backup.json', mimeType: 'application/json', buffer: backup })
  await expect(page.getByText('Project opened.', { exact: true })).toBeVisible()
  await expect.poll(() => saved(page)).toEqual(exported)
  await page.reload()
  await expect(page.getByLabel('Paper size')).toHaveValue('A4')
  expect(await saved(page)).toEqual(exported)
})

test('renders the same map and overlays at both print resolutions', async ({ page }) => {
  await open(page)
  await page.getByLabel('Paper size').selectOption('A5')
  await page.getByRole('button', { name: 'Draw route' }).click()
  await page.getByRole('tab', { name: 'Route', exact: true }).click()
  await page.getByRole('button', { name: 'Solid', exact: true }).click()
  await stroke(page, [[0.2, 0.33], [0.5, 0.33], [0.7, 0.33]])
  await page.getByRole('button', { name: 'Add stop' }).click()
  await page.getByRole('tab', { name: 'Stops' }).click()
  await page.getByLabel('Numbering', { exact: true }).uncheck()
  const stop = await framePoint(page, 0.66, 0.61)
  await page.mouse.click(stop.x, stop.y)
  const paper = page.getByTestId('print-frame')
  const preview = PNG.sync.read(await paper.screenshot())
  const file = await downloadFile(page, 'Export PNG')
  expect(file.suggestedFilename()).toBe('travel-map-a5-300dpi.png')
  const standard = inspectPng(await content(file), 2480, 1748, 300)
  await page.getByRole('tab', { name: 'Paper' }).click()
  await page.getByRole('button', { name: '600 dpi' }).click()
  const high = inspectPng(await content(await downloadFile(page, 'Export PNG')), 4961, 3496, 600)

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
  await page.getByLabel('Project file').setInputFiles({ name: 'invalid.json', mimeType: 'application/json', buffer: Buffer.from('{') })
  await expect(page.getByRole('alert')).toContainText('does not contain valid JSON')
  const large = { ...defaultProject, paper: { preset: 'custom', widthMm: 1000, heightMm: 1000, dpi: 600 } }
  await page.getByLabel('Project file').setInputFiles({ name: 'large.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(large)) })
  await page.getByRole('button', { name: 'Export PNG' }).click()
  await expect(page.getByRole('alert')).toContainText('graphics or memory limits')
  await page.getByLabel('Paper size').selectOption('A4')
  await page.getByRole('button', { name: '300 dpi' }).click()
  missingTiles = true
  await page.getByRole('button', { name: 'Export PNG' }).click()
  await expect(page.getByRole('alert')).toContainText('could not be loaded for export')
})

test('exports real OpenFreeMap tiles, symbols and labels', async ({ page }) => {
  test.skip(process.env.ROUTE_TEST_LIVE !== '1', 'Uses the live OpenFreeMap endpoint')
  await open(page, false)
  const preview = PNG.sync.read(await page.getByTestId('print-frame').screenshot())
  const pixels = inspectPng(await content(await downloadFile(page, 'Export PNG')), 3508, 2480, 300)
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

test('exports without the info container and provides separate map credits', async ({ page }) => {
  await open(page)
  await page.getByLabel('Paper size').selectOption('A5')
  const normal = inspectPng(await content(await downloadFile(page, 'Export PNG')), 2480, 1748, 300)
  await page.getByRole('checkbox', { name: 'No info Container', exact: true }).check()
  const clean = inspectPng(await content(await downloadFile(page, 'Export PNG')), 2480, 1748, 300)
  const mapColor = [240, 243, 231]
  expect(normal(0.98, 0.97)).not.toEqual(mapColor)
  expect(clean(0.98, 0.97)).toEqual(mapColor)
  expect(clean(0.37, 0.51)).toEqual(normal(0.37, 0.51))
  await expect(page.getByRole('link', { name: '© OpenStreetMap contributors' })).toBeVisible()
  const credits = await content(await downloadFile(page, 'Download map credits'))
  expect(credits.toString()).toContain('https://www.openstreetmap.org/copyright')
  await page.reload()
  await expect(page.getByRole('checkbox', { name: 'No info Container', exact: true })).toBeChecked()
})

test.describe('mobile editing', () => {
  test.use({ viewport: { width: 320, height: 720 }, hasTouch: true, isMobile: true })

  test('pans and zooms the mobile map while preserving the exported frame and settings tabs', async ({ page }) => {
    await open(page)
    const frame = page.getByTestId('print-frame')
    const tabs = page.getByRole('tablist', { name: 'Settings' })
    await expect(tabs).toBeInViewport()
    expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBe(720)
    await expect(page.getByRole('tabpanel', { name: 'Paper' })).toBeVisible()
    await page.getByLabel('Paper size').selectOption('A5')
    await tabs.getByRole('tab', { name: 'Paper' }).focus()
    await page.keyboard.press('ArrowRight')
    await expect(tabs.getByRole('tab', { name: 'Map', exact: true })).toHaveAttribute('aria-selected', 'true')
    await expect(page.getByRole('tabpanel', { name: 'Map', exact: true })).toBeVisible()
    await expect(page.getByRole('tabpanel', { name: 'Paper' })).toHaveCount(0)

    await expect.poll(async () => (await saved(page))?.map).toBeDefined()
    const original = (await saved(page)).map
    await expect(page.getByRole('button', { name: 'Navigate map' })).toHaveAttribute('aria-pressed', 'true')
    await expect(frame).toHaveAttribute('data-frame-locked', 'true')
    const originalFrame = (await frame.boundingBox())!
    const workspace = page.getByTestId('map-workspace')
    const bounds = (await workspace.boundingBox())!
    const originalPng = PNG.sync.read(await content(await downloadFile(page, 'Export PNG')))
    await expect(page.getByText('Print frame locked', { exact: true })).toBeVisible()

    const client = await page.context().newCDPSession(page)
    async function moveFingers(from: number[], to: number[], y: number) {
      const touchPoints = (positions: number[]) => positions.map((x, index) => ({
        x: bounds.x + x * bounds.width, y: bounds.y + y * bounds.height, id: index + 1,
      }))
      await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: touchPoints(from) })
      await client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: touchPoints(to) })
      await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    }

    await moveFingers([0.45], [0.55], 0.55)
    expect((await frame.boundingBox())!.x - originalFrame.x).toBeCloseTo(bounds.width * 0.1, 0)
    expect((await saved(page)).map).toEqual(original)
    expect((await saved(page)).stops).toHaveLength(0)
    await page.getByRole('button', { name: 'Reset editing view' }).tap()
    await expect.poll(() => frame.boundingBox()).toEqual(originalFrame)
    await page.getByRole('button', { name: 'Draw route' }).tap()
    await expect(page.getByRole('button', { name: 'Draw route' })).toHaveAttribute('aria-pressed', 'true')

    // Start the pinch in the gray map to the right of the toolbar.
    await moveFingers([0.81, 0.97], [0.79, 0.99], 0.09)
    await expect.poll(async () => Number(await frame.getAttribute('data-editing-zoom'))).toBeCloseTo(1.25)
    const expanded = (await frame.boundingBox())!
    expect(expanded.width / originalFrame.width).toBeCloseTo(1.25)
    const anchorX = bounds.x + 0.89 * bounds.width
    const anchorY = bounds.y + 0.09 * bounds.height
    expect(Math.abs(expanded.x - (anchorX + (originalFrame.x - anchorX) * 1.25))).toBeLessThan(1)
    expect(Math.abs(expanded.y - (anchorY + (originalFrame.y - anchorY) * 1.25))).toBeLessThan(1)

    const view = PNG.sync.read(await workspace.screenshot())
    const colorAt = (x: number, y: number) => {
      const offset = (Math.round(view.height * y) * view.width + Math.round(view.width * x)) * 4
      return [...view.data.subarray(offset, offset + 3)]
    }
    const outside = colorAt(0.82, 0.1)
    expect(outside[0]).toBe(outside[1])
    expect(outside[1]).toBe(outside[2])
    expect(colorAt(0.82, 0.4)).toEqual([240, 243, 231])

    await moveFingers([0.4, 0.6], [0.5, 0.7], 0.45)
    const shifted = (await frame.boundingBox())!
    expect(shifted.x - expanded.x).toBeCloseTo(bounds.width * 0.1, 0)
    expect(shifted.y).toBeCloseTo(expanded.y)
    expect(shifted.width).toBeCloseTo(expanded.width, 0)
    expect((await saved(page)).routes).toHaveLength(0)

    await moveFingers([0.4, 0.6], [0.27, 0.77], 0.48)
    await expect.poll(async () => Number(await frame.getAttribute('data-editing-zoom'))).toBeGreaterThan(3)
    const cropped = (await frame.boundingBox())!
    expect(cropped.x).toBeLessThan(bounds.x)
    expect(cropped.y).toBeLessThan(bounds.y)
    expect(cropped.x + cropped.width).toBeGreaterThan(bounds.x + bounds.width)
    expect(cropped.y + cropped.height).toBeGreaterThan(bounds.y + bounds.height)
    const centeredPinchX = bounds.x + bounds.width * 0.5
    expect(cropped.x - (centeredPinchX + (shifted.x - centeredPinchX) * 2.5)).toBeCloseTo(bounds.width * 0.02, 0)
    const editingPng = PNG.sync.read(await content(await downloadFile(page, 'Export PNG')))
    expect([editingPng.width, editingPng.height]).toEqual([originalPng.width, originalPng.height])
    expect(Buffer.compare(editingPng.data, originalPng.data)).toBe(0)

    await moveFingers([0.25, 0.75], [0.44, 0.56], 0.48)
    await expect(frame).toHaveAttribute('data-editing-zoom', '1')
    expect(await frame.boundingBox()).toEqual(originalFrame)

    await page.getByRole('button', { name: 'Zoom in' }).tap()
    await expect(frame).toHaveAttribute('data-editing-zoom', '2')
    await stroke(page, [[0.38, 0.45], [0.61, 0.49]])
    await expect.poll(async () => (await saved(page)).routes.length).toBe(1)
    await page.getByRole('button', { name: 'Add stop' }).tap()
    await expect(frame).toHaveAttribute('data-frame-locked', 'true')
    await page.getByRole('button', { name: 'Reset editing view' }).tap()
    await moveFingers([0.57, 0.77], [0.47, 0.67], 0.6)
    await expect(frame).toHaveAttribute('data-editing-zoom', '1')
    expect((await frame.boundingBox())!.x - originalFrame.x).toBeCloseTo(-bounds.width * 0.1, 0)
    expect((await saved(page)).stops).toHaveLength(0)
    const stop = await framePoint(page, 0.52, 0.57)
    await page.touchscreen.tap(stop.x, stop.y)
    await expect.poll(async () => (await saved(page)).stops.length).toBe(1)
    expect((await saved(page)).map).toEqual(original)
    const exported = JSON.parse((await content(await downloadFile(page, 'Save project'))).toString()) as Project
    expect(exported.map).toEqual(original)

    await page.getByRole('button', { name: 'Set print frame' }).tap()
    await expect(frame).toHaveAttribute('data-frame-locked', 'false')
    await expect(frame).toHaveAttribute('data-editing-zoom', '1')
    expect(await frame.boundingBox()).toEqual(originalFrame)
    expect((await saved(page)).map).toEqual(original)
    await page.getByRole('button', { name: 'Zoom in' }).tap()
    await expect.poll(async () => (await saved(page)).map.zoom).toBeGreaterThan(original.zoom)

    await page.setViewportSize({ width: 720, height: 360 })
    await expect(tabs).toBeInViewport()
    expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBe(360)
  })
})
