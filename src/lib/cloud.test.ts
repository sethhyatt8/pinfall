import { describe, expect, it } from 'vitest'
import { cloudHeaders, mediaAccepted, pointFromCommunity, postJson, readingRow, restAccepted, roundsUrl } from './cloud.ts'

const DEVICE = '22222222-2222-4222-8222-222222222222'

describe('cloud upload', () => {
  it('sends the apikey header and never an Authorization header', async () => {
    const headers = cloudHeaders({
      'Content-Type': 'application/json',
      Prefer: 'resolution=ignore-duplicates',
      Authorization: 'Bearer secret',
    })
    expect(headers.apikey.length).toBeGreaterThan(10)
    expect(headers.Authorization).toBeUndefined()
    expect(Object.keys(headers).some((key) => key.toLowerCase() === 'authorization')).toBe(false)
    let seen: Record<string, string> | undefined
    const result = await postJson(roundsUrl(), { id: 'x' }, async (_url, init) => {
      seen = init?.headers as Record<string, string>
      return new Response('', { status: 201 })
    })
    expect(result).toEqual({ ok: true, status: 201, body: '' })
    expect(seen?.apikey).toBe(headers.apikey)
    expect(seen?.Prefer).toBe('resolution=ignore-duplicates')
    expect(seen?.Authorization).toBeUndefined()
  })

  it('treats a saved row, a duplicate, and an existing photo as success', () => {
    expect(restAccepted(201)).toBe(true)
    expect(restAccepted(409)).toBe(true)
    expect(restAccepted(400)).toBe(false)
    expect(restAccepted(0)).toBe(false)
    expect(mediaAccepted(200, '')).toBe(true)
    expect(mediaAccepted(400, '{"code":"KeyAlreadyExists"}')).toBe(true)
    expect(mediaAccepted(400, '{"code":"other"}')).toBe(false)
  })

  it('builds a reading row and keeps a fix wider than 15 m', () => {
    const row = readingRow(
      {
        id: '33333333-3333-4333-8333-333333333333',
        courseId: 'pinfall-test',
        hole: 1,
        target: 'tee',
        variant: 'main',
        lat: 40.1,
        lng: -75.1,
        accuracyM: 20,
        takenAt: Date.parse('2026-12-10T19:00:00.000Z'),
      },
      DEVICE,
      null,
    )
    expect(row).toEqual({
      id: '33333333-3333-4333-8333-333333333333',
      device_id: DEVICE,
      round_id: null,
      course_id: 'pinfall-test',
      hole: 1,
      target: 'tee',
      variant: 'main',
      lat: 40.1,
      lng: -75.1,
      accuracy_m: 20,
      taken_at: '2026-12-10T19:00:00.000Z',
    })
    const point = pointFromCommunity({
      id: row?.id,
      course_id: 'tamanend',
      hole: 1,
      target: 'basket',
      variant: 'A',
      lat: 40.2,
      lng: -75.2,
      accuracy_m: 4,
      taken_at: '2026-12-10T19:01:00.000Z',
    })
    expect(point?.source).toBe('gps')
    expect(point?.courseId).toBe('tamanend')
    expect(point?.createdAt).toBe(Date.parse('2026-12-10T19:01:00.000Z'))
  })
})
