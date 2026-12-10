import { describe, expect, it } from 'vitest'
import brandywineRaw from '../../public/data/brandywine-pins.json?raw'
import tamanendRaw from '../../public/data/tamanend-pins.json?raw'
import tylerRaw from '../../public/data/tyler-pins.json?raw'
import { mergePinPoints, mergeReadings, pointsFromBundle } from './bundle.ts'
import { haversineMeters } from './geo.ts'
import { playPin, wholeFeet } from './play.ts'
import type { PositionPoint } from '../types.ts'

describe('published pins', () => {
  it('ships every Tamanend tee and basket and no other course', () => {
    const tamanend = pointsFromBundle(JSON.parse(tamanendRaw))
    expect(tamanend).toHaveLength(20)
    expect(tamanend.every((point) => point.courseId === 'tamanend' && point.source === 'gps')).toBe(true)
    for (let hole = 1; hole <= 9; hole += 1) {
      expect(tamanend.some((point) => point.hole === hole && point.target === 'tee' && point.variant === 'main')).toBe(true)
      expect(tamanend.some((point) => point.hole === hole && point.target === 'basket' && point.variant === 'A')).toBe(true)
    }
    const hole5 = tamanend.find((point) => point.hole === 5 && point.target === 'tee')
    expect(hole5?.lat).toBeCloseTo(40.178546746708996, 6)
    expect(tamanend.some((point) => point.id === '75c46a97-e34d-457f-95ab-d01a0e6c4151')).toBe(false)
    expect(pointsFromBundle(JSON.parse(brandywineRaw))).toEqual([])
    expect(pointsFromBundle(JSON.parse(tylerRaw))).toEqual([])
  })

  it('keeps one copy when the phone already has that reading id', () => {
    const published: PositionPoint = {
      id: 'same',
      courseId: 'tamanend',
      hole: 1,
      target: 'tee',
      variant: 'main',
      lat: 1,
      lng: 2,
      accuracyM: 5,
      source: 'gps',
      createdAt: 1,
    }
    const local: PositionPoint = { ...published, lat: 9 }
    const extra: PositionPoint = { ...published, id: 'new', lat: 3 }
    const merged = mergePinPoints([published], [local, extra])
    expect(merged.map((point) => point.id)).toEqual(['same', 'new'])
    expect(merged[0]?.lat).toBe(9)
  })

  it('counts the shipped hole 1 taps once when the phone already saved those ids', () => {
    const published = pointsFromBundle(JSON.parse(tamanendRaw))
    const teeId = 'aa930f96-f4cc-40c7-920a-a7372ac9ee50'
    const basketId = 'c275442e-fc26-4315-a8dd-58d11eab350b'
    const local = published.filter((point) => point.id === teeId || point.id === basketId)
    expect(local).toHaveLength(2)
    const merged = mergePinPoints(published, local)
    expect(merged.filter((point) => point.id === teeId || point.id === basketId)).toHaveLength(2)
    const tee = playPin(merged, 'tamanend', 1, 'tee', 'main')
    const basket = playPin(merged, 'tamanend', 1, 'basket', 'A')
    expect(tee?.count).toBe(2)
    expect(basket?.count).toBe(2)
    expect(tee && basket ? wholeFeet(haversineMeters(tee, basket)) : 0).toBe(314)
    expect(playPin([...published, ...local], 'tamanend', 1, 'tee', 'main')?.count).toBe(3)
  })

  it('counts a community copy of the shipped readings once and ignores a wide fix', () => {
    const published = pointsFromBundle(JSON.parse(tamanendRaw))
    const community = published.map((point) => ({ ...point }))
    const wide: PositionPoint = {
      ...published[0],
      id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
      accuracyM: 15.01,
      lat: published[0].lat + 0.01,
    }
    const once = mergeReadings(published, community, [])
    expect(once).toHaveLength(published.length)
    const tee = playPin(once, 'tamanend', 1, 'tee', 'main')
    const basket = playPin(once, 'tamanend', 1, 'basket', 'A')
    expect(tee?.count).toBe(2)
    expect(basket?.count).toBe(2)
    expect(tee && basket ? wholeFeet(haversineMeters(tee, basket)) : 0).toBe(314)
    const withWide = mergeReadings(published, [...community, wide], [])
    expect(playPin(withWide, 'tamanend', 1, 'tee', 'main')?.count).toBe(2)
    const fresh: PositionPoint = { ...wide, id: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee', accuracyM: 4 }
    expect(playPin(mergeReadings(published, [fresh], []), 'tamanend', 1, 'tee', 'main')?.count).toBe(3)
    const local = published.filter((point) => point.id === 'aa930f96-f4cc-40c7-920a-a7372ac9ee50')
    const merged = mergeReadings(published, community, local)
    expect(merged.filter((point) => point.id === local[0]?.id)).toHaveLength(1)
    expect(merged.find((point) => point.id === local[0]?.id)).toBe(local[0])
  })
})
