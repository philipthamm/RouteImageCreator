import { useLayoutEffect, useRef, useState, type MouseEvent, type PointerEvent, type TouchEvent } from 'react'
import type { Map as LibreMap, MapMouseEvent } from 'maplibre-gl'
import { drawAttribution } from './attribution'
import { distance, simplify, smooth, type Point } from './geometry'
import type { Frame, Size } from './printFrame'
import { maxLabelLength, maxLatitude, maxRoutePoints, nearestLongitude, wrapLongitude,
  type Coordinate, type LabelStyle, type MapLabel, type Project, type Tool } from './project'
import { eraseRoutes } from './routeEraser'
import { drawOverlay, labelBounds, markerPositions } from './routeRenderer'

export interface EditCallbacks {
  onRoute: (coordinates: Coordinate[]) => void
  onEraseRoutes: (routes: Project['routes']) => void
  onStop: (coordinate: Coordinate) => void
  onMoveStop: (id: string, coordinate: Coordinate) => void
  onLabel: (coordinate: Coordinate, text: string, style: LabelStyle) => void
  onMoveLabel: (id: string, coordinate: Coordinate) => void
  onEditLabelText: (id: string, text: string) => void
  onActivateLabel: (id: string) => void
  onSelect: (id: string | null) => void
}

interface Props extends EditCallbacks {
  map: LibreMap | null
  size: Size
  frame: Frame
  scale: number
  frameScale: number
  labelStyle: LabelStyle
  project: Project
  selected: string | null
  tool: Tool
  ready: boolean
  onNavigateStart: (anchor: Point) => void
  onNavigate: (anchor: Point, factor: number) => void
}

type Gesture =
  | { kind: 'draw'; pointer: number; points: Point[] }
  | { kind: 'erase'; pointer: number; points: Point[] }
  | { kind: 'marker'; target: 'stop' | 'label'; pointer: number; start: Point; offset: Point; id: string | null; moved: boolean; coordinate?: Coordinate }
  | { kind: 'navigate'; pointer: number }

function coordinateAt(map: LibreMap, point: Point, anchor?: number): Coordinate {
  const { lng, lat } = map.unproject([point.x, point.y])
  return [anchor === undefined ? wrapLongitude(lng) : nearestLongitude(lng, anchor), Math.max(-maxLatitude, Math.min(maxLatitude, lat))]
}

