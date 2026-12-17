import { describe, expect, it } from 'vitest'
import { EARTH_RADIUS_M, haversineMeters } from './geo.ts'
import { plainPinAverage, usablePinAccuracy, type PinSample } from './pin.ts'

const tee = { lat: 40.1795, lng: -75.0355 }

function moved(northM: number, eastM = 0, accuracyM = 4): PinSample {
  const lat = tee.lat + (northM / EARTH_RADIUS_M) * (180 / Math.PI)
  const lng = tee.lng + (eastM / (EARTH_RADIUS_M * Math.cos((tee.lat * Math.PI) / 180))) * (180 / Math.PI)
  return { lat, lng, accuracyM }
}

describe('round pin average', () => {
  it('uses a plain mean and drops anything worse than 15 m', () => {
    expect(usablePinAccuracy(15)).toBe(true)
    expect(usablePinAccuracy(15.01)).toBe(false)
    expect(usablePinAccuracy(0)).toBe(false)
    const average = plainPinAverage([
      { lat: 40, lng: -75, accuracyM: 1.3 },
      { lat: 40.0002, lng: -75, accuracyM: 5 },
      { lat: 41, lng: -75, accuracyM: 20 },
    ])
    expect(average?.usedCount).toBe(2)
    expect(average?.rejectedCount).toBe(1)
    expect(average?.lat).toBeCloseTo(40.0001, 8)
    expect(average?.lng).toBe(-75)
  })

  it('keeps two or three usable taps even when they are spread out', () => {
    const pair = plainPinAverage([moved(0), moved(60.96)])
    expect(pair?.usedCount).toBe(2)
    expect(pair?.rejectedCount).toBe(0)
    expect(pair?.lat).toBeCloseTo((moved(0).lat + moved(60.96).lat) / 2, 8)

    const three = plainPinAverage([moved(0), moved(30), moved(0, 30), { lat: Number.NaN, lng: -75, accuracyM: 4 }])
    expect(three?.usedCount).toBe(3)
    expect(three?.rejectedCount).toBe(1)
  })

  it('drops one stray tap 30 to 45 ft from a group of four', () => {
    const stray = moved(38 * 0.3048)
    const samples = [moved(0), moved(0), moved(0), moved(0), stray]
    const average = plainPinAverage(samples)
    expect(average?.usedCount).toBe(4)
    expect(average?.rejectedCount).toBe(1)
    expect(average?.lat).toBeCloseTo(tee.lat, 8)
    expect(average?.lng).toBeCloseTo(tee.lng, 8)
    expect(haversineMeters(tee, stray)).toBeGreaterThan(30 * 0.3048)
    expect(haversineMeters(tee, stray)).toBeLessThan(45 * 0.3048)
    expect(samples).toHaveLength(5)
  })

  it('drops an accidental tap 150 ft or more away', () => {
    const stray = moved(160 * 0.3048)
    const average = plainPinAverage([moved(0), moved(0), moved(0), moved(0), stray])
    expect(haversineMeters(tee, stray)).toBeGreaterThan(150 * 0.3048)
    expect(average?.usedCount).toBe(4)
    expect(average?.rejectedCount).toBe(1)
    expect(average?.lat).toBeCloseTo(tee.lat, 8)
    expect(average?.lng).toBeCloseTo(tee.lng, 8)
  })

  it('keeps a tight cluster and a tap sitting exactly 8.5 m out', () => {
    const cluster = [moved(0), moved(4), moved(0, 4), moved(3, 3), moved(2, 1)]
    const kept = plainPinAverage(cluster)
    expect(kept?.usedCount).toBe(5)
    expect(kept?.rejectedCount).toBe(0)
    for (const sample of cluster) expect(haversineMeters(cluster[0], sample)).toBeLessThan(25 * 0.3048)

    const edge = plainPinAverage([moved(0), moved(0), moved(0), moved(8.5)])
    expect(edge?.usedCount).toBe(4)
    expect(edge?.rejectedCount).toBe(0)
  })

  it('drops two stray taps and keeps the tight four', () => {
    const cluster = [moved(0), moved(1), moved(0, 1), moved(1, 1)]
    const average = plainPinAverage([...cluster, moved(40 * 0.3048), moved(0, 40 * 0.3048)])
    expect(average?.usedCount).toBe(4)
    expect(average?.rejectedCount).toBe(2)
    const expected = plainPinAverage(cluster)
    expect(average?.lat).toBeCloseTo(expected?.lat ?? 0, 8)
    expect(average?.lng).toBeCloseTo(expected?.lng ?? 0, 8)
  })
})