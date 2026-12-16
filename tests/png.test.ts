import { expect, it } from 'vitest'
import { PNG } from 'pngjs'
import { embedPngDpi } from '../src/png'

it('inserts a single valid pHYs chunk that replaces the former resolution', async () => {
  const png = new PNG({ width: 2, height: 4 })
  png.data.fill(255)
  const source = new Blob([new Uint8Array(PNG.sync.write(png))])
  const result = await embedPngDpi(await embedPngDpi(source, 300), 600)
  const bytes = Buffer.from(await result.arrayBuffer())
  const start = bytes.indexOf('pHYs')
  expect(start).toBeGreaterThan(0)
  expect(bytes.indexOf('pHYs', start + 1)).toBe(-1)
  expect(bytes.readUInt32BE(start + 4)).toBe(23622)
  expect(bytes.readUInt32BE(start + 8)).toBe(23622)
  expect(bytes.readUInt8(start + 12)).toBe(1)
  expect(PNG.sync.read(bytes).height).toBe(4)
})
