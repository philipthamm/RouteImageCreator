import { useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type RefObject, type ReactNode } from 'react'
import type { Map } from 'maplibre-gl'
import { Lock, Plus, Minus, RefreshCw, RotateCcw } from 'lucide-react'
import type { Point } from './geometry'
import { fullView, inspectionCamera, inspectionLimit, maxInspectionZoom, navigateInspection, type Inspection } from './inspection'
import { createMap, mapStyleTransform } from './mapRenderer'
import { designSize, fitFrame, type Frame } from './printFrame'
import { maxLatitude, maxZoom, nearestLongitude, styleUrl, wrapLongitude,
  type Camera, type Coordinate, type LabelStyle, type Project, type Tool } from './project'
import { RouteEditor, type EditCallbacks } from './RouteEditor'

export interface MapController {
  snapshot: () => Camera
  pastePosition: (anchor: Coordinate) => Coordinate
}

interface Props extends EditCallbacks {
  project: Project
  selected: string | null
  labelStyle: LabelStyle
  tool: Tool
  controller: RefObject<MapController | null>
  onCamera: (camera: Camera) => void
  onReady: (ready: boolean) => void
  toolbar: ReactNode
}

function cameraOf(map: Map): Camera {
  const { lng, lat } = map.getCenter()
  return { center: [wrapLongitude(lng), lat], zoom: map.getZoom() }
}

function sameCamera(a: Camera, b: Camera) {
  return Math.abs(a.zoom - b.zoom) < 1e-8 && a.center.every((value, i) => Math.abs(value - b.center[i]) < 1e-8)
}

