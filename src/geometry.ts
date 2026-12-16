export interface Point { x: number; y: number }

export function distance(a: Point, b: Point) {
  return Math.hypot(b.x - a.x, b.y - a.y)
}

export function interpolate(a: Point, b: Point, fraction: number): Point {
  return { x: a.x + (b.x - a.x) * fraction, y: a.y + (b.y - a.y) * fraction }
}

function distanceToSegment(p: Point, a: Point, b: Point) {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const lengthSquared = dx * dx + dy * dy
  const ratio = lengthSquared ? ((p.x - a.x) * dx + (p.y - a.y) * dy) / lengthSquared : 0
  return distance(p, interpolate(a, b, Math.min(1, Math.max(ratio, 0))))
}

export function simplify(points: Point[], tolerance = 1.25) {
  if (points.length <= 2) return points
  const keep = new Uint8Array(points.length)
  const segments = [[0, points.length - 1]]
  keep[0] = keep[points.length - 1] = 1
  while (segments.length) {
    const [start, end] = segments.pop()!
    let furthest = tolerance
    let index = -1
    for (let i = start + 1; i < end; i++) {
      const deviation = distanceToSegment(points[i], points[start], points[end])
      if (deviation <= furthest) continue
      furthest = deviation
      index = i
    }
    if (index >= 0) {
      keep[index] = 1
      segments.push([start, index], [index, end])
    }
  }
  return points.filter((_, index) => keep[index])
}

export function smooth(points: Point[]) {
  if (points.length <= 2) return points
  const result = [points[0]]
  for (let i = 1; i < points.length - 1; i++) {
    const [a, corner, b] = [points[i - 1], points[i], points[i + 1]]
    const incoming = distance(a, corner)
    const outgoing = distance(corner, b)
    const cosine = ((corner.x - a.x) * (b.x - corner.x) + (corner.y - a.y) * (b.y - corner.y)) / (incoming * outgoing)
    // Keep distinct turns and straight pieces. Round smaller bends by a few logical pixels.
    if (!(cosine > 0.2 && cosine < 0.995)) {
      result.push(corner)
      continue
    }
    const cut = Math.min(3, incoming * 0.22, outgoing * 0.22)
    const before = interpolate(corner, a, cut / incoming)
    const after = interpolate(corner, b, cut / outgoing)
    result.push(before, interpolate(interpolate(before, corner, 0.5), interpolate(corner, after, 0.5), 0.5), after)
  }
  result.push(points[points.length - 1])
  return result
}

interface Bounds { left: number; top: number; right: number; bottom: number }

export function clipSegment(a: Point, b: Point, bounds: Bounds) {
  const dx = b.x - a.x
  const dy = b.y - a.y
  let enter = 0
  let exit = 1
  const edges = [
    [-dx, a.x - bounds.left], [dx, bounds.right - a.x],
    [-dy, a.y - bounds.top], [dy, bounds.bottom - a.y],
  ]
  for (const [direction, offset] of edges) {
    if (direction === 0) {
      if (offset < 0) return null
    } else if (direction < 0) {
      enter = Math.max(enter, offset / direction)
    } else {
      exit = Math.min(exit, offset / direction)
    }
  }
  return enter <= exit ? { enter, exit } : null
}

export function visibleRuns(points: Point[], bounds: Bounds) {
  const runs: { points: Point[]; offset: number }[] = []
  let length = 0
  let canJoin = false
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]
    const b = points[i]
    const segmentLength = distance(a, b)
    if (!segmentLength) continue
    const clip = clipSegment(a, b, bounds)
    if (clip) {
      const end = interpolate(a, b, clip.exit)
      if (canJoin && clip.enter === 0) {
        runs[runs.length - 1].points.push(end)
      } else {
        runs.push({ points: [interpolate(a, b, clip.enter), end], offset: length + segmentLength * clip.enter })
      }
    }
    canJoin = clip?.exit === 1
    length += segmentLength
  }
  return runs
}

export function sampleDots(points: Point[], interval: number, offset = 0) {
  const dots: Point[] = []
  let next = (interval - offset % interval) % interval
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]
    const b = points[i]
    const length = distance(a, b)
    if (!length) continue
    while (next <= length) {
      dots.push(interpolate(a, b, next / length))
      next += interval
    }
    next -= length
  }
  return dots
}
