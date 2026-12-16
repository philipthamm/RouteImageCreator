import { useEffect, useRef, useState, type ChangeEvent } from 'react'
import { Check, Crop, Download, FileDown, FolderOpen, MapPin, MousePointer2, Pencil, Redo2, Route, Type, Undo2, X } from 'lucide-react'
import { drawAttribution, mapCredits, sources } from './attribution'
import { download } from './download'
import { exportPng } from './exportService'
import { MapView, type MapController } from './MapView'
import { designSize } from './printFrame'
import { defaultLabelStyle, labelStyleOf, maxLabels, maxProjectBytes, maxRouteLongitude, maxRoutePoints, maxRoutes, maxStops,
  parseProject, type Camera, type Coordinate, type LabelStyle, type MapLabel, type Project, type Tool } from './project'
import { useProject } from './projectStore'
import { drawOverlay } from './routeRenderer'
import { StylePanel } from './StylePanel'

const tools = [
  { id: 'navigate', title: 'Navigate map', label: 'Navigate', icon: MousePointer2 },
  { id: 'pan', title: 'Set print frame', label: 'Frame', icon: Crop },
  { id: 'draw', title: 'Draw route', label: 'Draw', icon: Pencil },
  { id: 'stop', title: 'Add stop', label: 'Stop', icon: MapPin },
  { id: 'label', title: 'Add text label', label: 'Text', icon: Type },
] as const

const hints = {
  navigate: 'Drag or zoom to explore the map. The print frame is locked.',
  pan: 'Position the map inside the print frame',
  draw: 'Drag to draw. Two fingers or Shift-drag to pan.',
  erase: 'Drag across the route to erase. Two fingers or Shift-drag to pan.',
  stop: 'Tap to add, drag to move. Two fingers or Shift-drag to pan.',
  label: 'Tap to type. Double-click to edit. Drag to move.',
}

