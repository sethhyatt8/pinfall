import { describe, expect, it } from 'vitest'
import { plainPinAverage, usablePinAccuracy } from './pin.ts'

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
})