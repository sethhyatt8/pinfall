import { describe, expect, it } from 'vitest'
import { emptyPersisted } from './persist.ts'
import { MAX_UPLOAD_BYTES } from './round-file.ts'
import { enqueue, flushJobs, memoryOutbox, queueLocal, type OutboxJob } from './outbox.ts'
import type { Persisted, Round } from '../types.ts'

const DEVICE = '22222222-2222-4222-8222-222222222222'
const ROUND = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
const READING = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'
const MAP = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd'

function phone(): Persisted {
  const data = emptyPersisted()
  const round: Round = {
    id: ROUND,
    courseId: 'tamanend',
    startedAt: Date.parse('2026-12-10T18:00:00.000Z'),
    finishedAt: Date.parse('2026-12-10T19:00:00.000Z'),
    strokes: { '1': 3 },
    pinReadings: [
      {
        id: READING,
        courseId: 'tamanend',
        hole: 1,
        target: 'tee',
        variant: 'main',
        lat: 40.18,
        lng: -75.03,
        accuracyM: 4,
        timestamp: Date.parse('2026-12-10T18:10:00.000Z'),
      },
    ],
    attachments: [
      { id: 'photo-1', hole: 1, name: 'image.jpg', mime: 'image/jpeg', size: 12, createdAt: 1 },
      { id: 'note-1', hole: 1, name: 'notes.txt', mime: 'text/plain', size: 4, createdAt: 1 },
      { id: 'huge-1', hole: 1, name: 'big.mp4', mime: 'video/mp4', size: MAX_UPLOAD_BYTES + 1, createdAt: 1 },
    ],
  }
  data.rounds = [round, { ...round, id: 'open-round', finishedAt: undefined, pinReadings: [], attachments: [] }]
  data.points = [
    {
      id: READING,
      courseId: 'tamanend',
      hole: 1,
      target: 'tee',
      variant: 'main',
      lat: 40.18,
      lng: -75.03,
      accuracyM: 4,
      source: 'gps',
      createdAt: Date.parse('2026-12-10T18:10:00.000Z'),
    },
    {
      id: MAP,
      courseId: 'tamanend',
      hole: 2,
      target: 'basket',
      variant: 'A',
      lat: 40.17,
      lng: -75.04,
      accuracyM: 6,
      source: 'gps',
      createdAt: Date.parse('2026-12-10T18:20:00.000Z'),
    },
    {
      id: 'drag-1',
      courseId: 'tamanend',
      hole: 2,
      target: 'basket',
      variant: 'A',
      lat: 1,
      lng: 2,
      accuracyM: 50,
      source: 'drag',
      createdAt: 1,
    },
  ]
  return data
}

function jsonResponse(status: number, body = ''): Response {
  return new Response(body, { status })
}

