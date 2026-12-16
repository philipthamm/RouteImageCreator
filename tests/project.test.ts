import { describe, expect, it } from 'vitest'
import { designSize, fitFrame } from '../src/printFrame'
import { defaultProject, nearestLongitude, parseProject, pixels, presets } from '../src/project'
import { projectReducer } from '../src/projectStore'

describe('print dimensions', () => {
  it('uses the requested DPI and keeps the preview geometry independent of DPI', () => {
    const paper = defaultProject.paper
    const high = { ...paper, dpi: 600 as const }
    expect(pixels(paper)).toEqual({ width: 3508, height: 2480 })
    expect(pixels(high)).toEqual({ width: 7016, height: 4961 })
    expect(designSize(high)).toEqual(designSize(paper))
    for (const [widthMm, heightMm] of Object.values(presets)) {
      const frame = fitFrame(800, 700, { ...paper, widthMm, heightMm })
      expect(frame.width / frame.height).toBeCloseTo(widthMm / heightMm)
    }
  })
})

describe('project files', () => {
  it('round-trips an antimeridian crossing and rejects incompatible files', () => {
    const project = {
      ...defaultProject,
      routes: [{ id: 'crossing', coordinates: [[179, 25], [nearestLongitude(-179, 179), 26]] }],
    }
    expect(project.routes[0].coordinates[1][0]).toBe(181)
    expect(parseProject(JSON.stringify(project))).toEqual(project)
    expect(() => parseProject(JSON.stringify({ ...project, version: 2 }))).toThrow('project format')
    expect(() => parseProject(JSON.stringify({ ...project, map: { ...project.map, center: [1000, 0] } }))).toThrow('coordinates')
    expect(() => parseProject(JSON.stringify({ ...project, paper: { ...project.paper, widthMm: 12 } }))).toThrow('settings')
    expect(() => parseProject(JSON.stringify({ ...project, routes: [...project.routes, ...project.routes] }))).toThrow('settings')
  })
})

it('undos and redoes geographic edits while retaining later presentation changes', () => {
  const initial = { project: defaultProject, past: [], future: [] }
  const edited = projectReducer(initial, { type: 'edit', update: (g) => ({ ...g, stops: [{ id: 'one', coordinate: [11, 48] }] }) })
  const styled = projectReducer(edited, { type: 'update', update: (p) => ({ ...p, routeStyle: { ...p.routeStyle, pattern: 'solid' } }) })
  const undone = projectReducer(styled, { type: 'undo' })
  expect(undone.project.stops).toEqual([])
  expect(undone.project.routeStyle.pattern).toBe('solid')
  expect(projectReducer(undone, { type: 'redo' }).project).toEqual(styled.project)
  expect(projectReducer(undone, { type: 'import', project: defaultProject }).future).toEqual([])
})

it('defaults the export preference for existing project files and persists a changed preference', () => {
  const { noInfoContainer, ...existing } = defaultProject
  expect(parseProject(JSON.stringify(existing)).noInfoContainer).toBe(false)
  expect(parseProject(JSON.stringify({ ...existing, noInfoContainer: true })).noInfoContainer).toBe(true)
})
