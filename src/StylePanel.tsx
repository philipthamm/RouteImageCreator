import { useEffect, useState, type ReactNode } from 'react'
import { Map as MapIcon, MapPin, Route, Sheet, Trash2 } from 'lucide-react'
import { maxMm, minMm, pixels, presets, styles, type Paper, type Project } from './project'

interface Props {
  project: Project
  selected: string | null
  onPaper: (paper: Paper) => void
  onMapStyle: (style: Project['map']['styleId']) => void
  onRouteStyle: (style: Project['routeStyle']) => void
  onStopStyle: (style: Project['stopStyle']) => void
  onClearRoute: () => void
  onDeleteStop: () => void
}

const routeColors = [
  { title: 'Ziegelrot', value: '#b93927' },
  { title: 'Petrol', value: '#167767' },
  { title: 'Nachtblau', value: '#283e68' },
  { title: 'Ocker', value: '#b06d1a' },
  { title: 'Schwarz', value: '#292c2b' },
]

const decimal = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 2 })
const integer = new Intl.NumberFormat('de-DE')
const papers = { A5: 'DIN A5', A4: 'DIN A4', A3: 'DIN A3', square: 'Quadratisch', custom: 'Benutzerdefiniert' } as const
const patterns = { dots: 'Punkte', dashes: 'Striche', solid: 'Linie' } as const

function Group({ title, icon, children }: { title: string; icon: ReactNode; children: ReactNode }) {
  return <section className="settings-group">
    <h2>{icon}{title}</h2>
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
    <input type="range" min={min} max={max} value={value} onChange={(event) => onChange(event.currentTarget.valueAsNumber)} />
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

export function StylePanel({ project, selected, onPaper, onMapStyle, onRouteStyle, onStopStyle, onClearRoute, onDeleteStop }: Props) {
  const { paper, map, routeStyle, stopStyle } = project
  const resolution = pixels(paper)
  const landscape = paper.widthMm >= paper.heightMm
  const selectedStop = project.stops.findIndex((stop) => stop.id === selected)

  function setPreset(preset: Paper['preset']) {
    if (preset === 'custom') {
      onPaper({ ...paper, preset })
      return
    }
    const [short, long] = presets[preset]
    onPaper({ ...paper, preset, widthMm: landscape ? long : short, heightMm: landscape ? short : long })
  }

  return <aside className="settings" aria-label="Einstellungen">
    <Group title="Druckformat" icon={<Sheet size={17} />}>
      <label className="select-field">
        <span className="sr-only">Papierformat</span>
        <select value={paper.preset} onChange={(event) => setPreset(event.currentTarget.value as Paper['preset'])}>
          {Object.entries(papers).map(([id, title]) => <option key={id} value={id}>{title}</option>)}
        </select>
      </label>
      {paper.preset === 'custom' && <div className="dimensions">
        <Dimension label="Breite" value={paper.widthMm} onChange={(widthMm) => onPaper({ ...paper, widthMm })} />
        <Dimension label="Höhe" value={paper.heightMm} onChange={(heightMm) => onPaper({ ...paper, heightMm })} />
      </div>}
      {paper.widthMm !== paper.heightMm && <Choices legend="Ausrichtung" choices={[['landscape', 'Querformat'], ['portrait', 'Hochformat']]}
        value={landscape ? 'landscape' : 'portrait'} onChange={(value) => {
          if ((value === 'landscape') !== landscape) onPaper({ ...paper, widthMm: paper.heightMm, heightMm: paper.widthMm })
        }} />}
      <Choices legend="Druckauflösung" choices={[[300, '300 dpi'], [600, '600 dpi']]} value={paper.dpi} onChange={(dpi) => onPaper({ ...paper, dpi })} />
      <div className="paper-summary">
        <span>{decimal.format(paper.widthMm)} × {decimal.format(paper.heightMm)} mm</span>
        <output data-testid="pixel-size" aria-label="Pixelauflösung">{integer.format(resolution.width)} × {integer.format(resolution.height)} px</output>
      </div>
    </Group>

    <Group title="Kartenstil" icon={<MapIcon size={17} />}>
      <Choices legend="Kartenstil" choices={Object.entries(styles) as [keyof typeof styles, string][]} value={map.styleId} onChange={onMapStyle} />
    </Group>

    <Group title="Route" icon={<Route size={17} />}>
      <Choices legend="Linienart" choices={Object.entries(patterns) as [keyof typeof patterns, string][]}
        value={routeStyle.pattern} onChange={(pattern) => onRouteStyle({ ...routeStyle, pattern })} />
      <div className="color-row">
        <span>Farbe</span>
        <div className="swatches">
          {routeColors.map(({ title, value }) => <button type="button" key={value} aria-label={title} aria-pressed={routeStyle.color === value}
            title={title} style={{ backgroundColor: value }} onClick={() => onRouteStyle({ ...routeStyle, color: value })} />)}
        </div>
        <label className="color-picker" style={{ backgroundColor: routeStyle.color }}>
          <span className="sr-only">Routenfarbe</span>
          <input type="color" value={routeStyle.color} onChange={(event) => onRouteStyle({ ...routeStyle, color: event.currentTarget.value })} />
        </label>
      </div>
      <Range label={routeStyle.pattern === 'dots' ? 'Punktgröße' : 'Linienbreite'} value={routeStyle.size} min={2} max={24}
        onChange={(size) => onRouteStyle({ ...routeStyle, size })} />
      {routeStyle.pattern !== 'solid' && <Range label="Abstand" value={routeStyle.spacing} min={2} max={50}
        onChange={(spacing) => onRouteStyle({ ...routeStyle, spacing })} />}
      <Range label="Deckkraft" value={Math.round(routeStyle.opacity * 100)} min={10} max={100} suffix=" %"
        onChange={(opacity) => onRouteStyle({ ...routeStyle, opacity: opacity / 100 })} />
      {project.routes.length > 0 && <button className="subtle-button" type="button" onClick={onClearRoute}><Trash2 size={15} /> Route löschen</button>}
    </Group>

    <Group title="Stopps" icon={<MapPin size={17} />}>
      <div className="color-row">
        <span>Farbe</span>
        <label className="color-picker" style={{ backgroundColor: stopStyle.color }}>
          <span className="sr-only">Stoppfarbe</span>
          <input type="color" value={stopStyle.color} onChange={(event) => onStopStyle({ ...stopStyle, color: event.currentTarget.value })} />
        </label>
      </div>
      <Range label="Markergröße" value={stopStyle.size} min={12} max={48} onChange={(size) => onStopStyle({ ...stopStyle, size })} />
      <label className="checkbox-field">
        <input type="checkbox" checked={stopStyle.outline} onChange={(event) => onStopStyle({ ...stopStyle, outline: event.currentTarget.checked })} />
        Kontrastierender Rand
      </label>
      <label className="checkbox-field">
        <input type="checkbox" checked={stopStyle.numbered} onChange={(event) => onStopStyle({ ...stopStyle, numbered: event.currentTarget.checked })} />
        Nummerierung
      </label>
      {selectedStop >= 0 && <button className="subtle-button" type="button" onClick={onDeleteStop}><Trash2 size={15} /> Stopp {selectedStop + 1} löschen</button>}
    </Group>
  </aside>
}
