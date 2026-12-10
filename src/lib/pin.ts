/** Readings wider than this are kept on the phone but left out of the pin. */
export const MAX_PIN_ACCURACY_M = 15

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

/**
 * Plain mean of the usable readings.
 * The shipped Tamanend visits claim about 1 m accuracy but sit 10–50 ft off.
 * Weighting by that accuracy would ignore a correcting tap. A reading worse
 * than 15 m is left out of the mean.
 */
export function plainPinAverage(samples: readonly PinSample[]): PinAverage | null {
  let used = 0
  let rejected = 0
  let lat = 0
  let lng = 0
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
    used += 1
    lat += sample.lat
    lng += sample.lng
  }
  if (used === 0) return null
  return { lat: lat / used, lng: lng / used, usedCount: used, rejectedCount: rejected }
}
