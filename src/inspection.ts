import { MercatorCoordinate } from 'maplibre-gl'
import type { Point } from './geometry'
import type { Size } from './printFrame'
import { wrapLongitude, type Camera } from './project'

export interface Inspection {
  x: number
  y: number
  scale: number
}

export const fullView: Inspection = { x: 0, y: 0, scale: 1 }
export const maxInspectionZoom = 24

export function inspectionLimit(zoom: number) {
  return Math.min(8, 2 ** (maxInspectionZoom - zoom))
}

export function zoomInspection(view: Inspection, anchor: Point, factor: number, limit: number): Inspection {
  const scale = Math.max(1, Math.min(limit, view.scale * factor))
  if (scale === view.scale) return view
  if (scale === 1) return fullView
  const ratio = scale / view.scale
  return {
    x: Math.max(1 - scale, Math.min(0, anchor.x - (anchor.x - view.x) * ratio)),
    y: Math.max(1 - scale, Math.min(0, anchor.y - (anchor.y - view.y) * ratio)),
    scale,
  }
}

export function inspectionCamera(camera: Camera, size: Size, view: Inspection): Camera {
  if (view.scale === 1) return camera
  const center = MercatorCoordinate.fromLngLat(camera.center)
  const world = 512 * 2 ** camera.zoom
  const x = center.x + ((0.5 - view.x) / view.scale - 0.5) * size.width / world
  const y = center.y + ((0.5 - view.y) / view.scale - 0.5) * size.height / world
  const { lng, lat } = new MercatorCoordinate(x, Math.max(0, Math.min(1, y))).toLngLat()
  return { center: [wrapLongitude(lng), lat], zoom: Math.min(maxInspectionZoom, camera.zoom + Math.log2(view.scale)) }
}
