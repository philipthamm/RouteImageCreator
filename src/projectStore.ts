import { useEffect, useReducer, useState } from 'react'
import { defaultProject, parseProject, type Geometry, type LabelStyle, type Project } from './project'

export const storageKey = 'route-image-creator/project-v1'
type Update<T> = (current: T) => T

interface State {
  project: Project
  past: Geometry[]
  future: Geometry[]
}

type Action =
  | { type: 'update'; update: Update<Project> }
  | { type: 'edit'; update: Update<Geometry>; labelStyle?: LabelStyle }
  | { type: 'import'; project: Project }
  | { type: 'undo' }
  | { type: 'redo' }

function geometryOf({ routes, stops, labels }: Project): Geometry {
  return { routes, stops, labels }
}

export function projectReducer(state: State, action: Action): State {
  switch (action.type) {
    case 'update': return { ...state, project: action.update(state.project) }
    case 'import': return { project: action.project, past: [], future: [] }
    case 'edit': {
      const before = geometryOf(state.project)
      const after = action.update(before)
      if (before.routes === after.routes && before.stops === after.stops && before.labels === after.labels) return state
      const project = { ...state.project, ...after }
      if (action.labelStyle) project.labelStyle = action.labelStyle
      return { project, past: [...state.past.slice(-39), before], future: [] }
    }
    case 'undo': {
      const previous = state.past.at(-1)
      if (!previous) return state
      return {
        project: { ...state.project, ...previous },
        past: state.past.slice(0, -1), future: [geometryOf(state.project), ...state.future],
      }
    }
    case 'redo': {
      const [next, ...future] = state.future
      if (!next) return state
      return { project: { ...state.project, ...next }, past: [...state.past, geometryOf(state.project)], future }
    }
  }
}

function restore() {
  try {
    const json = localStorage.getItem(storageKey)
    return { project: json ? parseProject(json) : defaultProject, restored: true }
  } catch {
    return { project: defaultProject, restored: false }
  }
}

export function useProject() {
  const [initial] = useState(restore)
  const [state, dispatch] = useReducer(projectReducer, { project: initial.project, past: [], future: [] })
  const [saved, setSaved] = useState(initial.restored)

  useEffect(() => {
    function save() {
      try {
        localStorage.setItem(storageKey, JSON.stringify(state.project))
        setSaved(true)
      } catch {
        setSaved(false)
      }
    }
    const timer = window.setTimeout(save, 180)
    window.addEventListener('pagehide', save)
    return () => {
      clearTimeout(timer)
      window.removeEventListener('pagehide', save)
    }
  }, [state.project])

  return { ...state, dispatch, saved }
}
