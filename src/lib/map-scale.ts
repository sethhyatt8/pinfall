/** Screen size of a map dot. Ground size grows as you zoom in, between these pixel limits. */
export const DOT_PX = { min: 3.5, max: 11 }

const METERS_PER_PIXEL_ZOOM_0 = 156543.03392

export function metersPerPixel(lat: number, zoom: number): number {
  const cos = Math.cos((lat * Math.PI) / 180)
  return (METERS_PER_PIXEL_ZOOM_0 * Math.max(0.01, cos)) / 2 ** zoom
}

/** Radius in meters for a circle that is `groundRadiusM` on the ground, clamped to a readable dot. */
export function radiusMeters(lat: number, zoom: number, groundRadiusM: number): number {
  const mpp = metersPerPixel(lat, zoom)
  if (!Number.isFinite(mpp) || mpp <= 0) return groundRadiusM
  const pixels = groundRadiusM / mpp
  const clamped = Math.min(DOT_PX.max, Math.max(DOT_PX.min, pixels))
  return clamped * mpp
}

export function labelFontPx(zoom: number): number {
  const span = Math.min(21, Math.max(16, zoom))
  return Math.round(10 + (span - 16) * 1.1)
}

/** Hole numbers stay off the widest view and come in small once the course fills the screen. */
export function showHoleLabel(zoom: number): boolean {
  return zoom >= 16
}

/** Drive distances sit on the landing once the hole fills the screen. */
export function showDriveFeet(zoom: number): boolean {
  return zoom >= 18
}
