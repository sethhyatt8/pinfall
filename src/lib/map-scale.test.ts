import { describe, expect, it } from 'vitest'
import { DOT_PX, labelFontPx, metersPerPixel, radiusMeters, showDriveFeet, showHoleLabel } from './map-scale.ts'

describe('map marker scale', () => {
  it('keeps a dot between a small and a large screen size as zoom changes', () => {
    const lat = 40.18
    const wide = radiusMeters(lat, 16, 2.4) / metersPerPixel(lat, 16)
    const mid = radiusMeters(lat, 18, 2.4) / metersPerPixel(lat, 18)
    const close = radiusMeters(lat, 21, 2.4) / metersPerPixel(lat, 21)
    expect(wide).toBeCloseTo(DOT_PX.min, 5)
    expect(mid).toBeGreaterThan(wide)
    expect(mid).toBeLessThan(DOT_PX.max)
    expect(close).toBeCloseTo(DOT_PX.max, 5)
    expect(radiusMeters(lat, 19, 2.4)).toBeCloseTo(2.4, 1)
  })

  it('grows hole numbers with zoom and holds distance labels until the hole is close', () => {
    expect(showHoleLabel(15.75)).toBe(false)
    expect(showHoleLabel(16)).toBe(true)
    expect(labelFontPx(17)).toBeLessThan(labelFontPx(20))
    expect(labelFontPx(16)).toBeGreaterThanOrEqual(10)
    expect(labelFontPx(21)).toBeLessThanOrEqual(16)
    expect(showDriveFeet(17.5)).toBe(false)
    expect(showDriveFeet(18)).toBe(true)
  })
})