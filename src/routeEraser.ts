import type { Map } from 'maplibre-gl'
import { clipSegment, interpolate, type Point } from './geometry'
import { maxLatitude, nearestLongitude, wrapLongitude, type Coordinate, type Project } from './project'
import { projectRoute } from './routeRenderer'

interface Interval { enter: number; exit: number }

function circleCut(a: Point, b: Point, centerX: number, radius: number): Interval | null {
  const x = a.x - centerX
  const dx = b.x - a.x
  const dy = b.y - a.y
  const squaredLength = dx * dx + dy * dy
  const offset = x * x + a.y * a.y - radius * radius
  if (!squaredLength) return offset < 0 ? { enter: 0, exit: 1 } : null
  const projection = x * dx + a.y * dy
  const discriminant = projection * projection - squaredLength * offset
  if (discriminant <= 0) return null
  const half = Math.sqrt(discriminant)
  const enter = Math.max(0, (-projection - half) / squaredLength)
  const exit = Math.min(1, (-projection + half) / squaredLength)
  return enter < exit ? { enter, exit } : null
}

function brushSegment(start: Point, end: Point, radius: number) {
  const left = Math.min(start.x, end.x) - radius
  const right = Math.max(start.x, end.x) + radius
  const top = Math.min(start.y, end.y) - radius
  const bottom = Math.max(start.y, end.y) + radius
  const length = Math.hypot(end.x - start.x, end.y - start.y)
  const horizontal = length ? (end.x - start.x) / length : 1
  const vertical = length ? (end.y - start.y) / length : 0
  const align = (point: Point, shift: number) => {
    const x = point.x + shift - start.x
    const y = point.y - start.y
    return { x: x * horizontal + y * vertical, y: y * horizontal - x * vertical }
  }

  return (a: Point, b: Point, world: number, cuts: Interval[]) => {
    if (Math.max(a.y, b.y) < top || Math.min(a.y, b.y) > bottom) return
    const first = Math.ceil((left - Math.max(a.x, b.x)) / world)
    const last = Math.floor((right - Math.min(a.x, b.x)) / world)
    for (let copy = first; copy <= last; copy++) {
      const from = align(a, world * copy)
      const to = align(b, world * copy)
      // A swept round brush is a rectangle with a semicircle at either end.
      const entry = circleCut(from, to, 0, radius)
      if (entry) cuts.push(entry)
      if (!length) continue
      const middle = clipSegment(from, to, { left: 0, right: length, top: -radius, bottom: radius })
      if (middle && middle.enter < middle.exit) cuts.push(middle)
      const exit = circleCut(from, to, length, radius)
      if (exit) cuts.push(exit)
    }
  }
}

export function eraseRoutes(map: Map, routes: Project['routes'], stroke: Point[], radius: number): Project['routes'] {
  const brushes = stroke.map((point, index) => brushSegment(stroke[index - 1] ?? point, point, radius))
  const world = 512 * 2 ** map.getZoom()
  let changed = false
  const result = routes.flatMap((route) => {
    const points = projectRoute(map, route.coordinates)
    const pieces: Coordinate[][] = []
    let current: Coordinate[] = []
    let trimmed = false

    function finishPiece() {
      if (current.length >= 2) pieces.push(current)
      current = []
    }

    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1]
      const b = points[i]
      const originalA = route.coordinates[i - 1]
      const originalB = route.coordinates[i]
      const cuts: Interval[] = []
      for (const brush of brushes) brush(a, b, world, cuts)
      cuts.sort((first, second) => first.enter - second.enter)
      const at = (fraction: number): Coordinate => {
        if (fraction === 0) return originalA
        if (fraction === 1) return originalB
        const point = interpolate(a, b, fraction)
        const { lng, lat } = map.unproject([point.x, point.y])
        const longitude = originalA[0] + (originalB[0] - originalA[0]) * fraction
        return [nearestLongitude(lng, longitude), Math.max(-maxLatitude, Math.min(maxLatitude, lat))]
      }

      let start = 0
      for (const cut of cuts) {
        if (cut.exit <= start) continue
        if (start < cut.enter) {
          if (!current.length) current.push(at(start))
          current.push(at(cut.enter))
        }
        finishPiece()
        start = cut.exit
        trimmed = true
      }
      if (start < 1) {
        if (!current.length) current.push(at(start))
        current.push(originalB)
      }
    }
    if (!trimmed) return [route]
    finishPiece()
    changed = true
    return pieces.map((piece, index) => {
      const shift = wrapLongitude(piece[0][0]) - piece[0][0]
      const coordinates = shift ? piece.map(([lng, lat]): Coordinate => [lng + shift, lat]) : piece
      return { id: index === 0 ? route.id : crypto.randomUUID(), coordinates }
    })
  })
  return changed ? result : routes
}