export function RouteEditor(props: Props) {
  const { map, size, frame: printFrame, scale, frameScale, project, selected, tool, ready } = props
  const element = useRef<HTMLCanvasElement>(null)
  const input = useRef<HTMLTextAreaElement>(null)
  const [inline, setInline] = useState<{ label: MapLabel; longitude: number } | null>(null)
  const editingOpen = useRef(false)
  const lastTap = useRef<{ id: string; time: number } | null>(null)
  const gesture = useRef<Gesture | null>(null)
  const touches = useRef(new Set<number>())
  const pinching = useRef(false)
  const pinchDistance = useRef<number | null>(null)
  const render = useRef<() => void>(() => {})
  const ratio = Math.min(3, (window.devicePixelRatio || 1) * scale)
  const width = Math.max(1, Math.round(size.width * ratio))
  const height = Math.max(1, Math.round(size.height * ratio))
  const eraserRadius = 14 / scale

  const inlineId = inline?.label.id
  useLayoutEffect(() => {
    if (inlineId === undefined) return
    input.current?.focus({ preventScroll: true })
    input.current?.select()
  }, [inlineId])

  useLayoutEffect(() => {
    const canvas = element.current
    const context = canvas?.getContext('2d')
    if (!map || !context) return
    const draw = () => {
      context.setTransform(width / size.width, 0, 0, height / size.height, 0, 0)
      context.clearRect(0, 0, size.width, size.height)
      const active = gesture.current
      const draft = active?.kind === 'draw' ? toCoordinates(map, active.points) : undefined
      const dragging = active?.kind === 'marker' && active.id && active.coordinate
        ? { id: active.id, coordinate: active.coordinate }
        : undefined
      drawOverlay(context, map, project, size, { draft, dragging, frameScale, draftLabel: inline?.label,
        selected: !inline && (tool === 'stop' || tool === 'label') ? selected : null })
      if (active?.kind === 'erase') {
        const point = active.points[active.points.length - 1]
        context.beginPath()
        context.arc(point.x, point.y, eraserRadius, 0, Math.PI * 2)
        context.fillStyle = '#ffffff73'
        context.fill()
        context.strokeStyle = '#153731'
        context.lineWidth = 1.5 / scale
        context.stroke()
      }
      if (!project.noInfoContainer) {
        context.save()
        context.translate(printFrame.x, printFrame.y)
        drawAttribution(context, printFrame)
        context.restore()
      }
    }
    let frame = 0
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(() => { frame = 0; draw() })
    }
    const cameraMoved = () => {
      if (gesture.current?.kind === 'erase') gesture.current = null
      schedule()
    }
    render.current = schedule
    map.on('move', cameraMoved)
    map.on('resize', schedule)
    draw()
    return () => {
      cancelAnimationFrame(frame)
      map.off('move', cameraMoved)
      map.off('resize', schedule)
      render.current = () => {}
    }
  }, [map, size, width, height, project, selected, tool, printFrame, eraserRadius, scale, frameScale, inline])

  useLayoutEffect(() => {
    if (!map || !ready || tool !== 'pan') return
    const editFromPan = (event: MapMouseEvent) => {
      const hit = labelAt(map, event.point)
      if (!hit) return
      event.preventDefault()
      beginInline(map, hit.position, hit.label)
    }
    map.on('dblclick', editFromPan)
    return () => { map.off('dblclick', editFromPan) }
  })

  useLayoutEffect(() => {
    gesture.current = null
    touches.current.clear()
    pinching.current = false
    pinchDistance.current = null
    render.current()
  }, [map, size, tool, ready])

  function pointAt(event: Pick<PointerEvent, 'clientX' | 'clientY'>) {
    const rect = element.current!.getBoundingClientRect()
    return {
      x: Math.max(0, Math.min(size.width, (event.clientX - rect.left) * size.width / rect.width)),
      y: Math.max(0, Math.min(size.height, (event.clientY - rect.top) * size.height / rect.height)),
    }
  }

  function labelAt(map: LibreMap, point: Point) {
    const context = element.current?.getContext('2d')
    if (!context) return null
    const padding = 6 / scale
    for (let i = project.labels.length - 1; i >= 0; i--) {
      const label = project.labels[i]
      const bounds = labelBounds(context, label, frameScale)
      const halfWidth = bounds.width / 2 + padding
      const halfHeight = bounds.height / 2 + padding
      const position = markerPositions(map, label.coordinate, size, halfWidth).find(({ x, y }) =>
        Math.abs(point.x - x) <= halfWidth && Math.abs(point.y - y) <= halfHeight)
      if (position) return { label, position }
    }
    return null
  }

  function beginInline(map: LibreMap, point: Point, label?: MapLabel) {
    editingOpen.current = true
    const longitude = map.unproject([point.x, point.y]).lng
    setInline({ label: label ?? { ...props.labelStyle, id: '', coordinate: coordinateAt(map, point), text: '' }, longitude })
    if (label) props.onActivateLabel(label.id)
  }

  function finishInline(apply: boolean) {
    if (!inline || !editingOpen.current) return
    editingOpen.current = false
    const text = (input.current?.value ?? inline.label.text).trimEnd()
    setInline(null)
    if (!apply || !text.trim() || text === project.labels.find((label) => label.id === inline.label.id)?.text) return
    if (inline.label.id) props.onEditLabelText(inline.label.id, text)
    else props.onLabel(inline.label.coordinate, text, inline.label)
  }

  function doubleClick(event: MouseEvent<HTMLCanvasElement>) {
    if (!map || !ready || tool !== 'label' || editingOpen.current) return
    const hit = labelAt(map, pointAt(event))
    if (hit) beginInline(map, hit.position, hit.label)
  }

  function pointerDown(event: PointerEvent<HTMLCanvasElement>) {
    if (!map || !ready || tool === 'pan') return
    if (event.pointerType === 'mouse' && (event.button === 1 || (event.button === 0 && event.shiftKey))) {
      if (gesture.current || touches.current.size) return
      gesture.current = { kind: 'navigate', pointer: event.pointerId }
      event.currentTarget.setPointerCapture(event.pointerId)
      event.preventDefault()
      props.onNavigateStart({ x: event.clientX, y: event.clientY })
      return
    }
    if (event.button !== 0) return
    if (editingOpen.current) {
      finishInline(true)
      return
    }
    if (event.pointerType === 'touch') {
      touches.current.add(event.pointerId)
      event.currentTarget.setPointerCapture(event.pointerId)
      if (touches.current.size >= 2) {
        pinching.current = true
        // Discard the first finger's draft when it becomes a two-finger gesture.
        gesture.current = null
        render.current()
      }
    }
    if (!event.isPrimary || pinching.current || gesture.current) return
    if (tool === 'navigate') {
      gesture.current = { kind: 'navigate', pointer: event.pointerId }
      props.onNavigateStart({ x: event.clientX, y: event.clientY })
    } else if (tool === 'draw' || tool === 'erase') {
      gesture.current = { kind: tool, pointer: event.pointerId, points: [pointAt(event)] }
    } else if (tool === 'label') {
      const point = pointAt(event)
      const hit = labelAt(map, point)
      props.onSelect(hit?.label.id ?? null)
      gesture.current = { kind: 'marker', target: 'label', pointer: event.pointerId, start: point,
        offset: hit ? { x: hit.position.x - point.x, y: hit.position.y - point.y } : { x: 0, y: 0 },
        id: hit?.label.id ?? null, moved: false }
    } else {
      const point = pointAt(event)
      const radius = Math.max(12 / scale, (project.stopStyle.size / 2 + 5) * frameScale)
      const hit = project.stops.findLast((stop) =>
        markerPositions(map, stop.coordinate, size, radius).some((position) => distance(position, point) <= radius),
      )
      props.onSelect(hit?.id ?? null)
      gesture.current = { kind: 'marker', target: 'stop', pointer: event.pointerId, start: point, offset: { x: 0, y: 0 },
        id: hit?.id ?? null, moved: false }
    }
    event.currentTarget.setPointerCapture(event.pointerId)
    event.preventDefault()
  }

  function pointerMove(event: PointerEvent<HTMLCanvasElement>) {
    const active = gesture.current
    if (!map || !active || active.pointer !== event.pointerId) return
    if (active.kind === 'navigate') {
      props.onNavigate({ x: event.clientX, y: event.clientY }, 1)
      return
    }
    if (active.kind === 'draw' || active.kind === 'erase') {
      const samples = event.nativeEvent.getCoalescedEvents?.()
      for (const sample of samples?.length ? samples : [event]) {
        const point = pointAt(sample)
        if (active.points.length >= 5_000) break
        const step = active.kind === 'erase' ? 1 / scale : 1.8
        if (distance(active.points[active.points.length - 1], point) >= step) active.points.push(point)
      }
    } else {
      const point = pointAt(event)
      active.moved ||= distance(active.start, point) * scale > 3
      if (active.moved && active.id) {
        active.coordinate = coordinateAt(map, { x: point.x + active.offset.x, y: point.y + active.offset.y })
      }
    }
    render.current()
  }

  function touchStart(event: TouchEvent<HTMLCanvasElement>) {
    pinchDistance.current = null
    if (!ready || tool === 'pan' || event.targetTouches.length !== 2) return
    const touch = touchGeometry(event)
    pinchDistance.current = touch.distance
    props.onNavigateStart(touch.center)
  }

  function touchMove(event: TouchEvent<HTMLCanvasElement>) {
    if (pinchDistance.current === null || event.targetTouches.length !== 2) return
    const touch = touchGeometry(event)
    props.onNavigate(touch.center, touch.distance / pinchDistance.current)
  }

  function endTouch(event: PointerEvent<HTMLCanvasElement>) {
    touches.current.delete(event.pointerId)
    if (touches.current.size < 2) pinchDistance.current = null
    if (!touches.current.size) pinching.current = false
  }

  function pointerUp(event: PointerEvent<HTMLCanvasElement>) {
    endTouch(event)
    const active = gesture.current
    if (!map || !active || active.pointer !== event.pointerId) return
    gesture.current = null
    if (active.kind === 'navigate') return
    const point = pointAt(event)
    if (active.kind === 'draw') {
      if (distance(active.points[active.points.length - 1], point) >= 0.6) active.points.push(point)
      if (active.points.length > 1) {
        const cleaned = simplify(active.points)
        const smoothed = smooth(cleaned)
        const result = toCoordinates(map, smoothed.length <= maxRoutePoints ? smoothed : cleaned)
        props.onRoute(result)
      }
    } else if (active.kind === 'erase') {
      if (distance(active.points[active.points.length - 1], point) > 0) active.points.push(point)
      const routes = eraseRoutes(map, project.routes, active.points, eraserRadius + project.routeStyle.size / 2)
      if (routes !== project.routes) props.onEraseRoutes(routes)
    } else if (active.id && active.moved) {
      const coordinate = coordinateAt(map, { x: point.x + active.offset.x, y: point.y + active.offset.y })
      if (active.target === 'label') props.onMoveLabel(active.id, coordinate)
      else props.onMoveStop(active.id, coordinate)
    } else if (!active.id && !active.moved) {
      if (active.target === 'label') beginInline(map, point)
      else props.onStop(coordinateAt(map, point))
    } else if (active.id && active.target === 'label' && event.pointerType === 'touch') {
      const prior = lastTap.current
      if (prior?.id === active.id && event.timeStamp - prior.time < 400) {
        const hit = labelAt(map, point)
        if (hit) beginInline(map, hit.position, hit.label)
        lastTap.current = null
      } else {
        lastTap.current = { id: active.id, time: event.timeStamp }
      }
    }
    render.current()
  }

  function pointerCancel(event: PointerEvent<HTMLCanvasElement>) {
    endTouch(event)
    if (gesture.current?.pointer !== event.pointerId) return
    gesture.current = null
    render.current()
  }

  const context = inline && element.current?.getContext('2d')
  const bounds = inline && context ? labelBounds(context, inline.label, frameScale) : null
  const inlinePosition = inline && map?.project([nearestLongitude(inline.label.coordinate[0], inline.longitude), inline.label.coordinate[1]])

  return <><canvas
    ref={element}
    className={`route-overlay tool-${tool}`}
    aria-hidden="true"
    data-testid="route-overlay"
    width={width}
    height={height}
    onPointerDown={pointerDown}
    onPointerMove={pointerMove}
    onPointerUp={pointerUp}
    onPointerCancel={pointerCancel}
    onLostPointerCapture={pointerCancel}
    onTouchStart={touchStart}
    onTouchMove={touchMove}
    onDoubleClick={doubleClick}
  />
    {inline && bounds && inlinePosition && <textarea ref={input} className="inline-map-text" aria-label="Map text"
      wrap="off" spellCheck={false} maxLength={maxLabelLength} value={inline.label.text}
      style={{ left: inlinePosition.x, top: inlinePosition.y, fontFamily: bounds.fontFamily, fontSize: bounds.fontSize,
        lineHeight: `${bounds.lineHeight}px`,
        width: Math.ceil(Math.max(80 / scale, bounds.width + 4)), height: bounds.lineHeight * bounds.lines.length }}
      onChange={(event) => {
        const text = event.currentTarget.value
        setInline({ ...inline, label: { ...inline.label, text } })
      }}
      onBlur={() => finishInline(true)}
      onKeyDown={(event) => {
        if (event.nativeEvent.isComposing) return
        if (event.key === 'Escape' || (event.key === 'Enter' && !event.shiftKey)) {
          event.preventDefault()
          event.stopPropagation()
          finishInline(event.key === 'Enter')
        }
      }} />}
  </>
}

function toCoordinates(map: LibreMap, points: Point[]) {
  const coordinates: Coordinate[] = []
  for (const point of points) coordinates.push(coordinateAt(map, point, coordinates.at(-1)?.[0]))
  return coordinates
}

function touchGeometry({ targetTouches }: TouchEvent<HTMLCanvasElement>) {
  const first = targetTouches[0]
  const second = targetTouches[1]
  return {
    center: { x: (first.clientX + second.clientX) / 2, y: (first.clientY + second.clientY) / 2 },
    distance: Math.max(1, Math.hypot(first.clientX - second.clientX, first.clientY - second.clientY)),
  }
}
