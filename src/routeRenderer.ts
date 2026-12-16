import type { Map } from 'maplibre-gl'
import { sampleDots, visibleRuns, type Point } from './geometry'
import type { Size } from './printFrame'
import { nearestLongitude, type Coordinate, type MapLabel, type Project } from './project'

export function projectRoute(map: Map, coordinates: Coordinate[]) {
  // All points use the same world offset, preserving crossings at ±180°.
  const shift = nearestLongitude(coordinates[0][0], map.getCenter().lng) - coordinates[0][0]
  return coordinates.map(([lng, lat]) => map.project([lng + shift, lat]))
}

function drawRoute(context: CanvasRenderingContext2D, points: Point[], style: Project['routeStyle'], size: Size, worldWidth: number) {
  let left = Infinity
  let right = -Infinity
  for (const { x } of points) {
    left = Math.min(left, x)
    right = Math.max(right, x)
  }
  const margin = style.size * 3 + style.spacing
  const bounds = { left: -margin, right: size.width + margin, top: -margin, bottom: size.height + margin }
  const first = Math.ceil((bounds.left - right) / worldWidth)
  const last = Math.floor((bounds.right - left) / worldWidth)
  context.globalAlpha = style.opacity
  context.lineWidth = style.size
  context.lineCap = 'round'
  context.lineJoin = 'round'
  context.strokeStyle = context.fillStyle = style.color
  const dashLength = style.size * 2.4

  for (let copy = first; copy <= last; copy++) {
    const shifted = copy ? points.map(({ x, y }) => ({ x: x + copy * worldWidth, y })) : points
    for (const { points: run, offset } of visibleRuns(shifted, bounds)) {
      if (style.pattern === 'dots') {
        context.beginPath()
        for (const dot of sampleDots(run, style.size + style.spacing, offset)) {
          context.moveTo(dot.x + style.size / 2, dot.y)
          context.arc(dot.x, dot.y, style.size / 2, 0, Math.PI * 2)
        }
        context.fill()
      } else {
        const period = dashLength + style.size + style.spacing
        context.setLineDash(style.pattern === 'dashes' ? [dashLength, period - dashLength] : [])
        context.lineDashOffset = offset % period
        context.beginPath()
        context.moveTo(run[0].x, run[0].y)
        for (const point of run.slice(1)) context.lineTo(point.x, point.y)
        context.stroke()
      }
    }
  }
}

export function markerPositions(map: Map, coordinate: Coordinate, size: Size, margin: number) {
  const [lng, lat] = coordinate
  const p = map.project([nearestLongitude(lng, map.getCenter().lng), lat])
  const world = 512 * 2 ** map.getZoom()
  const positions = []
  for (let x = p.x + Math.ceil((-margin - p.x) / world) * world; x <= size.width + margin; x += world) {
    positions.push({ x, y: p.y })
  }
  return positions
}

const fontFamilies: Record<MapLabel['font'], string> = { sans: 'system-ui, sans-serif', serif: 'serif', mono: 'monospace' }

export function labelBounds(context: CanvasRenderingContext2D, label: MapLabel, scale = 1) {
  const fontSize = label.size * scale
  const fontFamily = fontFamilies[label.font]
  const font = `600 ${fontSize}px ${fontFamily}`
  const lines = label.text.split(/\r?\n/)
  const lineHeight = fontSize * 1.2
  context.save()
  context.font = font
  const width = Math.max(fontSize / 2, ...lines.map((line) => context.measureText(line).width))
  context.restore()
  const outlineWidth = label.outline ? Math.max(2, label.size / 8) * scale : 0
  return { font, fontFamily, fontSize, width: width + outlineWidth, height: lines.length * lineHeight + outlineWidth,
    lineHeight, lines, outlineWidth }
}

