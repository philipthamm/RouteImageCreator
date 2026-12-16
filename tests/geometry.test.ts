import { expect, it } from 'vitest'
import { sampleDots, simplify, smooth, visibleRuns } from '../src/geometry'

it('spaces dots by projected distance regardless of pointer sampling density', () => {
  const sparse = [{ x: 0, y: 1 }, { x: 100, y: 1 }]
  const dense = [sparse[0], { x: 1, y: 1 }, { x: 8, y: 1 }, { x: 91, y: 1 }, sparse[1]]
  expect(sampleDots(sparse, 10)).toEqual(sampleDots(dense, 10))
})

it('retains the phase of a route clipped at the visible bounds', () => {
  const [run] = visibleRuns([{ x: -13, y: 5 }, { x: 120, y: 5 }], { left: 0, top: 0, right: 100, bottom: 10 })
  expect(run.offset).toBeCloseTo(13)
  expect(sampleDots(run.points, 10, run.offset)[0].x).toBeCloseTo(7)
})

it('keeps a sharp corner while removing small fluctuations', () => {
  const points = [{ x: 0, y: 0 }, { x: 2, y: 0.1 }, { x: 5, y: 0 }, { x: 5, y: 5 }]
  expect(smooth(simplify(points))).toEqual([points[0], points[2], points[3]])
})
