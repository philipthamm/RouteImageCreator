import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { ClipboardPaste, Copy, Eraser, Map as MapIcon, MapPin, Route, Sheet, Trash2, Type } from 'lucide-react'
import { labelFonts, maxLabelLength, maxLabelSize, maxMm, minLabelSize, minMm, pixels, presets, styles, type MapLabel, type Paper, type Project } from './project'

interface Props {
  project: Project
  selected: string | null
  erasing: boolean
  labeling: boolean
  onPaper: (paper: Paper) => void
  onNoInfoContainer: (enabled: boolean) => void
  onDownloadCredits: () => void
  onMapStyle: (style: Project['map']['styleId']) => void
  onMapLabels: (showLabels: boolean) => void
  onRouteStyle: (style: Project['routeStyle']) => void
  onToggleEraser: () => void
  onStopStyle: (style: Project['stopStyle']) => void
  onClearRoute: () => void
  onSelectStop: (id: string) => void
  onDeleteStop: (id: string) => void
  onSelectLabel: (id: string) => void
  onEditLabel: (id: string, changes: Partial<Omit<MapLabel, 'id' | 'coordinate'>>) => void
  onDeleteLabel: () => void
  onCopyLabel: () => void
  onPasteLabel: () => void
  canPasteLabel: boolean
}

const routeColors = [
  { title: 'Brick red', value: '#b93927' },
  { title: 'Petrol', value: '#167767' },
  { title: 'Midnight blue', value: '#283e68' },
  { title: 'Ochre', value: '#b06d1a' },
  { title: 'Black', value: '#292c2b' },
]

const decimal = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 })
const integer = new Intl.NumberFormat('en-US')
const papers = { A5: 'A5', A4: 'A4', A3: 'A3', square: 'Square', custom: 'Custom' } as const
const patterns = { dots: 'Dots', dashes: 'Dashes', solid: 'Solid' } as const

const tabs = [
  { id: 'paper', title: 'Paper', icon: Sheet },
  { id: 'map', title: 'Map', icon: MapIcon },
  { id: 'route', title: 'Route', icon: Route },
  { id: 'stops', title: 'Stops', icon: MapPin },
  { id: 'labels', title: 'Labels', icon: Type },
] as const

type Tab = (typeof tabs)[number]['id']

function Panel({ tab, active, prefix, children }: { tab: Tab; active: Tab; prefix: string; children: ReactNode }) {
  return <section className="settings-group" role="tabpanel" id={`${prefix}-panel-${tab}`}
    aria-labelledby={`${prefix}-tab-${tab}`} hidden={active !== tab} tabIndex={0}>
    {children}
  </section>
}

function Choices<T extends string | number>({ legend, choices, value, onChange }: {
  legend: string
  choices: [T, string][]
  value: T
  onChange: (choice: T) => void
}) {
  return <fieldset className="segmented">
    <legend className="sr-only">{legend}</legend>
    {choices.map(([choice, label]) => <button
      key={choice} type="button" aria-pressed={choice === value} onClick={() => onChange(choice)}
    >{label}</button>)}
  </fieldset>
}

function Range({ label, value, min, max, suffix = '', onChange }: {
  label: string
  value: number
  min: number
  max: number
  suffix?: string
  onChange: (value: number) => void
}) {
  return <label className="range-field">
    <span>{label}</span>
    <output aria-hidden="true">{value}{suffix}</output>
    <input type="range" aria-label={label} min={min} max={max} value={value} onChange={(event) => onChange(event.currentTarget.valueAsNumber)} />
  </label>
}

