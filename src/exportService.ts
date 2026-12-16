import { designSize } from './printFrame'
import { pixels, type Project } from './project'
import { createMap, strictExportTiles, waitForMap } from './mapRenderer'
import { embedPngDpi } from './png'

const pixelBudget = 72_000_000

function unsupported() {
  return new Error('Diese Auflösung übersteigt die Grafik- oder Speichergrenzen des Browsers. Wähle 300 dpi oder ein kleineres Format.')
}

export async function exportPng(project: Project, draw?: (context: CanvasRenderingContext2D, map: ReturnType<typeof createMap>) => void) {
  const target = pixels(project.paper)
  const design = designSize(project.paper)
  const pixelRatio = Math.max(target.width / design.width, target.height / design.height)
  const width = Math.ceil(design.width * pixelRatio)
  const height = Math.ceil(design.height * pixelRatio)
  if (width * height > pixelBudget) throw unsupported()

  const container = document.createElement('div')
  Object.assign(container.style, {
    position: 'fixed', left: '-10000px', top: '0',
    width: `${design.width}px`, height: `${design.height}px`, pointerEvents: 'none',
  })
  document.body.append(container)
  let map: ReturnType<typeof createMap> | undefined
  let output: HTMLCanvasElement | undefined
  try {
    map = createMap(container, project.map, {
      pixelRatio: 1,
      transformRequest: strictExportTiles,
      canvasContextAttributes: { contextType: 'webgl2', preserveDrawingBuffer: true },
      maxCanvasSize: [width, height],
    })
    const canvas = map.getCanvas()
    const gl = canvas.getContext('webgl2')
    if (!gl) throw new Error('Für den Export ist WebGL 2 erforderlich.')
    const limit = Math.min(gl.getParameter(gl.MAX_TEXTURE_SIZE), gl.getParameter(gl.MAX_RENDERBUFFER_SIZE))
    const [viewportWidth, viewportHeight] = gl.getParameter(gl.MAX_VIEWPORT_DIMS) as Int32Array
    if (width > Math.min(limit, viewportWidth) || height > Math.min(limit, viewportHeight)) throw unsupported()

    function verifyBuffer() {
      if (!gl || gl.isContextLost()) throw new Error('Die Grafikverbindung (WebGL) ging während des Exports verloren.')
      if (gl.drawingBufferWidth < target.width || gl.drawingBufferHeight < target.height) throw unsupported()
    }
    map.setPixelRatio(pixelRatio)
    verifyBuffer()
    await waitForMap(map)
    verifyBuffer()

    output = document.createElement('canvas')
    output.width = target.width
    output.height = target.height
    const context = output.getContext('2d')
    if (!context) throw unsupported()
    context.drawImage(canvas, 0, 0, target.width, target.height)
    // An unallocated canvas can appear valid until the first read.
    if (context.getImageData(0, 0, 1, 1).data[3] === 0) throw unsupported()
    context.scale(target.width / design.width, target.height / design.height)
    draw?.(context, map)
    const encoded = await new Promise<Blob>((resolve, reject) => {
      output!.toBlob((blob) => blob ? resolve(blob) : reject(unsupported()), 'image/png')
    })
    return await embedPngDpi(encoded, project.paper.dpi)
  } finally {
    if (output) output.width = output.height = 0
    map?.remove()
    container.remove()
  }
}
