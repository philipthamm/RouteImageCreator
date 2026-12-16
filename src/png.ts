const pngSignature = [137, 80, 78, 71, 13, 10, 26, 10]
const physSize = 21

function crc32(bytes: Uint8Array) {
  let crc = 0xffffffff
  for (const byte of bytes) {
    crc ^= byte
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0)
  }
  return (crc ^ 0xffffffff) >>> 0
}

export async function embedPngDpi(image: Blob, dpi: number) {
  const bytes = new Uint8Array(await image.arrayBuffer())
  const chunks = new DataView(bytes.buffer)
  if (!pngSignature.every((value, index) => bytes[index] === value)) throw new Error('PNG konnte nicht kodiert werden.')

  const phys = new Uint8Array(physSize)
  const data = new DataView(phys.buffer)
  const pixelsPerMetre = Math.round(dpi / 0.0254)
  data.setUint32(0, 9)
  phys.set([112, 72, 89, 115], 4)
  data.setUint32(8, pixelsPerMetre)
  data.setUint32(12, pixelsPerMetre)
  data.setUint8(16, 1)
  data.setUint32(17, crc32(phys.subarray(4, 17)))

  // Put pHYs after IHDR and discard any browser-provided pHYs.
  const parts: BlobPart[] = [image.slice(0, 8)]
  let offset = 8
  while (offset + 12 <= bytes.length) {
    const size = chunks.getUint32(offset)
    const end = offset + size + 12
    if (end > bytes.length) break
    const type = String.fromCharCode(...bytes.subarray(offset + 4, offset + 8))
    if (type !== 'pHYs') parts.push(image.slice(offset, end))
    if (type === 'IHDR') parts.push(phys)
    if (type === 'IEND') return new Blob(parts, { type: 'image/png' })
    offset = end
  }
  throw new Error('Das erzeugte PNG ist unvollständig.')
}
