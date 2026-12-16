import { useLayoutEffect, useMemo, useRef, useState, type RefObject, type ReactNode } from 'react'
import type { Map } from 'maplibre-gl'
import { Lock, Plus, Minus, RefreshCw, RotateCcw } from 'lucide-react'
import type { Point } from './geometry'
import { fullView, inspectionCamera, inspectionLimit, maxInspectionZoom, zoomInspection, type Inspection } from './inspection'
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
  const frameElement = useRef<HTMLDivElement>(null)
  const printCamera = useRef<Camera>({ center: project.map.center, zoom: project.map.zoom })
  const [inspection, setInspection] = useState(fullView)
  const pinchOrigin = useRef<{ anchor: Point; view: Inspection } | null>(null)
  const wasEditing = useRef(tool !== 'pan')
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
  const editing = tool !== 'pan'
  const zoomLimit = inspectionLimit(project.map.zoom)
  const zoomCenter = { x: 0.5, y: 0.5 }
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
      printCamera.current = { center: current.map.center, zoom: current.map.zoom }
      print = createMap(printElement.current!, current.map, { maxZoom: maxInspectionZoom })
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
      if (applying.current || latest.current.tool !== 'pan') return
      preview.jumpTo(cameraOf(surrounding, offset.current))
      printCamera.current = cameraOf(preview)
    }
    function publishCamera() {
      if (applying.current || latest.current.tool !== 'pan') return
      latest.current.onCamera(printCamera.current)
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
    surrounding.getCanvas().setAttribute('aria-label', 'Interactive map')
    controller.current = { snapshot: () => printCamera.current }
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
    applying.current = true
    try {
      offset.current = Math.log2(Math.max(scale, 0.001))
      context.resize()
      print.setPixelRatio(Math.min(3, Math.max(0.5, scale * (window.devicePixelRatio || 1))))
      const camera = printCamera.current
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
    if (sameCamera(project.map, printCamera.current)) return
    applying.current = true
    try {
      printCamera.current = { center: project.map.center, zoom: project.map.zoom }
      const camera = printCamera.current
      context.jumpTo({ center: camera.center, zoom: camera.zoom + offset.current })
    } finally {
      applying.current = false
    }
  }, [maps, project.map])

  useLayoutEffect(() => {
    if (!maps) return
    const view = editing ? inspection : fullView
    const camera = inspectionCamera(printCamera.current, design, view)
    maps.print.jumpTo(camera)
  }, [maps, design, dimensions, project.map, inspection, editing])

  useLayoutEffect(() => {
    if (editing) return
    pinchOrigin.current = null
    setInspection(fullView)
  }, [editing])

  useLayoutEffect(() => {
    const context = maps?.context
    if (!context) return
    const enteringEdit = editing && !wasEditing.current
    wasEditing.current = editing
    context.stop()
    // Preserve the last visible frame even if the user switches tools during a pan animation.
    if (enteringEdit && !sameCamera(printCamera.current, latest.current.project.map)) {
      latest.current.onCamera(printCamera.current)
    }
    const handlers = [context.dragPan, context.scrollZoom, context.boxZoom, context.doubleClickZoom, context.touchZoomRotate, context.keyboard]
    for (const handler of handlers) {
      if (tool === 'pan') handler.enable()
      else handler.disable()
    }
    context.touchZoomRotate.disableRotation()
  }, [maps, tool, editing])

  function frameAnchor(point: Point) {
    const rect = frameElement.current!.getBoundingClientRect()
    return { x: (point.x - rect.left) / rect.width, y: (point.y - rect.top) / rect.height }
  }

  function startPinch(point: Point) {
    pinchOrigin.current = { anchor: frameAnchor(point), view: inspection }
  }

  function zoomPinch(factor: number) {
    const origin = pinchOrigin.current
    if (origin && editing) setInspection(zoomInspection(origin.view, origin.anchor, factor, zoomLimit))
  }

  useLayoutEffect(() => {
    const frame = frameElement.current
    if (!editing || !loaded || !frame) return
    function wheel(event: WheelEvent) {
      if (event.ctrlKey || !event.deltaY) return
      event.preventDefault()
      const anchor = frameAnchor({ x: event.clientX, y: event.clientY })
      const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 300 : 1
      setInspection((current) => zoomInspection(current, anchor, 2 ** (-event.deltaY * unit / 260), zoomLimit))
    }
    frame.addEventListener('wheel', wheel, { passive: false })
    return () => frame.removeEventListener('wheel', wheel)
  }, [editing, loaded, zoomLimit])

  function adjustZoom(step: number) {
    if (editing) {
      setInspection((current) => zoomInspection(current, zoomCenter, step > 0 ? 2 : 0.5, zoomLimit))
    } else if (step > 0) {
      maps?.context.zoomIn({ duration: 180 })
    } else {
      maps?.context.zoomOut({ duration: 180 })
    }
  }

  return <div ref={stage} className={`map-stage mode-${tool}`}>
    <div ref={contextElement} className="surrounding-map" inert={editing} />
    {measurable && <div
      ref={frameElement}
      className="paper-frame"
      data-testid="print-frame"
      data-map-status={status}
      data-frame-locked={editing}
      data-editing-zoom={editing ? inspection.scale : 1}
      style={{ width: frame.width, height: frame.height }}
    >
      <div className="paper-content" style={{
        width: design.width, height: design.height,
        transform: `scale(${scale}, ${frame.height / design.height})`,
      }}>
        <div ref={printElement} className="print-map" aria-hidden="true" />
        <RouteEditor {...props} map={maps?.print ?? null} size={design} scale={scale} project={project} selected={selected} tool={tool} ready={loaded} onPinchStart={startPinch} onPinch={zoomPinch} />
      </div>
      <span className="frame-corner top-left" /><span className="frame-corner top-right" />
      <span className="frame-corner bottom-left" /><span className="frame-corner bottom-right" />
    </div>}
    {props.toolbar}
    {editing && <div className="frame-lock">
      <Lock size={13} aria-hidden="true" />
      <span>Print frame locked{inspection.scale > 1 && ` · ${Math.round(inspection.scale * 100)}%`}</span>
    </div>}
    <div className="zoom-controls" role="group" aria-label="Map zoom">
      <button type="button" className="icon-button" title="Zoom in" aria-label="Zoom in"
        disabled={!loaded || (editing && inspection.scale >= zoomLimit)} onClick={() => adjustZoom(1)}><Plus size={19} /></button>
      <button type="button" className="icon-button" title="Zoom out" aria-label="Zoom out"
        disabled={!loaded || (editing && inspection.scale <= 1)} onClick={() => adjustZoom(-1)}><Minus size={19} /></button>
      {editing && inspection.scale > 1 && <button type="button" className="icon-button" title="Reset editing zoom"
        aria-label="Reset editing zoom" onClick={() => setInspection(fullView)}><RotateCcw size={17} /></button>}
    </div>
    {!loaded && <div className="map-status" role="status">
      {status === 'loading' ? <><span className="spinner" />Loading map</> : <>
        <span>{status === 'webgl' ? 'WebGL 2 is unavailable or the graphics context was lost.' : 'Map data could not be loaded.'}</span>
        <button type="button" className="secondary-button retry-button" onClick={() => retry((n) => n + 1)}><RefreshCw size={15} /> Retry</button>
      </>}
    </div>}
  </div>
}
