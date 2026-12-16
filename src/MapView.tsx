import { useLayoutEffect, useMemo, useRef, useState, type RefObject, type ReactNode } from 'react'
import type { Map } from 'maplibre-gl'
import { Plus, Minus, RefreshCw } from 'lucide-react'
import { createMap } from './mapRenderer'
import { designSize, fitFrame } from './printFrame'
import { maxZoom, minZoom, styleUrl, wrapLongitude, type Camera, type Project, type Tool } from './project'
import { RouteEditor, type EditCallbacks } from './RouteEditor'

export interface MapController {
  snapshot: () => Camera
}

interface Props extends EditCallbacks {
  project: Project
  selected: string | null
  tool: Tool
  controller: RefObject<MapController | null>
  onCamera: (camera: Camera) => void
  onReady: (ready: boolean) => void
  toolbar: ReactNode
}

function cameraOf(map: Map, offset = 0): Camera {
  const { lng, lat } = map.getCenter()
  return { center: [wrapLongitude(lng), lat], zoom: Math.min(maxZoom, Math.max(minZoom, map.getZoom() - offset)) }
}

function sameCamera(a: Camera, b: Camera) {
  return Math.abs(a.zoom - b.zoom) < 1e-8 && a.center.every((value, i) => Math.abs(value - b.center[i]) < 1e-8)
}