export function App() {
  const { project, dispatch, past, future, saved } = useProject()
  const [tool, setTool] = useState<Tool>('navigate')
  const [selected, setSelected] = useState<string | null>(null)
  const [copiedLabel, setCopiedLabel] = useState<MapLabel | null>(null)
  const [ready, setReady] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [notice, setNotice] = useState<{ message: string; error: boolean } | null>(null)
  const controller = useRef<MapController>(null)
  const input = useRef<HTMLInputElement>(null)
  const exportActive = useRef(false)
  const selectedLabel = project.labels.find((label) => label.id === selected)
  const labelStyle = project.labelStyle ?? project.labels.at(-1) ?? defaultLabelStyle

  function cameraChanged(camera: Camera) {
    dispatch({ type: 'update', update: (current) => ({ ...current, map: { ...current.map, ...camera } }) })
  }

  function deleteStop(id: string) {
    dispatch({ type: 'edit', update: (current) => ({ ...current, stops: current.stops.filter((stop) => stop.id !== id) }) })
    setSelected((current) => current === id ? null : current)
  }

  function deleteLabel() {
    if (!selected) return
    dispatch({ type: 'edit', update: (current) => ({ ...current, labels: current.labels.filter((label) => label.id !== selected) }) })
    setSelected(null)
  }

  useEffect(() => {
    function keyDown(event: KeyboardEvent) {
      if (event.defaultPrevented || (event.target instanceof HTMLElement && event.target.closest('input, select, textarea, [contenteditable]'))) return
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
        event.preventDefault()
        dispatch({ type: event.shiftKey ? 'redo' : 'undo' })
        setSelected(null)
      } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'y') {
        event.preventDefault()
        dispatch({ type: 'redo' })
        setSelected(null)
      } else if (tool === 'label' && (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'c' && selectedLabel) {
        event.preventDefault()
        copyLabel()
      } else if (tool === 'label' && (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'v' && copiedLabel && ready) {
        event.preventDefault()
        pasteLabel()
      } else if ((tool === 'stop' || tool === 'label') && selected && (event.key === 'Delete' || event.key === 'Backspace')) {
        event.preventDefault()
        if (tool === 'label') deleteLabel()
        else deleteStop(selected)
      } else if (event.key === 'Escape') {
        setTool('navigate')
        setSelected(null)
      }
    }
    window.addEventListener('keydown', keyDown)
    return () => window.removeEventListener('keydown', keyDown)
  })

  function addRoute(coordinates: Coordinate[]) {
    const count = project.routes.reduce((sum, section) => sum + section.coordinates.length, 0)
    if (project.routes.length >= maxRoutes || count + coordinates.length > maxRoutePoints) {
      setNotice({ message: 'This project has reached the limit for route segments or points.', error: true })
      return
    }
    const route = { id: crypto.randomUUID(), coordinates }
    dispatch({ type: 'edit', update: (current) => ({ ...current, routes: [...current.routes, route] }) })
  }

  function applyErasure(routes: Project['routes']) {
    const points = routes.reduce((sum, route) => sum + route.coordinates.length, 0)
    const exceedsLongitudeRange = routes.some((route) => route.coordinates.some(([lng]) => Math.abs(lng) > maxRouteLongitude))
    if (routes.length > maxRoutes || points > maxRoutePoints || exceedsLongitudeRange) {
      setNotice({ message: 'This cut would exceed the route limits for this project.', error: true })
      return
    }
    dispatch({ type: 'edit', update: (current) => ({ ...current, routes }) })
  }

  function addStop(coordinate: Coordinate) {
    if (project.stops.length >= maxStops) {
      setNotice({ message: 'This project has reached the stop limit.', error: true })
      return
    }
    const stop = { id: crypto.randomUUID(), coordinate }
    dispatch({ type: 'edit', update: (current) => ({ ...current, stops: [...current.stops, stop] }) })
    setSelected(stop.id)
  }

  function moveStop(id: string, coordinate: Coordinate) {
    dispatch({ type: 'edit', update: (current) => ({
      ...current, stops: current.stops.map((stop) => stop.id === id ? { ...stop, coordinate } : stop),
    }) })
  }

  function addLabel(coordinate: Coordinate, text: string, style: LabelStyle) {
    if (project.labels.length >= maxLabels) {
      setNotice({ message: 'This project has reached the label limit.', error: true })
      return
    }
    const labelStyle = labelStyleOf(style)
    const label = { ...labelStyle, id: crypto.randomUUID(), coordinate, text }
    dispatch({ type: 'edit', labelStyle, update: (current) => ({ ...current, labels: [...current.labels, label] }) })
    setSelected(label.id)
  }

  function copyLabel() {
    if (selectedLabel) setCopiedLabel(selectedLabel)
  }

  function pasteLabel() {
    if (!copiedLabel || !ready || !controller.current) return
    const coordinate = controller.current.pastePosition(selectedLabel?.coordinate ?? copiedLabel.coordinate)
    addLabel(coordinate, copiedLabel.text, copiedLabel)
    setTool('label')
  }

  function updateLabel(id: string, changes: Partial<Omit<MapLabel, 'id'>>) {
    const label = project.labels.find((item) => item.id === id)
    if (!label) return
    const updated = { ...label, ...changes }
    dispatch({ type: 'edit', labelStyle: labelStyleOf(updated), update: (current) => ({
      ...current, labels: current.labels.map((item) => item.id === id ? { ...item, ...changes } : item),
    }) })
  }

  function selectLabel(id: string) {
    setTool('label')
    setSelected(id)
  }

  function snapshot() {
    const camera = controller.current?.snapshot()
    return camera ? { ...project, map: { ...project.map, center: camera.center, zoom: camera.zoom } } : project
  }

  async function importProject(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0]
    event.currentTarget.value = ''
    if (!file) return
    try {
      if (file.size > maxProjectBytes) throw new Error('The project file is too large.')
      const imported = parseProject(await file.text())
      dispatch({ type: 'import', project: imported })
      setSelected(null)
      setTool('navigate')
      setNotice({ message: 'Project opened.', error: false })
    } catch (error) {
      setNotice({ message: error instanceof Error ? error.message : 'The project could not be opened.', error: true })
    }
  }

  function saveProject() {
    download(new Blob([JSON.stringify(snapshot())], { type: 'application/json' }), 'travel-map.json')
  }

  async function saveImage() {
    if (exportActive.current || !ready || !controller.current) return
    exportActive.current = true
    setExporting(true)
    setNotice(null)
    const current = snapshot()
    const size = designSize(current.paper)
    try {
      const file = await exportPng(current, (context, map) => {
        drawOverlay(context, map, current, size)
        if (!current.noInfoContainer) drawAttribution(context, size)
      })
      const filename = current.paper.preset.toLowerCase()
      download(file, `travel-map-${filename}-${current.paper.dpi}dpi.png`)
      setNotice({ message: 'PNG is ready.', error: false })
    } catch (error) {
      setNotice({ message: error instanceof Error ? error.message : 'The PNG could not be exported.', error: true })
    } finally {
      exportActive.current = false
      setExporting(false)
    }
  }

  const toolbar = <div className="map-toolbar" role="group" aria-label="Map tools">
    {tools.map(({ id, title, label, icon: Icon }) => <button key={id} type="button" title={title} aria-label={title}
      aria-pressed={tool === id} onClick={() => { if (tool !== id) setSelected(null); setTool(id) }}>
      <Icon size={18} /><span>{label}</span>
    </button>)}
    <span className="toolbar-divider" aria-hidden="true" />
    <button type="button" title="Undo (Ctrl+Z)" aria-label="Undo" disabled={!past.length}
      onClick={() => { dispatch({ type: 'undo' }); setSelected(null) }}><Undo2 size={18} /></button>
    <button type="button" title="Redo (Ctrl+Shift+Z)" aria-label="Redo" disabled={!future.length}
      onClick={() => { dispatch({ type: 'redo' }); setSelected(null) }}><Redo2 size={18} /></button>
  </div>

  return <main className="editor">
    <header className="topbar">
      <div className="brand"><span className="brand-icon"><Route size={21} strokeWidth={2.2} /></span><h1>RouteImageCreator</h1></div>
      <div className="header-actions">
        <button className="secondary-button project-button" type="button" aria-label="Open project" title="Open project" onClick={() => input.current?.click()}><FolderOpen size={18} /><span>Open</span></button>
        <input ref={input} type="file" accept=".json,application/json" aria-label="Project file" hidden onChange={importProject} />
        <button className="secondary-button project-button" type="button" aria-label="Save project" title="Save project" onClick={saveProject}><FileDown size={18} /><span>Project file</span></button>
        <button className="primary-button" type="button" aria-label={exporting ? 'Exporting' : 'Export PNG'} disabled={!ready || exporting} onClick={saveImage}>
          {exporting ? <span className="spinner" /> : <Download size={18} />}<span className="export-label-wide">{exporting ? 'Exporting' : 'Export PNG'}</span><span className="export-label-compact" aria-hidden="true">PNG</span>
        </button>
      </div>
    </header>
    <div className="editor-body">
      <div className="map-column">
        <MapView project={project} tool={tool} selected={selected} labelStyle={labelStyle} controller={controller} toolbar={toolbar}
          onCamera={cameraChanged} onReady={setReady} onRoute={addRoute} onEraseRoutes={applyErasure}
          onStop={addStop} onMoveStop={moveStop} onSelect={setSelected}
          onLabel={addLabel} onMoveLabel={(id, coordinate) => updateLabel(id, { coordinate })}
          onEditLabelText={(id, text) => updateLabel(id, { text })} onActivateLabel={selectLabel} />
        <footer className="map-footer">
          <span className="tool-hint">{hints[tool]}</span>
          <span className="sources">{sources.map(({ title, url }) => <a key={url} href={url} target="_blank" rel="noreferrer">{title}</a>)}</span>
        </footer>
      </div>
      <StylePanel project={project} selected={selected} erasing={tool === 'erase'} labeling={tool === 'label'}
        onNoInfoContainer={(noInfoContainer) => dispatch({ type: 'update', update: (current) => ({ ...current, noInfoContainer }) })}
        onDownloadCredits={() => download(new Blob([mapCredits], { type: 'text/plain' }), 'map-credits.txt')}
        onPaper={(paper) => dispatch({ type: 'update', update: (current) => ({ ...current, paper }) })}
        onMapStyle={(styleId) => dispatch({ type: 'update', update: (current) => ({ ...current, map: { ...current.map, styleId } }) })}
        onMapLabels={(showLabels) => dispatch({ type: 'update', update: (current) => ({ ...current, map: { ...current.map, showLabels } }) })}
        onRouteStyle={(routeStyle) => dispatch({ type: 'update', update: (current) => ({ ...current, routeStyle }) })}
        onToggleEraser={() => { setSelected(null); setTool(tool === 'erase' ? 'draw' : 'erase') }}
        onStopStyle={(stopStyle) => dispatch({ type: 'update', update: (current) => ({ ...current, stopStyle }) })}
        onClearRoute={() => dispatch({ type: 'edit', update: (current) => ({ ...current, routes: [] }) })}
        onSelectStop={(id) => { setSelected(id); setTool('stop') }} onDeleteStop={deleteStop} onDeleteLabel={deleteLabel}
        onSelectLabel={selectLabel} onEditLabel={updateLabel}
        onCopyLabel={copyLabel} onPasteLabel={pasteLabel} canPasteLabel={ready && !!copiedLabel} />
    </div>
    {!saved && <div className="storage-warning" role="status">Local storage is unavailable in this browser.</div>}
    {notice && <div className={`notice ${notice.error ? 'notice-error' : ''}`} role={notice.error ? 'alert' : 'status'}>
      {!notice.error && <Check size={18} />}<span>{notice.message}</span>
      <button className="icon-button" type="button" aria-label="Dismiss message" onClick={() => setNotice(null)}><X size={17} /></button>
    </div>}
  </main>
}