export function MapView(props: Props) {
  const { project, selected, tool, controller } = props
  const stage = useRef<HTMLDivElement>(null)
  const mapElement = useRef<HTMLDivElement>(null)
  const frameElement = useRef<HTMLDivElement>(null)
  const printCamera = useRef<Camera>({ center: project.map.center, zoom: project.map.zoom })
  const fittedCamera = useRef(printCamera.current)
  const [inspection, setInspection] = useState(fullView)
  const [inspectedFrame, setInspectedFrame] = useState<Frame | null>(null)
  const navigationOrigin = useRef<{ anchor: Point; view: Inspection } | null>(null)
  const wasEditing = useRef(tool !== 'pan')
  const [dimensions, setDimensions] = useState({ width: 0, height: 0 })
  const [map, setMap] = useState<Map | null>(null)
  const [status, setStatus] = useState('loading')
  const [revision, retry] = useState(0)
  const latest = useRef(props)
  const applying = useRef(false)
  const style = useRef(project.map)
  const error = useRef(false)
  latest.current = props

  const { widthMm, heightMm } = project.paper
  const design = useMemo(() => designSize(project.paper), [widthMm, heightMm])
  const fitted = fitFrame(dimensions.width, dimensions.height, project.paper)
  const scale = fitted.width / design.width
  const verticalScale = fitted.height / design.height
  const workspace = useMemo(() => ({
    width: Math.round(dimensions.width / scale),
    height: Math.round(dimensions.height / verticalScale),
  }), [dimensions, scale, verticalScale])
  const scaleX = dimensions.width / (workspace.width || 1)
  const scaleY = dimensions.height / (workspace.height || 1)
  const baseFrame = useMemo(() => ({
    ...design,
    x: (workspace.width - design.width) / 2,
    y: (workspace.height - design.height) / 2,
  }), [workspace, design])
  const loaded = status === 'ready'
  const editing = tool !== 'pan'
  const view = editing ? inspection : fullView
  const zoomLimit = inspectionLimit(project.map.zoom)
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
    let preview: Map
    error.current = false
    setStatus('loading')
    latest.current.onReady(false)
    try {
      preview = createMap(mapElement.current!, { ...current.map, ...printCamera.current }, {
        interactive: true, dragRotate: false, touchPitch: false, pitchWithRotate: false, maxZoom: maxInspectionZoom,
      })
    } catch {
      setMap(null)
      setStatus('webgl')
      return
    }
    preview.touchZoomRotate.disableRotation()
    preview.keyboard.disableRotation()
    style.current = current.map

    function syncPrint() {
      if (applying.current || latest.current.tool !== 'pan') return
      const current = cameraOf(preview)
      fittedCamera.current = current
      printCamera.current = current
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
    preview.on('move', syncPrint)
    preview.on('moveend', publishCamera)
    preview.getCanvas().setAttribute('aria-label', 'Interactive map')
    preview.getCanvas().addEventListener('webglcontextlost', contextLost)
    controller.current = {
      snapshot: () => printCamera.current,
      pastePosition(anchor) {
        const canvas = preview.getCanvas()
        const bounds = canvas.getBoundingClientRect()
        const frame = frameElement.current!.getBoundingClientRect()
        const scaleX = canvas.clientWidth / bounds.width
        const scaleY = canvas.clientHeight / bounds.height
        const left = Math.max(bounds.left, frame.left)
        const right = Math.min(bounds.right, frame.right)
        const top = Math.max(bounds.top, frame.top)
        const bottom = Math.min(bounds.bottom, frame.bottom)
        if (right <= left || bottom <= top) return printCamera.current.center

        const point = preview.project([nearestLongitude(anchor[0], preview.getCenter().lng), anchor[1]])
        const x = bounds.left + point.x / scaleX
        const y = bounds.top + point.y / scaleY
        const inside = x >= left && x <= right && y >= top && y <= bottom
        const targetX = inside ? x + (x + 24 < right ? 24 : -24) : (left + right) / 2
        const targetY = inside ? y + (y + 24 < bottom ? 24 : -24) : (top + bottom) / 2
        const { lng, lat } = preview.unproject([
          (Math.max(left, Math.min(right, targetX)) - bounds.left) * scaleX,
          (Math.max(top, Math.min(bottom, targetY)) - bounds.top) * scaleY,
        ])
        return [wrapLongitude(lng), Math.max(-maxLatitude, Math.min(maxLatitude, lat))]
      },
    }
    setMap(preview)
    return () => {
      controller.current = null
      preview.remove()
    }
  }, [measurable, revision, controller])

  useLayoutEffect(() => {
    if (!map) return
    if (project.map.styleId !== style.current.styleId || project.map.showLabels !== style.current.showLabels) {
      style.current = project.map
      error.current = false
      setStatus('loading')
      latest.current.onReady(false)
      map.setStyle(styleUrl(project.map.styleId), { diff: false, transformStyle: mapStyleTransform(project.map.showLabels) })
    }
    if (!sameCamera(project.map, printCamera.current)) {
      printCamera.current = { center: project.map.center, zoom: project.map.zoom }
    }
  }, [map, project.map])

  const pixelRatio = Math.min(3, scale * (window.devicePixelRatio || 1))

  useLayoutEffect(() => {
    if (!map) return
    applying.current = true
    try {
      const enteringEdit = editing && !wasEditing.current
      wasEditing.current = editing
      map.stop()
      if (enteringEdit && !sameCamera(printCamera.current, latest.current.project.map)) {
        latest.current.onCamera(printCamera.current)
      }
      const handlers = [map.dragPan, map.scrollZoom, map.boxZoom, map.doubleClickZoom, map.touchZoomRotate, map.keyboard]
      for (const handler of handlers) {
        if (editing) handler.disable()
        else handler.enable()
      }
      map.touchZoomRotate.disableRotation()
      map.setMaxZoom(editing ? maxInspectionZoom : maxZoom)
      if (!editing) {
        navigationOrigin.current = null
        setInspection(fullView)
      }
    } finally {
      applying.current = false
    }
  }, [map, editing])

  useLayoutEffect(() => {
    if (!map) return
    applying.current = true
    try {
      map.setPixelRatio(pixelRatio)
    } finally {
      applying.current = false
    }
  }, [map, pixelRatio, workspace])

  useLayoutEffect(() => {
    if (!map) return
    applying.current = true
    try {
      // The canvas covers the workspace. Symmetric padding keeps the camera limits tied to the paper.
      const insetX = Math.max(0, baseFrame.x)
      const insetY = Math.max(0, baseFrame.y)
      const padding = { top: insetY, bottom: insetY, left: insetX, right: insetX }
      if (map.getPadding().top !== insetY || map.getPadding().left !== insetX) map.setPadding(padding)
      if (!sameCamera(cameraOf(map), printCamera.current)) map.jumpTo(printCamera.current)
      fittedCamera.current = cameraOf(map)
    } finally {
      applying.current = false
    }
  }, [map, baseFrame, project.map])

  useLayoutEffect(() => {
    if (!map) return
    const print = fittedCamera.current
    const camera = inspectionCamera(print, design, view)
    applying.current = true
    try {
      if (!sameCamera({ center: map.getCenter().toArray(), zoom: map.getZoom() }, camera)) {
        map.jumpTo(camera)
      }
      if (view === fullView) {
        setInspectedFrame(null)
        return
      }
      // Keep the frame on the same world copy if the map wraps the camera longitude.
      const worldShift = 360 * Math.round((map.getCenter().lng - camera.center[0]) / 360)
      const center = map.project([print.center[0] + worldShift, print.center[1]])
      const magnification = 2 ** (map.getZoom() - print.zoom)
      const width = design.width * magnification
      const height = design.height * magnification
      setInspectedFrame({ x: center.x - width / 2, y: center.y - height / 2, width, height })
    } finally {
      applying.current = false
    }
  }, [map, design, baseFrame, project.map, view, editing])

  function frameAnchor(point: Point) {
    const rect = stage.current!.getBoundingClientRect()
    return {
      x: ((point.x - rect.left) / rect.width * workspace.width - baseFrame.x) / baseFrame.width,
      y: ((point.y - rect.top) / rect.height * workspace.height - baseFrame.y) / baseFrame.height,
    }
  }

  function startNavigation(point: Point) {
    const visible = view !== fullView && inspectedFrame ? {
      x: (inspectedFrame.x - baseFrame.x) / design.width,
      y: (inspectedFrame.y - baseFrame.y) / design.height,
      scale: view.scale,
    } : view
    navigationOrigin.current = { anchor: frameAnchor(point), view: visible }
  }

  function navigate(point: Point, factor: number) {
    const origin = navigationOrigin.current
    if (origin && editing) {
      setInspection(navigateInspection(origin.view, origin.anchor, frameAnchor(point), factor, zoomLimit))
    }
  }

  useLayoutEffect(() => {
    const element = stage.current
    if (!editing || !loaded || !element) return
    function wheel(event: WheelEvent) {
      if (event.ctrlKey || !event.deltaY) return
      event.preventDefault()
      const anchor = frameAnchor({ x: event.clientX, y: event.clientY })
      const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 300 : 1
      setInspection((current) => navigateInspection(current, anchor, anchor, 2 ** (-event.deltaY * unit / 260), zoomLimit))
    }
    element.addEventListener('wheel', wheel, { passive: false })
    return () => element.removeEventListener('wheel', wheel)
  }, [editing, loaded, zoomLimit, workspace, baseFrame])

  function adjustZoom(step: number) {
    if (editing) {
      const center = { x: 0.5, y: 0.5 }
      setInspection((current) => navigateInspection(current, center, center, step > 0 ? 2 : 0.5, zoomLimit))
    } else if (step > 0) {
      map?.zoomIn({ duration: 180 })
    } else {
      map?.zoomOut({ duration: 180 })
    }
  }

  const printFrame = view === fullView ? baseFrame : inspectedFrame ?? baseFrame
  const left = printFrame.x * scaleX
  const top = printFrame.y * scaleY
  const width = printFrame.width * scaleX
  const height = printFrame.height * scaleY
  const shade = {
    '--frame-left': `${Math.max(0, Math.min(dimensions.width, left))}px`,
    '--frame-top': `${Math.max(0, Math.min(dimensions.height, top))}px`,
    '--frame-right': `${Math.max(0, Math.min(dimensions.width, left + width))}px`,
    '--frame-bottom': `${Math.max(0, Math.min(dimensions.height, top + height))}px`,
  } as CSSProperties

  return <div ref={stage} className={`map-stage mode-${tool}`} data-testid="map-workspace"
    role="region" aria-label="Map workspace" tabIndex={-1}>
    {measurable && <>
      <div className="map-surface" style={{
        ...workspace, transform: `scale(${scaleX}, ${scaleY})`,
      }}>
        <div ref={mapElement} className="workspace-map" inert={editing} />
        <RouteEditor {...props} map={map} size={workspace} frame={printFrame} scale={scale} project={project}
          frameScale={printFrame.width / design.width}
          selected={selected} tool={tool} ready={loaded} onNavigateStart={startNavigation} onNavigate={navigate}
          onSelect={(id) => {
            stage.current?.focus({ preventScroll: true })
            props.onSelect(id)
          }} />
      </div>
      <div className="print-shade" style={shade} aria-hidden="true" />
      <div ref={frameElement} className="paper-frame" data-testid="print-frame" data-map-status={status}
        data-frame-locked={editing} data-editing-zoom={view.scale} style={{ left, top, width, height }}>
        <span className="frame-corner top-left" /><span className="frame-corner top-right" />
        <span className="frame-corner bottom-left" /><span className="frame-corner bottom-right" />
      </div>
    </>}
    {props.toolbar}
    {editing && <div className="frame-lock">
      <Lock size={13} aria-hidden="true" />
      <span>Print frame locked{view.scale > 1 && ` · ${Math.round(view.scale * 100)}%`}</span>
    </div>}
    <div className="zoom-controls" role="group" aria-label="Map zoom">
      <button type="button" className="icon-button" title="Zoom in" aria-label="Zoom in"
        disabled={!loaded || (editing && view.scale >= zoomLimit)} onClick={() => adjustZoom(1)}><Plus size={19} /></button>
      <button type="button" className="icon-button" title="Zoom out" aria-label="Zoom out"
        disabled={!loaded || (editing && view.scale <= 1)} onClick={() => adjustZoom(-1)}><Minus size={19} /></button>
      {editing && view !== fullView && <button type="button" className="icon-button" title="Reset editing view"
        aria-label="Reset editing view" onClick={() => setInspection(fullView)}><RotateCcw size={17} /></button>}
    </div>
    {!loaded && <div className="map-status" role="status">
      {status === 'loading' ? <><span className="spinner" />Loading map</> : <>
        <span>{status === 'webgl' ? 'WebGL 2 is unavailable or the graphics context was lost.' : 'Map data could not be loaded.'}</span>
        <button type="button" className="secondary-button retry-button" onClick={() => retry((n) => n + 1)}><RefreshCw size={15} /> Retry</button>
      </>}
    </div>}
  </div>
}
