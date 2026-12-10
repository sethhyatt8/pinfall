import { haversineMeters } from './geo.ts'
import { plainPinAverage } from './pin.ts'
import type { DriveMark, PositionPoint, TargetKind } from '../types.ts'

export function wholeFeet(meters: number): number {
  return Math.round(meters / 0.3048)
}

export function liveFeet(
  here: { lat: number; lng: number } | null,
  basket: { lat: number; lng: number } | null,
): number | null {
  if (!here || !basket) return null
  const meters = haversineMeters(here, basket)
  if (!Number.isFinite(meters)) return null
  return wholeFeet(meters)
}

const FOOT_M = 0.3048
/** Walk-to-tee snaps inside this, or inside the GPS accuracy when that is wider. */
export const TEE_SNAP_MIN_FT = 20
export const TEE_SNAP_MAX_FT = 35

export function teeSnapRadiusM(accuracyM: number | null | undefined): number {
  const accuracy = typeof accuracyM === 'number' && Number.isFinite(accuracyM) && accuracyM > 0 ? accuracyM : 0
  return Math.min(TEE_SNAP_MAX_FT * FOOT_M, Math.max(TEE_SNAP_MIN_FT * FOOT_M, accuracy))
}

/** True when the phone is close enough to treat the player as standing on the tee. */
export function arrivedAtTee(
  here: { lat: number; lng: number } | null,
  tee: { lat: number; lng: number } | null,
  accuracyM: number | null | undefined,
): boolean {
  if (!here || !tee) return false
  const meters = haversineMeters(here, tee)
  return Number.isFinite(meters) && meters <= teeSnapRadiusM(accuracyM)
}

export function playPin(
  points: readonly PositionPoint[],
  courseId: string,
  hole: number,
  target: TargetKind,
  variant: string,
): { lat: number; lng: number; count: number } | null {
  const samples = points.filter(
    (point) =>
      point.courseId === courseId &&
      point.hole === hole &&
      point.target === target &&
      point.variant === variant &&
      point.source === 'gps',
  )
  const average = plainPinAverage(samples)
  if (!average) return null
  return { lat: average.lat, lng: average.lng, count: average.usedCount }
}

export function driveFeet(
  points: readonly PositionPoint[],
  courseId: string,
  hole: number,
  teeVariant: string,
  basketVariant: string,
  drive: DriveMark | undefined,
): { driveFt: number | null; remainingFt: number | null } {
  if (!drive) return { driveFt: null, remainingFt: null }
  const tee = playPin(points, courseId, hole, 'tee', teeVariant)
  const basket = playPin(points, courseId, hole, 'basket', basketVariant)
  return {
    driveFt: tee ? liveFeet(drive, tee) : null,
    remainingFt: basket ? liveFeet(drive, basket) : null,
  }
}

export function ageLabel(timestamp: number, now: number): string {
  const seconds = Math.max(0, Math.round((now - timestamp) / 1000))
  if (seconds < 60) return `${seconds}s ago`
  const minutes = Math.round(seconds / 60)
  if (minutes < 60) return `${minutes}m ago`
  return `${Math.round(minutes / 60)}h ago`
}
