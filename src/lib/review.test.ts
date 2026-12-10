import { describe, expect, it } from 'vitest'
import { getCourse } from '../data/courses.ts'
import { haversineMeters } from './geo.ts'
import { wholeFeet } from './play.ts'
import { driveDetail, drivesForHole, drivesForRound, loadRemoteRounds, reviewHoles, roundsForReview, type ReviewRound } from './review.ts'
import type { PositionPoint, Round } from '../types.ts'

function round(partial: Partial<Round> & Pick<Round, 'id'>): Round {
  return {
    courseId: 'tamanend',
    startedAt: (partial.finishedAt ?? 1) - 1000,
    strokes: { '1': 3 },
    ...partial,
  }
}

describe('review rounds', () => {
  it('lists finished rounds newest first and keeps the phone copy of an id', async () => {
    const phone = round({
      id: 'late',
      finishedAt: 300,
      strokes: { '1': 3, '2': 4 },
      drives: { '1': { lat: 40.1, lng: -75.1, accuracyM: 5, timestamp: 1 } },
    })
    const older = round({ id: 'early', finishedAt: 100, strokes: { '1': 2 } })
    const open = round({ id: 'open', finishedAt: undefined, strokes: { '1': 5 } })
    const remote: ReviewRound = {
      id: 'late',
      courseId: 'tamanend',
      startedAt: 1,
      finishedAt: 300,
      strokes: { '1': 9 },
    }
    const downloaded: ReviewRound = {
      id: 'cloud',
      courseId: 'tamanend',
      startedAt: 1,
      finishedAt: 200,
      strokes: { '1': 3 },
    }
    const rounds = roundsForReview('tamanend', [phone, older, open], [remote, downloaded])
    expect(rounds.map((item) => item.id)).toEqual(['late', 'cloud', 'early'])
    expect(rounds[0]?.strokes['1']).toBe(3)
    expect(await loadRemoteRounds('tamanend')).toEqual([])
  })

  it('uses the averaged tee and the feet from that tee to the drive', () => {
    const course = getCourse('tamanend')
    expect(course).toBeTruthy()
    if (!course) return
    const points: PositionPoint[] = [
      point('a', 40, -75),
      point('b', 40.0002, -75),
    ]
    const holes = reviewHoles(course, points, () => 'main', () => 'A')
    expect(holes[0]?.tee?.lat).toBeCloseTo(40.0001, 8)
    expect(holes[0]?.basket).toBeNull()
    expect(holes[1]?.tee).toBeNull()
    const tee = { lat: 40, lng: -75 }
    const landing = { lat: 40.001, lng: -75 }
    const played: ReviewRound = {
      id: 'r',
      courseId: 'tamanend',
      startedAt: 1,
      finishedAt: Date.parse('2026-12-10T21:15:00Z'),
      strokes: { '1': 3 },
      drives: { '1': { ...landing, accuracyM: 4, timestamp: 2 } },
    }
    const drives = drivesForRound(played, [{ hole: 1, tee, basket: null }])
    expect(drives).toHaveLength(1)
    expect(drives[0]?.driveFt).toBe(wholeFeet(haversineMeters(tee, landing)))
    expect(drives[0]?.driveFt).toBeGreaterThan(300)
    const fromHole = drivesForHole([played], 1, null)
    expect(fromHole[0]?.driveFt).toBeNull()
    expect(driveDetail(drives[0]!)).toContain('3 strokes')
    expect(driveDetail(drives[0]!)).toContain(`${drives[0]?.driveFt} ft`)
  })
})

function point(id: string, lat: number, lng: number): PositionPoint {
  return {
    id,
    courseId: 'tamanend',
    hole: 1,
    target: 'tee',
    variant: 'main',
    lat,
    lng,
    accuracyM: 4,
    source: 'gps',
    createdAt: 1,
  }
}
