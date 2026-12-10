import { liveFeet, playPin } from './play.ts'
import type { CourseSeed, DriveMark, PositionPoint, Round } from '../types.ts'

/** A finished round the map can draw. Remote rows from Supabase use this same shape. */
export interface ReviewRound {
  id: string
  courseId: string
  startedAt: number
  finishedAt?: number
  strokes: Record<string, number>
  drives?: Record<string, DriveMark>
}

export interface ReviewHole {
  hole: number
  tee: { lat: number; lng: number } | null
  basket: { lat: number; lng: number } | null
}

export interface ReviewDrive {
  roundId: string
  hole: number
  lat: number
  lng: number
  driveFt: number | null
  strokes: number | null
  at: number
}

export const REVIEW_COLORS = ['#d6f25c', '#79d4ff', '#ff6b3d', '#5dffa8', '#d7b4ff', '#ffd166', '#ff8ad4', '#9be7ff'] as const

export function reviewColor(index: number): string {
  return REVIEW_COLORS[index % REVIEW_COLORS.length] ?? REVIEW_COLORS[0]
}

/**
 * Finished rounds for one course, newest first.
 * `remote` is where rounds downloaded from Supabase will be passed later.
 * The same id is kept once, and the copy on the phone wins.
 */
export function roundsForReview(courseId: string, phone: readonly Round[], remote: readonly ReviewRound[] = []): ReviewRound[] {
  const byId = new Map<string, ReviewRound>()
  for (const round of remote) {
    if (round.courseId !== courseId || round.finishedAt == null) continue
    byId.set(round.id, round)
  }
  for (const round of phone) {
    if (round.courseId !== courseId || round.finishedAt == null) continue
    byId.set(round.id, {
      id: round.id,
      courseId: round.courseId,
      startedAt: round.startedAt,
      finishedAt: round.finishedAt,
      strokes: round.strokes,
      drives: round.drives,
    })
  }
  return [...byId.values()].sort((a, b) => (b.finishedAt ?? b.startedAt) - (a.finishedAt ?? a.startedAt))
}

/** Placeholder until rounds can be downloaded from Supabase. */
export function loadRemoteRounds(_courseId: string): Promise<ReviewRound[]> {
  return Promise.resolve([])
}

export function roundStrokes(round: ReviewRound): number {
  return Object.values(round.strokes).reduce((sum, value) => sum + value, 0)
}

export function reviewWhen(timestamp: number): string {
  const when = new Date(timestamp)
  const date = when.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
  const time = when.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
  return `${date} · ${time}`
}

export function reviewHoles(
  course: CourseSeed,
  points: readonly PositionPoint[],
  teeVariant: (hole: number) => string,
  basketVariant: (hole: number) => string,
): ReviewHole[] {
  return course.holes.map((hole) => ({
    hole: hole.number,
    tee: playPin(points, course.id, hole.number, 'tee', teeVariant(hole.number)),
    basket: playPin(points, course.id, hole.number, 'basket', basketVariant(hole.number)),
  }))
}

export function drivesForRound(round: ReviewRound, holes: readonly ReviewHole[]): ReviewDrive[] {
  const teeByHole = new Map(holes.map((hole) => [hole.hole, hole.tee]))
  const drives: ReviewDrive[] = []
  for (const [hole, drive] of Object.entries(round.drives ?? {})) {
    const holeNumber = Number(hole)
    if (!Number.isInteger(holeNumber)) continue
    drives.push(drivePoint(round, holeNumber, drive, teeByHole.get(holeNumber) ?? null))
  }
  drives.sort((a, b) => a.hole - b.hole)
  return drives
}

export function drivesForHole(rounds: readonly ReviewRound[], hole: number, tee: { lat: number; lng: number } | null): ReviewDrive[] {
  const drives: ReviewDrive[] = []
  for (const round of rounds) {
    const drive = round.drives?.[String(hole)]
    if (!drive) continue
    drives.push(drivePoint(round, hole, drive, tee))
  }
  return drives
}

export function driveDetail(drive: ReviewDrive): string {
  const parts = [reviewWhen(drive.at)]
  if (drive.driveFt != null) parts.push(`${drive.driveFt} ft`)
  if (drive.strokes != null) parts.push(drive.strokes === 1 ? '1 stroke' : `${drive.strokes} strokes`)
  return parts.join(' · ')
}

function drivePoint(round: ReviewRound, hole: number, drive: DriveMark, tee: { lat: number; lng: number } | null): ReviewDrive {
  return {
    roundId: round.id,
    hole,
    lat: drive.lat,
    lng: drive.lng,
    driveFt: tee ? liveFeet(drive, tee) : null,
    strokes: round.strokes[String(hole)] ?? null,
    at: round.finishedAt ?? round.startedAt,
  }
}
