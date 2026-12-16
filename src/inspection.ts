import { MercatorCoordinate } from 'maplibre-gl'
import type { Point } from './geometry'
import type { Size } from './printFrame'
import type { Camera } from './project'

export interface Inspection {
  x: number
  y: number
  scale: number
}

export const fullView: Inspection = { x: 0, y: 0, scale: 1 }
export const maxInspectionZoom = 24

export function inspectionLimit(zoom: number) {
  return Math.min(25, 2 ** (maxInspectionZoom - zoom))
}

export function navigateInspection(view: Inspection, from: Point, to: Point, factor: number, limit: number): Inspection {
  // Ignore rounding differences between touch coordinates during a two-finger drag.
  const zoom = Math.abs(factor - 1) < 1e-6 ? view.scale : view.scale * factor
  const scale = Math.max(1, Math.min(limit, zoom))
  if (scale === view.scale && from.x === to.x && from.y === to.y) return view
  // Zooming back to 100% recenters the frame while still following the drag.
  const base = scale === 1 && view.scale > 1 ? fullView : view
  const ratio = scale / base.scale
  const x = to.x - (from.x - base.x) * ratio
  const y = to.y - (from.y - base.y) * ratio
  return scale === 1 && x === 0 && y === 0 ? fullView : { x, y, scale }
}

export function inspectionCamera(camera: Camera, size: Size, view: Inspection): Camera {
  if (view === fullView) return camera
  const center = MercatorCoordinate.fromLngLat(camera.center)
  const world = 512 * 2 ** camera.zoom
  const x = center.x + ((0.5 - view.x) / view.scale - 0.5) * size.width / world
  const y = center.y + ((0.5 - view.y) / view.scale - 0.5) * size.height / world
  const { lng, lat } = new MercatorCoordinate(x, Math.max(0, Math.min(1, y))).toLngLat()
  return { center: [lng, lat], zoom: Math.min(maxInspectionZoom, camera.zoom + Math.log2(view.scale)) }
}
