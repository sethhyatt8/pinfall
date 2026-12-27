import { SUPABASE_URL } from './cloud.ts'
import { drivesForRound, type ReviewDrive, type ReviewHole, type ReviewRound } from './review.ts'
import type { CourseSeed, DriveMark, Round } from '../types.ts'

/** Courses the deployed results-feed function answers for. */
const FEED_COURSES = new Set(['tamanend', 'brandywine'])

export interface ResultPhoto {
  hole: number
  index: number
  url: string
}

export interface ResultRound extends ReviewRound {
  photos: ResultPhoto[]
  /** Hole number string -> feet measured on the phone, from the tee that was played. */
  recordedFt: Record<string, number>
}

export class ResultsError extends Error {
  readonly status: number

  constructor(status: number) {
    super(status === 0 ? 'Could not reach your uploaded rounds.' : `Could not load your uploaded rounds (${status}).`)
    this.name = 'ResultsError'
    this.status = status
  }
}

export function feedHasCourse(courseId: string): boolean {
  return FEED_COURSES.has(courseId)
}

export async function fetchResults(token: string, courseId: string, fetchImpl: typeof fetch = fetch): Promise<ResultRound[]> {
  let response: Response
  try {
    response = await fetchImpl(`${SUPABASE_URL}/functions/v1/results-feed?course=${encodeURIComponent(courseId)}`, {
      headers: { Accept: 'application/json', Authorization: `Bearer ${token}` },
    })
  } catch {
    throw new ResultsError(0)
  }
  if (!response.ok) throw new ResultsError(response.status)
  return parseResults(await response.json(), courseId)
}

/** A bad round, drive or photo is dropped on its own, so one record cannot hide the rest. */
export function parseResults(payload: unknown, courseId: string): ResultRound[] {
  if (!isRecord(payload) || !Array.isArray(payload.rounds)) throw new Error('The results feed did not include rounds.')
  const rounds: ResultRound[] = []
  for (const row of payload.rounds) {
    const round = parseRound(row, courseId)
    if (round) rounds.push(round)
  }
  return rounds
}

/**
 * Finished rounds, oldest first, so "Round 1" stays Round 1. The phone's scores and
 * drives win. The uploaded copy adds the photos and the feet recorded that day.
 */
export function mergeResults(courseId: string, phone: readonly Round[], remote: readonly ResultRound[]): ResultRound[] {
  const merged: ResultRound[] = remote.map((round) => ({ ...round }))
  for (const round of phone) {
    if (round.courseId !== courseId || round.finishedAt == null) continue
    const index = merged.findIndex(
      (item) => item.id === round.id || (item.startedAt === round.startedAt && item.finishedAt === round.finishedAt),
    )
    const uploaded = merged[index]
    const local: ResultRound = {
      id: round.id,
      courseId,
      startedAt: round.startedAt,
      finishedAt: round.finishedAt,
      strokes: round.strokes,
      drives: round.drives,
      photos: uploaded?.photos ?? [],
      recordedFt: uploaded?.recordedFt ?? {},
    }
    if (uploaded) merged[index] = local
    else merged.push(local)
  }
  return merged.sort((a, b) => a.startedAt - b.startedAt)
}

/**
 * Drives measured from the averaged tee. A hole with several tees does not store which
 * one was played, so it uses the feet recorded that day, or none.
 */
export function resultDrives(course: CourseSeed, round: ResultRound, holes: readonly ReviewHole[]): ReviewDrive[] {
  return drivesForRound(round, holes).map((drive) =>
    hasTeeChoice(course, drive.hole) ? { ...drive, driveFt: round.recordedFt[String(drive.hole)] ?? null } : drive,
  )
}

export function hasTeeChoice(course: CourseSeed, hole: number): boolean {
  return (course.holes.find((item) => item.number === hole)?.tees.length ?? 0) > 1
}

export interface HolePhoto extends ResultPhoto {
  roundId: string
  startedAt: number
  video: boolean
}

/** Photos in playing order: by round, then hole. A null hole means every hole. */
export function photosFor(rounds: readonly ResultRound[], hole: number | null): HolePhoto[] {
  return rounds.flatMap((round) =>
    round.photos
      .filter((photo) => hole == null || photo.hole === hole)
      .sort((a, b) => a.hole - b.hole || a.index - b.index)
      .map((photo) => ({ ...photo, roundId: round.id, startedAt: round.startedAt, video: isVideo(photo.url) })),
  )
}

function isVideo(url: string): boolean {
  return /\.(mp4|mov|m4v|webm)$/i.test(url.split(/[?#]/)[0] ?? '')
}

function parseRound(row: unknown, courseId: string): ResultRound | null {
  if (!isRecord(row) || !isRecord(row.data) || !Array.isArray(row.data.holes)) return null
  if ((row.data.courseId ?? row.course_id ?? courseId) !== courseId) return null
  if (typeof row.id !== 'string' || row.id.length === 0) return null
  const startedAt = time(row.started_at)
  const finishedAt = time(row.finished_at)
  if (startedAt == null || finishedAt == null) return null
  const strokes: Record<string, number> = {}
  const drives: Record<string, DriveMark> = {}
  const recordedFt: Record<string, number> = {}
  for (const hole of row.data.holes) {
    if (!isRecord(hole) || typeof hole.hole !== 'number' || !Number.isInteger(hole.hole)) continue
    const key = String(hole.hole)
    if (isNumber(hole.strokes) && hole.strokes > 0) strokes[key] = hole.strokes
    if (!isRecord(hole.drive)) continue
    const { lat, lng, accuracyM, timestamp, driveFt } = hole.drive
    if (!isNumber(lat) || !isNumber(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) continue
    drives[key] = { lat, lng, accuracyM: isNumber(accuracyM) ? accuracyM : 0, timestamp: isNumber(timestamp) ? timestamp : 0 }
    if (isNumber(driveFt)) recordedFt[key] = driveFt
  }
  return { id: row.id, courseId, startedAt, finishedAt, strokes, drives, recordedFt, photos: parsePhotos(row.photos) }
}

function parsePhotos(raw: unknown): ResultPhoto[] {
  if (!Array.isArray(raw)) return []
  const photos: ResultPhoto[] = []
  for (const item of raw) {
    if (!isRecord(item) || typeof item.url !== 'string' || !item.url.startsWith('https://')) continue
    if (!isNumber(item.hole)) continue
    photos.push({ hole: item.hole, index: isNumber(item.index) ? item.index : 0, url: item.url })
  }
  return photos
}

function time(value: unknown): number | null {
  const parsed = typeof value === 'string' ? Date.parse(value) : value
  return isNumber(parsed) ? parsed : null
}

function isNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