export function MapView(props: Props) {
  const { project, selected, tool, controller } = props
  const stage = useRef<HTMLDivElement>(null)
  const contextElement = useRef<HTMLDivElement>(null)
  const printElement = useRef<HTMLDivElement>(null)
  const [dimensions, setDimensions] = useState({ width: 0, height: 0 })
  const [maps, setMaps] = useState<{ context: Map; print: Map } | null>(null)
  const [status, setStatus] = useState('loading')
  const [revision, retry] = useState(0)
  const latest = useRef(props)
  const applying = useRef(false)
  const offset = useRef(0)
  const style = useRef(project.map.styleId)
  const error = useRef(false)
  latest.current = props

  const { widthMm, heightMm } = project.paper
  const design = useMemo(() => designSize(project.paper), [widthMm, heightMm])
  const frame = fitFrame(dimensions.width, dimensions.height, project.paper)
  const scale = frame.width / design.width
  const loaded = status === 'ready'
  const measurable = dimensions.width > 0 && dimensions.height > 0

  useLayoutEffect(() => {
    const element = stage.current!
    const read = () => setDimensions({ width: element.clientWidth, height: element.clientHeight })
    read()
    const observer = new ResizeObserver(read)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  useLayoutEffect(() => {
    if (!measurable) return
    const { project: current } = latest.current
    let context: Map | undefined
    let print: Map | undefined
    error.current = false
    setStatus('loading')
    latest.current.onReady(false)
    try {
      print = createMap(printElement.current!, current.map)
      context = createMap(contextElement.current!, current.map, {
        interactive: true, dragRotate: false, touchPitch: false, pitchWithRotate: false,
        minZoom: -2, maxZoom: 24,
      })
      context.touchZoomRotate.disableRotation()
      context.keyboard.disableRotation()
    } catch {
      context?.remove()
      print?.remove()
      setMaps(null)
      setStatus('webgl')
      return
    }
    const preview = print
    const surrounding = context
    style.current = current.map.styleId
    function syncPrint() {
      if (applying.current) return
      preview.jumpTo(cameraOf(surrounding, offset.current))
    }
    function publishCamera() {
      if (applying.current) return
      const camera = cameraOf(preview)
      latest.current.onCamera(camera)
    }
    function markReady() {
      if (!error.current) {
        setStatus('ready')
        latest.current.onReady(true)
      }
    }
    function markFailed() {
      error.current = true
      setStatus('failed')
      latest.current.onReady(false)
    }
    function contextLost() {
      error.current = true
      setStatus('webgl')
      latest.current.onReady(false)
    }
    preview.on('idle', markReady)
    preview.on('error', markFailed)
    for (const map of [preview, surrounding]) map.getCanvas().addEventListener('webglcontextlost', contextLost)
    surrounding.on('error', () => { /* The paper preview reports data failures independently. */ })
    surrounding.on('move', syncPrint)
    surrounding.on('moveend', publishCamera)
    surrounding.getCanvas().setAttribute('aria-label', 'Interaktive Karte')
    controller.current = { snapshot: () => cameraOf(preview) }
    setMaps({ context, print })

    return () => {
      controller.current = null
      preview.remove()
      surrounding.remove()
    }
  }, [measurable, revision, controller])

  useLayoutEffect(() => {
    if (!maps) return
    const { context, print } = maps
    const requestedCamera = latest.current.project.map
    applying.current = true
    try {
      offset.current = Math.log2(Math.max(scale, 0.001))
      context.resize()
      print.setPixelRatio(Math.min(3, Math.max(0.5, scale * (window.devicePixelRatio || 1))))
      print.jumpTo(requestedCamera)
      const camera = cameraOf(print)
      context.jumpTo({ center: camera.center, zoom: camera.zoom + offset.current })
    } finally {
      applying.current = false
    }
  }, [maps, design, dimensions, scale])

  useLayoutEffect(() => {
    if (!maps) return
    const { context, print } = maps
    if (project.map.styleId !== style.current) {
      style.current = project.map.styleId
      error.current = false
      setStatus('loading')
      latest.current.onReady(false)
      print.setStyle(styleUrl(style.current), { diff: false })
      context.setStyle(styleUrl(style.current), { diff: false })
    }
    if (sameCamera(project.map, cameraOf(print))) return
    applying.current = true
    try {
      print.jumpTo(project.map)
      const camera = cameraOf(print)
      context.jumpTo({ center: camera.center, zoom: camera.zoom + offset.current })
    } finally {
      applying.current = false
    }
  }, [maps, project.map])

  useLayoutEffect(() => {
    const context = maps?.context
    if (!context) return
    context.stop()
    const handlers = [context.dragPan, context.scrollZoom, context.boxZoom, context.doubleClickZoom, context.touchZoomRotate, context.keyboard]
    for (const handler of handlers) {
      if (tool === 'pan') handler.enable()
      else handler.disable()
    }
    context.touchZoomRotate.disableRotation()
  }, [maps, tool])

  return <div ref={stage} className={`map-stage mode-${tool}`}>
    <div ref={contextElement} className="surrounding-map" />
    {measurable && <div
      className="paper-frame"
      data-testid="print-frame"
      data-map-status={status}
      style={{ width: frame.width, height: frame.height }}
    >
      <div className="paper-content" style={{
        width: design.width, height: design.height,
        transform: `scale(${scale}, ${frame.height / design.height})`,
      }}>
        <div ref={printElement} className="print-map" aria-hidden="true" />
        <RouteEditor {...props} map={maps?.print ?? null} size={design} scale={scale} project={project} selected={selected} tool={tool} ready={loaded} />
      </div>
      <span className="frame-corner top-left" /><span className="frame-corner top-right" />
      <span className="frame-corner bottom-left" /><span className="frame-corner bottom-right" />
    </div>}
    {props.toolbar}
    <div className="zoom-controls" role="group" aria-label="Kartenzoom">
      <button type="button" className="icon-button" title="Vergrößern" aria-label="Vergrößern" disabled={!loaded || tool !== 'pan'} onClick={() => maps?.context.zoomIn({ duration: 180 })}><Plus size={19} /></button>
      <button type="button" className="icon-button" title="Verkleinern" aria-label="Verkleinern" disabled={!loaded || tool !== 'pan'} onClick={() => maps?.context.zoomOut({ duration: 180 })}><Minus size={19} /></button>
    </div>
    {!loaded && <div className="map-status" role="status">
      {status === 'loading' ? <><span className="spinner" />Karte wird geladen</> : <>
        <span>{status === 'webgl' ? 'WebGL 2 ist nicht verfügbar oder die Grafikverbindung wurde unterbrochen.' : 'Kartendaten konnten nicht geladen werden.'}</span>
        <button type="button" className="secondary-button retry-button" onClick={() => retry((n) => n + 1)}><RefreshCw size={15} /> Erneut laden</button>
      </>}
    </div>}
  </div>
}
