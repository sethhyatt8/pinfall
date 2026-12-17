import { haversineMeters } from './geo.ts'

/** Readings wider than this are kept on the phone but left out of the pin. */
export const MAX_PIN_ACCURACY_M = 15

/** A tap farther than this from the other readings is left out of the pin. About 28 ft. */
const PIN_STRAY_M = 8.5

export interface PinSample {
  lat: number
  lng: number
  accuracyM: number
}

export interface PinAverage {
  lat: number
  lng: number
  usedCount: number
  rejectedCount: number
}

export function usablePinAccuracy(accuracyM: number): boolean {
  return Number.isFinite(accuracyM) && accuracyM > 0 && accuracyM <= MAX_PIN_ACCURACY_M
}

function plainMean(samples: readonly PinSample[]): { lat: number; lng: number } {
  let lat = 0
  let lng = 0
  for (const sample of samples) {
    lat += sample.lat
    lng += sample.lng
  }
  return { lat: lat / samples.length, lng: lng / samples.length }
}

/**
 * Plain mean of the usable readings.
 * The shipped Tamanend visits claim about 1 m accuracy but sit 10–50 ft off.
 * Weighting by that accuracy would ignore a correcting tap. A reading worse
 * than 15 m is left out of the mean. Once four usable taps remain, a tap more
 * than 8.5 m from the mean of the others is left out too. The stored points stay.
 */
export function plainPinAverage(samples: readonly PinSample[]): PinAverage | null {
  const remaining: PinSample[] = []
  let rejected = 0
  for (const sample of samples) {
    if (
      !Number.isFinite(sample.lat) ||
      !Number.isFinite(sample.lng) ||
      sample.lat < -90 ||
      sample.lat > 90 ||
      sample.lng < -180 ||
      sample.lng > 180 ||
      !usablePinAccuracy(sample.accuracyM)
    ) {
      rejected += 1
      continue
    }
    remaining.push(sample)
  }
  if (remaining.length === 0) return null

  while (remaining.length >= 4) {
    let worst = 0
    let worstDistance = 0
    for (let index = 0; index < remaining.length; index += 1) {
      const others: PinSample[] = []
      for (let other = 0; other < remaining.length; other += 1) {
        if (other !== index) others.push(remaining[other])
      }
      const distance = haversineMeters(remaining[index], plainMean(others))
      if (distance > worstDistance) {
        worst = index
        worstDistance = distance
      }
    }
    if (worstDistance <= PIN_STRAY_M) break
    remaining.splice(worst, 1)
    rejected += 1
  }

  const mean = plainMean(remaining)
  return { lat: mean.lat, lng: mean.lng, usedCount: remaining.length, rejectedCount: rejected }
}
