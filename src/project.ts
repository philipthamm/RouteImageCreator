import { z } from 'zod'

export const presets = {
  A5: [148, 210],
  A4: [210, 297],
  A3: [297, 420],
  square: [300, 300],
} as const

export const styles = {
  positron: 'Positron',
  liberty: 'Liberty',
  bright: 'Bright',
} as const

export const maxLatitude = 85.0511287798066
export const minZoom = 0
export const maxZoom = 22
export const minMm = 10
export const maxMm = 1000
export const maxRoutePoints = 20_000
export const maxRouteLongitude = 3600
export const maxRoutes = 500
export const maxStops = 500
export const maxLabels = 200
export const maxLabelLength = 120
export const minLabelSize = 10
export const maxLabelSize = 72
export const labelFonts = { sans: 'Sans serif', serif: 'Serif', mono: 'Monospace' } as const
export const maxProjectBytes = 4 * 1024 * 1024

const latitude = z.number().min(-maxLatitude).max(maxLatitude)
const coordinate = z.tuple([z.number().min(-maxRouteLongitude).max(maxRouteLongitude), latitude])
const center = z.tuple([z.number().min(-180).max(180), latitude])
const id = z.string().min(1).max(100)
const color = z.string().regex(/^#[0-9a-f]{6}$/i)
const labelStyleSchema = z.object({
  color, font: z.enum(['sans', 'serif', 'mono']), size: z.number().int().min(minLabelSize).max(maxLabelSize),
  outline: z.boolean(), outlineColor: color,
})
const geometry = z.object({
  routes: z.array(z.object({ id, coordinates: z.array(coordinate).min(2).max(maxRoutePoints) })).max(maxRoutes),
  stops: z.array(z.object({ id, coordinate: center })).max(maxStops),
  labels: z.array(z.object({
    id, coordinate: center, text: z.string().max(maxLabelLength), ...labelStyleSchema.shape,
  })).max(maxLabels).default([]),
})
const paperSchema = z.object({
  preset: z.enum(['A5', 'A4', 'A3', 'square', 'custom']),
  widthMm: z.number().min(minMm).max(maxMm),
  heightMm: z.number().min(minMm).max(maxMm),
  dpi: z.union([z.literal(300), z.literal(600)]),
}).refine(({ preset, widthMm, heightMm }) => {
  if (preset === 'custom') return true
  const [short, long] = presets[preset]
  return Math.min(widthMm, heightMm) === short && Math.max(widthMm, heightMm) === long
}, 'The dimensions do not match the paper format.')

const schema = z.object({
  version: z.literal(1),
  paper: paperSchema,
  noInfoContainer: z.boolean().default(false),
  map: z.object({
    styleId: z.enum(['positron', 'liberty', 'bright']),
    showLabels: z.boolean().default(true),
    center,
    zoom: z.number().min(minZoom).max(maxZoom),
  }),
  ...geometry.shape,
  labelStyle: labelStyleSchema.optional(),
  routeStyle: z.object({
    color, pattern: z.enum(['dots', 'dashes', 'solid']),
    size: z.number().min(2).max(24),
    spacing: z.number().min(2).max(50),
    opacity: z.number().min(0.1).max(1),
  }),
  stopStyle: z.object({ color, size: z.number().min(12).max(48), outline: z.boolean(), numbered: z.boolean() }),
}).refine(({ routes, stops, labels }) => {
  const ids = [...routes, ...stops, ...labels].map((item) => item.id)
  if (new Set(ids).size !== ids.length || routes.reduce((total, route) => total + route.coordinates.length, 0) > maxRoutePoints) return false
  return routes.every(({ coordinates }) =>
    Math.abs(coordinates[0][0]) <= 180 &&
    coordinates.every(([lng], index) => index === 0 || Math.abs(lng - coordinates[index - 1][0]) <= 180.00000001),
  )
}, 'Invalid identifiers or route coordinates.')

export type Project = z.infer<typeof schema>
export type Paper = Project['paper']
export type Geometry = z.infer<typeof geometry>
export type Coordinate = Project['map']['center']
export type MapLabel = Project['labels'][number]
export type LabelStyle = z.infer<typeof labelStyleSchema>
export type Camera = Pick<Project['map'], 'center' | 'zoom'>
export type Tool = 'navigate' | 'pan' | 'draw' | 'erase' | 'stop' | 'label'

export const defaultLabelStyle = {
  color: '#182724', font: 'sans', size: 28, outline: true, outlineColor: '#ffffff',
} satisfies LabelStyle

export function labelStyleOf({ color, font, size, outline, outlineColor }: LabelStyle): LabelStyle {
  return { color, font, size, outline, outlineColor }
}

export const defaultProject: Project = {
  version: 1,
  noInfoContainer: false,
  paper: { preset: 'A4', widthMm: 297, heightMm: 210, dpi: 300 },
  map: { styleId: 'positron', showLabels: true, center: [10.45, 46.5], zoom: 6.05 },
  routes: [],
  stops: [],
  labels: [],
  routeStyle: { color: '#b93927', pattern: 'dots', size: 7, spacing: 7, opacity: 1 },
  stopStyle: { color: '#9e3024', size: 25, outline: true, numbered: true },
}

export function pixels({ widthMm, heightMm, dpi }: Paper) {
  return { width: Math.round(widthMm / 25.4 * dpi), height: Math.round(heightMm / 25.4 * dpi) }
}

export function parseProject(json: string): Project {
  if (json.length > maxProjectBytes || new Blob([json]).size > maxProjectBytes) throw new Error('The project file is too large.')
  let value: unknown
  try {
    value = JSON.parse(json)
  } catch {
    throw new Error('The file does not contain valid JSON.')
  }
  if (!value || typeof value !== 'object' || !('version' in value) || value.version !== 1) {
    throw new Error('The project format is unsupported.')
  }
  const result = schema.safeParse(value)
  if (!result.success) throw new Error('The project file contains invalid settings or coordinates.')
  return result.data
}

export function wrapLongitude(longitude: number) {
  return ((longitude + 180) % 360 + 360) % 360 - 180
}

export function nearestLongitude(longitude: number, anchor: number) {
  return anchor + wrapLongitude(longitude - anchor)
}

export function styleUrl(style: Project['map']['styleId']) {
  return `https://tiles.openfreemap.org/styles/${style}`
}
