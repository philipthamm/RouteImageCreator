import type { Size } from './printFrame'

export const sources = [
  { title: '© OpenStreetMap contributors', url: 'https://www.openstreetmap.org/copyright' },
  { title: '© OpenMapTiles', url: 'https://openmaptiles.org/' },
  { title: 'OpenFreeMap', url: 'https://openfreemap.org/' },
]

export const mapCredits = [
  ...sources.map(({ title, url }) => `${title} — ${url}`),
  'OpenMapTiles schema license (CC BY 4.0) — https://creativecommons.org/licenses/by/4.0/',
].join('\n')

export function drawAttribution(context: CanvasRenderingContext2D, { width, height }: Size) {
  const padding = Math.min(6, width * 0.025, height * 0.025)
  const label = '© OpenStreetMap contributors'
  const url = 'https://www.openstreetmap.org/copyright'
  const providers = '© OpenMapTiles · OpenFreeMap'
  let lines = [label, url, providers]
  let fontSize = 11
  context.save()
  context.font = `500 ${fontSize}px system-ui, sans-serif`
  if (context.measureText(`${label} · ${providers}`).width <= width - padding * 4) {
    lines = [`${label} · ${providers}`, url]
  }
  let textWidth = Math.max(...lines.map((text) => context.measureText(text).width))
  fontSize *= Math.min(1, (width - padding * 4) / textWidth, (height - padding * 4) / (lines.length * 15))
  context.font = `500 ${fontSize}px system-ui, sans-serif`
  textWidth = Math.max(...lines.map((text) => context.measureText(text).width))
  const lineHeight = fontSize * 1.36
  const boxWidth = textWidth + padding * 2
  const boxHeight = lines.length * lineHeight + padding * 2
  const left = width - boxWidth - padding
  const top = height - boxHeight - padding
  context.fillStyle = '#ffffffed'
  context.fillRect(left, top, boxWidth, boxHeight)
  context.textBaseline = 'middle'
  context.fillStyle = '#182724'
  lines.forEach((line, index) => context.fillText(line, left + padding, top + padding + (index + 0.5) * lineHeight))
  context.restore()
}