function Dimension({ label, value, onChange }: { label: string; value: number; onChange: (value: number) => void }) {
  const [draft, setDraft] = useState(String(value))
  useEffect(() => setDraft(String(value)), [value])
  return <label className="dimension">
    <span>{label} in mm</span>
    <input type="number" step="any" min={minMm} max={maxMm} value={draft}
      onChange={(event) => setDraft(event.currentTarget.value)}
      onBlur={() => {
        const next = Number(draft)
        if (!draft.trim() || !Number.isFinite(next)) {
          setDraft(String(value))
          return
        }
        const clamped = Math.round(Math.max(minMm, Math.min(maxMm, next)) * 100) / 100
        setDraft(String(clamped))
        if (value !== clamped) onChange(clamped)
      }}
      onKeyDown={(event) => { if (event.key === 'Enter') event.currentTarget.blur() }}
    />
  </label>
}

export function StylePanel({
  project, selected, erasing, labeling, onPaper, onNoInfoContainer, onDownloadCredits, onMapStyle, onMapLabels,
  onRouteStyle, onToggleEraser, onStopStyle, onClearRoute, onSelectStop, onDeleteStop, onSelectLabel, onEditLabel, onDeleteLabel,
  onCopyLabel, onPasteLabel, canPasteLabel,
}: Props) {
  const [active, setActive] = useState<Tab>('paper')
  const prefix = useId()
  const content = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => { if (labeling) setActive('labels') }, [labeling])
  useLayoutEffect(() => { content.current?.scrollTo(0, 0) }, [active])
  const panel = { active, prefix }
  const { paper, map, routeStyle, stopStyle } = project
  const resolution = pixels(paper)
  const landscape = paper.widthMm >= paper.heightMm
  const selectedStop = project.stops.findIndex((stop) => stop.id === selected)
  const stop = project.stops[selectedStop]
  const label = project.labels.find((item) => item.id === selected)

  function setPreset(preset: Paper['preset']) {
    if (preset === 'custom') {
      onPaper({ ...paper, preset })
      return
    }
    const [short, long] = presets[preset]
    onPaper({ ...paper, preset, widthMm: landscape ? long : short, heightMm: landscape ? short : long })
  }

  function moveTab(event: KeyboardEvent<HTMLDivElement>) {
    const index = tabs.findIndex((tab) => tab.id === active)
    const direction = event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0
    let next: number
    if (event.key === 'Home') next = 0
    else if (event.key === 'End') next = tabs.length - 1
    else if (direction) next = (index + direction + tabs.length) % tabs.length
    else return
    event.preventDefault()
    setActive(tabs[next].id)
    event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]')[next]?.focus()
  }

  return <aside className="settings" aria-label="Settings">
    <div className="settings-tabs" role="tablist" aria-label="Settings" onKeyDown={moveTab}>
      {tabs.map(({ id, title, icon: Icon }) => <button key={id} type="button" role="tab"
        id={`${prefix}-tab-${id}`} aria-controls={`${prefix}-panel-${id}`}
        aria-selected={active === id} tabIndex={active === id ? 0 : -1} onClick={() => setActive(id)}>
        <Icon size={16} aria-hidden="true" /><span>{title}</span>
      </button>)}
    </div>
    <div className="settings-content" ref={content}>
      <Panel tab="paper" {...panel}>
        <label className="select-field">
          <span className="sr-only">Paper size</span>
          <select value={paper.preset} onChange={(event) => setPreset(event.currentTarget.value as Paper['preset'])}>
            {Object.entries(papers).map(([id, title]) => <option key={id} value={id}>{title}</option>)}
          </select>
        </label>
        {paper.preset === 'custom' && <div className="dimensions">
          <Dimension label="Width" value={paper.widthMm} onChange={(widthMm) => onPaper({ ...paper, widthMm })} />
          <Dimension label="Height" value={paper.heightMm} onChange={(heightMm) => onPaper({ ...paper, heightMm })} />
        </div>}
        {paper.widthMm !== paper.heightMm && <Choices legend="Orientation" choices={[['landscape', 'Landscape'], ['portrait', 'Portrait']]}
          value={landscape ? 'landscape' : 'portrait'} onChange={(value) => {
            if ((value === 'landscape') !== landscape) onPaper({ ...paper, widthMm: paper.heightMm, heightMm: paper.widthMm })
          }} />}
        <Choices legend="Resolution" choices={[[300, '300 dpi'], [600, '600 dpi']]} value={paper.dpi} onChange={(dpi) => onPaper({ ...paper, dpi })} />
        <div className="paper-summary">
          <span>{decimal.format(paper.widthMm)} × {decimal.format(paper.heightMm)} mm</span>
          <output data-testid="pixel-size" aria-label="Pixel dimensions">{integer.format(resolution.width)} × {integer.format(resolution.height)} px</output>
        </div>
        <div className="export-options">
          <label className="checkbox-field">
            <input type="checkbox" checked={project.noInfoContainer} onChange={(event) => onNoInfoContainer(event.currentTarget.checked)} />
            No info Container
          </label>
          <button className="credits-button" type="button" onClick={onDownloadCredits}>Download map credits</button>
        </div>
      </Panel>

      <Panel tab="map" {...panel}>
        <Choices legend="Map style" choices={Object.entries(styles) as [keyof typeof styles, string][]} value={map.styleId} onChange={onMapStyle} />
        <label className="checkbox-field">
          <input type="checkbox" checked={map.showLabels} onChange={(event) => onMapLabels(event.currentTarget.checked)} />
          Show map labels
        </label>
      </Panel>

      <Panel tab="route" {...panel}>
        <button className="subtle-button" type="button" aria-pressed={erasing} onClick={onToggleEraser}>
          <Eraser size={15} /> Route eraser
        </button>
        <Choices legend="Route pattern" choices={Object.entries(patterns) as [keyof typeof patterns, string][]}
          value={routeStyle.pattern} onChange={(pattern) => onRouteStyle({ ...routeStyle, pattern })} />
        <div className="color-row">
          <span>Color</span>
          <div className="swatches">
            {routeColors.map(({ title, value }) => <button type="button" key={value} aria-label={title} aria-pressed={routeStyle.color === value}
              title={title} style={{ backgroundColor: value }} onClick={() => onRouteStyle({ ...routeStyle, color: value })} />)}
          </div>
          <label className="color-picker" style={{ backgroundColor: routeStyle.color }}>
            <span className="sr-only">Route color</span>
            <input type="color" value={routeStyle.color} onChange={(event) => onRouteStyle({ ...routeStyle, color: event.currentTarget.value })} />
          </label>
        </div>
        <Range label={routeStyle.pattern === 'dots' ? 'Dot size' : 'Line width'} value={routeStyle.size} min={2} max={24}
          onChange={(size) => onRouteStyle({ ...routeStyle, size })} />
        {routeStyle.pattern !== 'solid' && <Range label="Spacing" value={routeStyle.spacing} min={2} max={50}
          onChange={(spacing) => onRouteStyle({ ...routeStyle, spacing })} />}
        <Range label="Opacity" value={Math.round(routeStyle.opacity * 100)} min={10} max={100} suffix=" %"
          onChange={(opacity) => onRouteStyle({ ...routeStyle, opacity: opacity / 100 })} />
        {project.routes.length > 0 && <button className="subtle-button" type="button" onClick={onClearRoute}><Trash2 size={15} /> Delete route</button>}
      </Panel>

      <Panel tab="stops" {...panel}>
        <div className="color-row">
          <span>Color</span>
          <label className="color-picker" style={{ backgroundColor: stopStyle.color }}>
            <span className="sr-only">Stop color</span>
            <input type="color" value={stopStyle.color} onChange={(event) => onStopStyle({ ...stopStyle, color: event.currentTarget.value })} />
          </label>
        </div>
        <Range label="Marker size" value={stopStyle.size} min={12} max={48} onChange={(size) => onStopStyle({ ...stopStyle, size })} />
        <label className="checkbox-field">
          <input type="checkbox" checked={stopStyle.outline} onChange={(event) => onStopStyle({ ...stopStyle, outline: event.currentTarget.checked })} />
          Contrasting outline
        </label>
        <label className="checkbox-field">
          <input type="checkbox" checked={stopStyle.numbered} onChange={(event) => onStopStyle({ ...stopStyle, numbered: event.currentTarget.checked })} />
          Numbering
        </label>
        {project.stops.length > 0 && <div className="label-field">
          <label htmlFor={`${prefix}-stop-picker`}>Map stop</label>
          <select id={`${prefix}-stop-picker`} value={stop?.id ?? ''} onChange={(event) => onSelectStop(event.currentTarget.value)}>
            <option value="" disabled>Select a stop</option>
            {project.stops.map((item, index) => <option key={item.id} value={item.id}>Stop {index + 1}</option>)}
          </select>
        </div>}
        {stop && <button className="subtle-button" type="button" onClick={() => onDeleteStop(stop.id)}><Trash2 size={15} /> Delete stop {selectedStop + 1}</button>}
      </Panel>

      <Panel tab="labels" {...panel}>
        {project.labels.length > 0 && <div className="label-field">
          <label htmlFor={`${prefix}-label-picker`}>Map label</label>
          <select id={`${prefix}-label-picker`} value={label?.id ?? ''} onChange={(event) => onSelectLabel(event.currentTarget.value)}>
            <option value="" disabled>Select a label</option>
            {project.labels.map((item) => <option key={item.id} value={item.id}>{item.text.trim() || 'Untitled label'}</option>)}
          </select>
        </div>}
        {(label || canPasteLabel) && <div className="label-clipboard">
          <button className="secondary-button" type="button" disabled={!label} onClick={onCopyLabel}><Copy size={15} /> Copy label</button>
          <button className="secondary-button" type="button" disabled={!canPasteLabel} onClick={onPasteLabel}><ClipboardPaste size={15} /> Paste label</button>
        </div>}
        {label ? <>
          <div className="label-field">
            <label htmlFor={`${prefix}-label-text`}>Label text</label>
            <textarea id={`${prefix}-label-text`} rows={2} maxLength={maxLabelLength} value={label.text}
              onChange={(event) => onEditLabel(label.id, { text: event.currentTarget.value })} />
          </div>
          <div className="label-field">
            <label htmlFor={`${prefix}-label-font`}>Font</label>
            <select id={`${prefix}-label-font`} value={label.font} onChange={(event) => onEditLabel(label.id, { font: event.currentTarget.value as MapLabel['font'] })}>
              {Object.entries(labelFonts).map(([id, title]) => <option key={id} value={id}>{title}</option>)}
            </select>
          </div>
          <Range label="Label size" value={label.size} min={minLabelSize} max={maxLabelSize}
            onChange={(size) => onEditLabel(label.id, { size })} />
          <div className="color-row">
            <span>Text color</span>
            <label className="color-picker" style={{ backgroundColor: label.color }}>
              <span className="sr-only">Label text color</span>
              <input type="color" value={label.color} onChange={(event) => onEditLabel(label.id, { color: event.currentTarget.value })} />
            </label>
          </div>
          <label className="checkbox-field">
            <input type="checkbox" checked={label.outline} onChange={(event) => onEditLabel(label.id, { outline: event.currentTarget.checked })} />
            Text outline
          </label>
          {label.outline && <div className="color-row">
            <span>Outline color</span>
            <label className="color-picker" style={{ backgroundColor: label.outlineColor }}>
              <span className="sr-only">Label outline color</span>
              <input type="color" value={label.outlineColor}
                onChange={(event) => onEditLabel(label.id, { outlineColor: event.currentTarget.value })} />
            </label>
          </div>}
          <button className="subtle-button" type="button" onClick={onDeleteLabel}><Trash2 size={15} /> Delete label</button>
        </> : <p className="label-help">Use the Text tool to place a label on the map.</p>}
      </Panel>
    </div>
  </aside>
}