describe('upload outbox', () => {
  it('queues finished rounds, tee taps, and mapping visits once', async () => {
    const db = memoryOutbox()
    await queueLocal(db, DEVICE, phone())
    const jobs = await db.list()
    const readings = jobs.filter((job) => job.kind === 'reading')
    expect(readings.map((job) => (job.kind === 'reading' ? job.row.id : ''))).toEqual([READING, MAP])
    const tap = readings.find((job) => job.kind === 'reading' && job.row.id === READING)
    const mapped = readings.find((job) => job.kind === 'reading' && job.row.id === MAP)
    expect(tap && tap.kind === 'reading' ? tap.row.round_id : '').toBe(ROUND)
    expect(mapped && mapped.kind === 'reading' ? mapped.row.round_id : 'x').toBeNull()
    expect(jobs.some((job) => job.id === 'round:open-round')).toBe(false)
    expect(jobs.some((job) => job.kind === 'reading' && job.row.id === 'drag-1')).toBe(false)
    const round = jobs.find((job) => job.id === `round:${ROUND}`)
    expect(round?.kind).toBe('round')
    if (round?.kind === 'round') {
      expect(round.row.course_id).toBe('tamanend')
      expect(round.row.started_at).toBe('2026-12-10T18:00:00.000Z')
      expect(round.row.finished_at).toBe('2026-12-10T19:00:00.000Z')
      const data = round.row.data as { kind: string; attachments: { file: string }[] }
      expect(data.kind).toBe('round')
      expect(data.attachments.map((item) => item.file)).toEqual(['files/hole-1-1.jpg'])
    }
    expect(jobs.some((job) => job.id === `media:${ROUND}:hole-1-1.jpg`)).toBe(true)
    expect(jobs.some((job) => job.kind === 'media' && job.mediaId === 'note-1')).toBe(false)
    expect(jobs.some((job) => job.kind === 'media' && job.mediaId === 'huge-1')).toBe(false)

    const calls: { url: string; body: string }[] = []
    const fetchImpl: typeof fetch = async (url, init) => {
      calls.push({ url: String(url), body: String(init?.body ?? '') })
      return jsonResponse(201)
    }
    const result = await flushJobs(db, fetchImpl, async () => new Blob([Uint8Array.from([1, 2, 3])], { type: 'image/jpeg' }))
    expect(result.uploadedRoundIds).toEqual([ROUND])
    expect(await db.list()).toEqual([])
    expect(calls.some((call) => call.url.includes('/pinfall_rounds'))).toBe(true)
    expect(calls.some((call) => call.url.includes('hole-1-1.jpg'))).toBe(true)
    const readingCall = calls.find((call) => call.url.includes('/pinfall_readings'))
    expect(readingCall?.body).toContain(READING)
    expect(readingCall?.body).toContain(MAP)

    await queueLocal(db, DEVICE, phone())
    expect(await db.list()).toEqual([])
  })

  it('keeps a job when the upload fails and accepts a duplicate photo', async () => {
    const db = memoryOutbox()
    const row = {
      id: READING,
      device_id: DEVICE,
      round_id: null,
      course_id: 'pinfall-test',
      hole: 1,
      target: 'tee' as const,
      variant: 'main',
      lat: 1,
      lng: 2,
      accuracy_m: 99,
      taken_at: '2026-12-10T19:00:00.000Z',
    }
    await enqueue(db, { id: `reading:${READING}`, kind: 'reading', row })
    await enqueue(db, {
      id: `round:${ROUND}`,
      kind: 'round',
      row: {
        id: ROUND,
        device_id: DEVICE,
        course_id: 'pinfall-test',
        started_at: '2026-12-10T19:00:00.000Z',
        finished_at: '2026-12-10T19:10:00.000Z',
        data: { kind: 'round' },
      },
    })
    await enqueue(db, {
      id: `media:${ROUND}:hole-1-1.jpg`,
      kind: 'media',
      roundId: ROUND,
      fileName: 'hole-1-1.jpg',
      mediaId: 'photo-1',
      mime: 'image/jpeg',
    })
    const failed = await flushJobs(db, async () => {
      throw new Error('offline')
    })
    expect(failed.uploadedRoundIds).toEqual([])
    expect((await db.list()).map((job) => job.kind).sort()).toEqual(['media', 'reading', 'round'])

    let mediaCalls = 0
    await flushJobs(
      db,
      async (url) => {
        const target = String(url)
        if (target.includes('/storage/')) {
          mediaCalls += 1
          return jsonResponse(400, '{"statusCode":"409","code":"KeyAlreadyExists"}')
        }
        if (target.includes('/pinfall_rounds')) return jsonResponse(409)
        return jsonResponse(500)
      },
      async () => new Blob([Uint8Array.from([1])]),
    )
    const left = await db.list()
    expect(left.map((job) => job.kind)).toEqual(['reading'])
    expect(await db.isDone(`round:${ROUND}`)).toBe(true)
    expect(await db.isDone(`media:${ROUND}:hole-1-1.jpg`)).toBe(true)
    expect(mediaCalls).toBe(1)

    await flushJobs(db, async () => jsonResponse(201), async () => null)
    expect(await db.list()).toEqual([])
    const missing: OutboxJob = {
      id: `media:${ROUND}:hole-1-2.jpg`,
      kind: 'media',
      roundId: ROUND,
      fileName: 'hole-1-2.jpg',
      mediaId: 'gone',
      mime: 'image/jpeg',
    }
    await enqueue(db, missing)
    let fetches = 0
    await flushJobs(
      db,
      async () => {
        fetches += 1
        return jsonResponse(201)
      },
      async () => null,
    )
    expect(fetches).toBe(0)
    expect((await db.list()).map((job) => job.id)).toEqual([missing.id])
  })
})
