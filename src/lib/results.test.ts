import { describe, expect, it } from 'vitest'
import { getCourse } from '../data/courses.ts'
import { fetchResults, mergeResults, parseResults, photosFor, resultDrives, ResultsError } from './results.ts'
import { returnRoute } from './results-return.ts'
import { reviewHoles } from './review.ts'
import type { PositionPoint, Round } from '../types.ts'

const START = '2026-01-01T15:00:00Z'
const END = '2026-01-01T16:00:00Z'

function row(id: string, holes: unknown[], extra: object = {}) {
  return { id, course_id: 'tamanend', started_at: START, finished_at: END, data: { courseId: 'tamanend', holes }, photos: [], ...extra }
}

const drive = { lat: 1.001, lng: 2, accuracyM: 4, timestamp: 5, driveFt: 111, remainingFt: 9 }

describe('results feed', () => {
  it('keeps a round whose drive or score is missing', () => {
    const [round] = parseResults({ rounds: [row('a', [{ hole: 1, strokes: 3, drive: null }, { hole: 2, strokes: null, drive }])] }, 'tamanend')
    expect(round?.strokes).toEqual({ '1': 3 })
    expect(Object.keys(round?.drives ?? {})).toEqual(['2'])
    expect(round?.recordedFt).toEqual({ '2': 111 })
  })

  it('drops broken rounds, other courses and unsafe photo links', () => {
    const photos = [
      { hole: 1, index: 1, url: 'https://example.invalid/a.jpg?token=x' },
      { hole: 1, index: 2, url: 'javascript:alert(1)' },
    ]
    const rounds = parseResults(
      {
        rounds: [
          null,
          row('bad', 'no holes' as never),
          row('other', [], { course_id: 'brandywine', data: { courseId: 'brandywine', holes: [] } }),
          row('ok', [], { photos }),
        ],
      },
      'tamanend',
    )
    expect(rounds.map((item) => item.id)).toEqual(['ok'])
    expect(rounds[0]?.photos).toHaveLength(1)
    expect(() => parseResults({ error: 'x' }, 'tamanend')).toThrow()
  })

  it('reports the status when the feed refuses the token', async () => {
    const calls: [string, RequestInit | undefined][] = []
    const refuse = (async (url: string, init?: RequestInit) => {
      calls.push([url, init])
      return new Response('{}', { status: 403 })
    }) as typeof fetch
    await expect(fetchResults('tok', 'brandywine', refuse)).rejects.toMatchObject({ status: 403 } satisfies Partial<ResultsError>)
    expect(calls[0]?.[0]).toMatch(/results-feed\?course=brandywine$/)
    expect(new Headers(calls[0]?.[1]?.headers).get('authorization')).toBe('Bearer tok')
  })
})

describe('merged rounds', () => {
  const phone: Round = {
    id: 'phone',
    courseId: 'tamanend',
    startedAt: Date.parse(START),
    finishedAt: Date.parse(END),
    strokes: { '1': 4 },
  }

  it('counts one round once and keeps phone scores with uploaded photos', () => {
    const photos = [{ hole: 1, index: 1, url: 'https://example.invalid/hole-1-1.MOV?token=x' }]
    const remote = parseResults(
      {
        rounds: [
          row('later', [{ hole: 1, strokes: 2 }], { started_at: '2026-02-01T15:00:00Z', finished_at: '2026-02-01T16:00:00Z' }),
          row('imported', [{ hole: 1, strokes: 9 }], { photos }),
        ],
      },
      'tamanend',
    )
    const open: Round = { ...phone, id: 'open', finishedAt: undefined }
    const rounds = mergeResults('tamanend', [phone, open], remote)
    expect(rounds.map((item) => item.id)).toEqual(['phone', 'later'])
    expect(rounds[0]?.strokes).toEqual({ '1': 4 })
    expect(photosFor(rounds, 1)).toMatchObject([{ roundId: 'phone', video: true }])
    expect(photosFor(rounds, null)).toHaveLength(1)
    expect(photosFor(rounds, 2)).toEqual([])
  })
})

describe('result drives', () => {
  it('measures from the average of reasonable taps, not the single most accurate one', () => {
    const course = getCourse('tamanend')!
    // The stray tap claims the best accuracy. The old results page would have used it.
    const tees = [tap('a', 1, 5), tap('b', 1, 6), tap('c', 1.00001, 5), tap('d', 0.99999, 7), tap('stray', 1.002, 1)]
    const holes = reviewHoles(course, tees, () => 'main', () => 'A')
    const [round] = parseResults({ rounds: [row('a', [{ hole: 1, strokes: 3, drive }])] }, 'tamanend')
    expect(holes[0]?.tee?.lat).toBeCloseTo(1, 7)
    expect(resultDrives(course, round!, holes)[0]?.driveFt).toBe(365)
  })

  it('uses the recorded feet when the hole has several tees', () => {
    const course = getCourse('brandywine')!
    const data = { courseId: 'brandywine', holes: [{ hole: 2, strokes: 3, drive }, { hole: 12, strokes: 3, drive: { ...drive, driveFt: null } }] }
    const [round] = parseResults({ rounds: [row('a', [], { course_id: 'brandywine', data })] }, 'brandywine')
    const tee = { lat: 1, lng: 2 }
    const drives = resultDrives(course, round!, [
      { hole: 2, tee, basket: null },
      { hole: 12, tee, basket: null },
    ])
    expect(drives.map((item) => item.driveFt)).toEqual([111, null])
  })
})

describe('return from sign-in', () => {
  it('opens the rounds page only after a sign-in redirect', () => {
    expect(returnRoute('?code=abc', 'tamanend')).toBe('#/c/tamanend/results')
    expect(returnRoute('?error=access_denied', 'tamanend')).toBe('#/c/tamanend/results')
    expect(returnRoute('', 'tamanend')).toBeNull()
    expect(returnRoute('?code=abc', null)).toBeNull()
  })
})

function tap(id: string, lat: number, accuracyM: number): PositionPoint {
  return { id, courseId: 'tamanend', hole: 1, target: 'tee', variant: 'main', lat, lng: 2, accuracyM, source: 'gps', createdAt: 1 }
}
