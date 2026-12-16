import { addProtocol, Map, setWorkerUrl, type MapOptions } from 'maplibre-gl'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'
import { maxZoom, minZoom, styleUrl, type Project } from './project'

setWorkerUrl(workerUrl)

// MapLibre treats a 404 tile as empty. A print export needs to report it.
const exportProtocol = 'route-export'
addProtocol(exportProtocol, async ({ url }, { signal }) => {
  const response = await fetch(url.replace(`${exportProtocol}://`, 'https://'), { signal })
  if (!response.ok) throw new Error(`Map tile could not be loaded (HTTP ${response.status}).`)
  return { data: await response.arrayBuffer() }
})

export const strictExportTiles: MapOptions['transformRequest'] = (url, type) => ({
  url: type === "Tile" && url.startsWith('https://')
    ? url.replace('https://', `${exportProtocol}://`)
    : url,
})

export function mapStyleTransform(showLabels: boolean): MapOptions['transformStyle'] {
  if (showLabels) return undefined
  return (_previous, style) => ({
    ...style,
    layers: style.layers
      // These label layers include road shields and settlement dots as icons.
      .filter((layer) => !(layer.type === 'symbol'
        && (layer['source-layer'] === 'transportation_name' || layer['source-layer'] === 'place')))
      .map((layer) => layer.type === 'symbol' && layer.layout?.['text-field'] !== undefined
        ? { ...layer, layout: { ...layer.layout, 'text-field': '' } }
        : layer),
  })
}

export function createMap(container: HTMLElement, map: Project['map'], options: Partial<MapOptions> = {}) {
  return new Map({
    container, style: styleUrl(map.styleId), center: map.center, zoom: map.zoom,
    transformStyle: mapStyleTransform(map.showLabels),
    attributionControl: false, bearing: 0, pitch: 0, maxPitch: 0,
    fadeDuration: 0, refreshExpiredTiles: false, trackResize: false,
    minZoom, maxZoom, interactive: false,
    canvasContextAttributes: { contextType: 'webgl2' },
    ...options,
  })
}

export function waitForMap(map: Map, timeout = 40_000): Promise<void> {
  return new Promise((resolve, reject) => {
    const canvas = map.getCanvas()
    function cleanup() {
      clearTimeout(timer)
      canvas.removeEventListener('webglcontextlost', contextLost)
      map.off('idle', ready)
      map.off('error', failed)
    }
    function ready() {
      cleanup()
      resolve()
    }
    function failed(event: object) {
      cleanup()
      reject(new Error('Map data, fonts, or symbols could not be loaded for export.', { cause: "error" in event ? event.error : event }))
    }
    function contextLost() {
      cleanup()
      reject(new Error('The WebGL context was lost during export.'))
    }
    const timer = window.setTimeout(() => {
      cleanup()
      reject(new Error('Map loading timed out. Try exporting again.'))
    }, timeout)
    canvas.addEventListener('webglcontextlost', contextLost)
    map.on('error', failed)
    map.on('idle', ready)
  })
}
