import { useEffect, useRef, useState, type ChangeEvent } from 'react'
import { Check, Download, FileDown, FolderOpen, Hand, MapPin, Pencil, Redo2, Route, Undo2, X } from 'lucide-react'
import { drawAttribution, sources } from './attribution'
import { download } from './download'
import { exportPng } from './exportService'
import { MapView, type MapController } from './MapView'
import { designSize } from './printFrame'
import { maxProjectBytes, maxRoutePoints, maxRoutes, maxStops, parseProject, type Camera, type Coordinate, type Tool } from './project'
import { useProject } from './projectStore'
import { drawOverlay } from './routeRenderer'
import { StylePanel } from './StylePanel'

const tools = [
  { id: 'pan', title: 'Karte verschieben', label: 'Verschieben', icon: Hand },
  { id: 'draw', title: 'Route zeichnen', label: 'Zeichnen', icon: Pencil },
  { id: 'stop', title: 'Stopp setzen', label: 'Stopp', icon: MapPin },
] as const

const exportPresets = { square: 'quadratisch', custom: 'individuell' } as const

const hints = {
  pan: 'Karte im Druckrahmen ausrichten',
  draw: 'Mit gedrücktem Zeiger zeichnen',
  stop: 'Klicken zum Setzen · Ziehen zum Verschieben',
}