function contrast(color: string) {
  const linear = (hex: string) => {
    const srgb = parseInt(hex, 16) / 255
    return srgb <= 0.04045 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4
  }
  const luminance = 0.2126 * linear(color.slice(1, 3)) + 0.7152 * linear(color.slice(3, 5)) + 0.0722 * linear(color.slice(5, 7))
  return luminance > 0.179 ? '#111914' : '#ffffff'
}

function drawStop(context: CanvasRenderingContext2D, point: Point, style: Project['stopStyle'], index: number, selected: boolean, scale: number) {
  const radius = style.size / 2 * scale
  context.beginPath()
  if (selected) {
    context.arc(point.x, point.y, radius + 4 * scale, 0, Math.PI * 2)
    context.strokeStyle = '#125e57'
    context.lineWidth = 2 * scale
    context.stroke()
    context.beginPath()
  }
  context.arc(point.x, point.y, radius, 0, Math.PI * 2)
  context.fillStyle = style.color
  context.fill()
  if (style.outline) {
    context.strokeStyle = contrast(style.color)
    context.lineWidth = 2 * scale
    context.stroke()
  }
  if (style.numbered) {
    context.font = `700 ${Math.max(7, style.size * 0.48) * scale}px system-ui, sans-serif`
    context.textAlign = 'center'
    context.textBaseline = 'middle'
    context.fillStyle = contrast(style.color)
    context.fillText(String(index + 1), point.x, point.y + 0.5 * scale, (style.size - 4) * scale)
  }
}

export function drawOverlay(context: CanvasRenderingContext2D, map: Map, project: Project, size: Size, options: {
  draft?: Coordinate[]
  selected?: string | null
  dragging?: { id: string; coordinate: Coordinate }
  frameScale?: number
  draftLabel?: MapLabel
} = {}) {
  const worldWidth = 512 * 2 ** map.getZoom()
  const frameScale = options.frameScale ?? 1
  context.save()
  for (const route of project.routes) drawRoute(context, projectRoute(map, route.coordinates), project.routeStyle, size, worldWidth)
  if (options.draft && options.draft.length > 1) {
    drawRoute(context, projectRoute(map, options.draft), project.routeStyle, size, worldWidth)
  }
  context.restore()

  context.save()
  project.stops.forEach((stop, index) => {
    const coordinate = options.dragging?.id === stop.id ? options.dragging.coordinate : stop.coordinate
    for (const point of markerPositions(map, coordinate, size, (project.stopStyle.size / 2 + 5) * frameScale)) {
      drawStop(context, point, project.stopStyle, index, stop.id === options.selected, frameScale)
    }
  })
  context.restore()

  context.save()
  context.textAlign = 'center'
  context.textBaseline = 'middle'
  context.lineJoin = 'round'
  const labels = options.draftLabel && !options.draftLabel.id ? [...project.labels, options.draftLabel] : project.labels
  for (const original of labels) {
    const label = options.draftLabel?.id === original.id ? options.draftLabel : original
    const selected = label.id === options.selected
    if (!selected && !label.text.trim()) continue
    const coordinate = options.dragging?.id === label.id ? options.dragging.coordinate : label.coordinate
    const bounds = labelBounds(context, label, frameScale)
    context.font = bounds.font
    for (const point of markerPositions(map, coordinate, size, bounds.width / 2 + 5)) {
      if (selected) {
        context.strokeStyle = '#125e57'
        context.lineWidth = 1.5
        context.setLineDash([4, 3])
        context.strokeRect(point.x - bounds.width / 2 - 4, point.y - bounds.height / 2 - 3, bounds.width + 8, bounds.height + 6)
        context.setLineDash([])
      }
      bounds.lines.forEach((line, index) => {
        const y = point.y + (index - (bounds.lines.length - 1) / 2) * bounds.lineHeight
        if (bounds.outlineWidth) {
          context.lineWidth = bounds.outlineWidth
          context.strokeStyle = label.outlineColor
          context.strokeText(line, point.x, y)
        }
        context.fillStyle = label.color
        context.fillText(line, point.x, y)
      })
    }
  }
  context.restore()
}