export function App() {
  const { project, dispatch, past, future, saved } = useProject()
  const [tool, setTool] = useState<Tool>('pan')
  const [selected, setSelected] = useState<string | null>(null)
  const [ready, setReady] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [notice, setNotice] = useState<{ message: string; error: boolean } | null>(null)
  const controller = useRef<MapController>(null)
  const input = useRef<HTMLInputElement>(null)
  const exportActive = useRef(false)

  function cameraChanged(camera: Camera) {
    dispatch({ type: 'update', update: (current) => ({ ...current, map: { ...current.map, ...camera } }) })
  }

  function deleteStop() {
    if (!selected) return
    dispatch({ type: 'edit', update: (current) => ({ ...current, stops: current.stops.filter((stop) => stop.id !== selected) }) })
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
      } else if (tool === 'stop' && selected && (event.key === 'Delete' || event.key === 'Backspace')) {
        event.preventDefault()
        deleteStop()
      } else if (event.key === 'Escape') {
        setTool('pan')
        setSelected(null)
      }
    }
    window.addEventListener('keydown', keyDown)
    return () => window.removeEventListener('keydown', keyDown)
  }, [selected, tool, dispatch])

  function addRoute(coordinates: Coordinate[]) {
    const count = project.routes.reduce((sum, section) => sum + section.coordinates.length, 0)
    if (project.routes.length >= maxRoutes || count + coordinates.length > maxRoutePoints) {
      setNotice({ message: 'Das Projekt hat die maximale Anzahl an Routenabschnitten oder Routenpunkten erreicht.', error: true })
      return
    }
    const route = { id: crypto.randomUUID(), coordinates }
    dispatch({ type: 'edit', update: (current) => ({ ...current, routes: [...current.routes, route] }) })
  }

  function addStop(coordinate: Coordinate) {
    if (project.stops.length >= maxStops) {
      setNotice({ message: 'Das Projekt hat die maximale Anzahl an Stopps erreicht.', error: true })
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

  function snapshot() {
    const camera = controller.current?.snapshot()
    return { ...project, map: { ...project.map, ...camera } }
  }

  async function importProject(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0]
    event.currentTarget.value = ''
    if (!file) return
    try {
      if (file.size > maxProjectBytes) throw new Error('Die Projektdatei ist zu groß.')
      const imported = parseProject(await file.text())
      dispatch({ type: 'import', project: imported })
      setSelected(null)
      setTool('pan')
      setNotice({ message: 'Projekt geöffnet.', error: false })
    } catch (error) {
      setNotice({ message: error instanceof Error ? error.message : 'Das Projekt konnte nicht geöffnet werden.', error: true })
    }
  }

  function saveProject() {
    download(new Blob([JSON.stringify(snapshot())], { type: 'application/json' }), 'reisekarte.json')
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
        drawAttribution(context, size)
      })
      const { preset } = current.paper
      const filename = preset === 'square' || preset === 'custom' ? exportPresets[preset] : preset.toLowerCase()
      download(file, `reisekarte-${filename}-${current.paper.dpi}dpi.png`)
      setNotice({ message: 'PNG ist fertig.', error: false })
    } catch (error) {
      setNotice({ message: error instanceof Error ? error.message : 'Das PNG konnte nicht exportiert werden.', error: true })
    } finally {
      exportActive.current = false
      setExporting(false)
    }
  }

  const toolbar = <div className="map-toolbar" role="group" aria-label="Kartenwerkzeuge">
    {tools.map(({ id, title, label, icon: Icon }) => <button key={id} type="button" title={title} aria-label={title}
      aria-pressed={tool === id} onClick={() => { setTool(id); if (id !== 'stop') setSelected(null) }}>
      <Icon size={18} /><span>{label}</span>
    </button>)}
    <span className="toolbar-divider" aria-hidden="true" />
    <button type="button" title="Rückgängig (Strg+Z)" aria-label="Rückgängig" disabled={!past.length}
      onClick={() => { dispatch({ type: 'undo' }); setSelected(null) }}><Undo2 size={18} /></button>
    <button type="button" title="Wiederholen (Strg+Umschalt+Z)" aria-label="Wiederholen" disabled={!future.length}
      onClick={() => { dispatch({ type: 'redo' }); setSelected(null) }}><Redo2 size={18} /></button>
  </div>

  return <main className="editor">
    <header className="topbar">
      <div className="brand"><span className="brand-icon"><Route size={21} strokeWidth={2.2} /></span><h1>RouteImageCreator</h1></div>
      <div className="header-actions">
        <button className="secondary-button project-button" type="button" aria-label="Projekt öffnen" title="Projekt öffnen" onClick={() => input.current?.click()}><FolderOpen size={18} /><span>Öffnen</span></button>
        <input ref={input} type="file" accept=".json,application/json" aria-label="Projektdatei" hidden onChange={importProject} />
        <button className="secondary-button project-button" type="button" aria-label="Projekt speichern" title="Projekt speichern" onClick={saveProject}><FileDown size={18} /><span>Projektdatei</span></button>
        <button className="primary-button" type="button" aria-label={exporting ? 'Export läuft' : 'PNG exportieren'} disabled={!ready || exporting} onClick={saveImage}>
          {exporting ? <span className="spinner" /> : <Download size={18} />}<span className="export-label-wide">{exporting ? 'Export läuft' : 'PNG exportieren'}</span><span className="export-label-compact" aria-hidden="true">PNG</span>
        </button>
      </div>
    </header>
    <div className="editor-body">
      <div className="map-column">
        <MapView project={project} tool={tool} selected={selected} controller={controller} toolbar={toolbar}
          onCamera={cameraChanged} onReady={setReady} onRoute={addRoute} onStop={addStop} onMoveStop={moveStop} onSelect={setSelected} />
        <footer className="map-footer">
          <span className="tool-hint">{hints[tool]}</span>
          <span className="sources">{sources.map(({ title, url }) => <a key={url} href={url} target="_blank" rel="noreferrer">{title}</a>)}</span>
        </footer>
      </div>
      <StylePanel project={project} selected={selected}
        onPaper={(paper) => dispatch({ type: 'update', update: (current) => ({ ...current, paper }) })}
        onMapStyle={(styleId) => dispatch({ type: 'update', update: (current) => ({ ...current, map: { ...current.map, styleId } }) })}
        onRouteStyle={(routeStyle) => dispatch({ type: 'update', update: (current) => ({ ...current, routeStyle }) })}
        onStopStyle={(stopStyle) => dispatch({ type: 'update', update: (current) => ({ ...current, stopStyle }) })}
        onClearRoute={() => dispatch({ type: 'edit', update: (current) => ({ ...current, routes: [] }) })}
        onDeleteStop={deleteStop} />
    </div>
    {!saved && <div className="storage-warning" role="status">Lokales Speichern ist in diesem Browser nicht verfügbar.</div>}
    {notice && <div className={`notice ${notice.error ? 'notice-error' : ''}`} role={notice.error ? 'alert' : 'status'}>
      {!notice.error && <Check size={18} />}<span>{notice.message}</span>
      <button className="icon-button" type="button" aria-label="Meldung schließen" onClick={() => setNotice(null)}><X size={17} /></button>
    </div>}
  </main>
}
