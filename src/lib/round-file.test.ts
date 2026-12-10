import { describe, expect, it } from 'vitest'
import { getCourse } from '../data/courses.ts'
import { parseReadingsExport } from './readings.ts'
import { buildRoundFile } from './round-file.ts'
import type { Round } from '../types.ts'

describe('round file', () => {
  it('includes a readings export the merge script can read', async () => {
    const course = getCourse('tamanend')
    expect(course).toBeTruthy()
    if (!course) return
    const round: Round = {
      id: 'r',
      courseId: 'tamanend',
      startedAt: 1,
      finishedAt: Date.parse('2026-12-10T00:00:00.000Z'),
      strokes: { '1': 3 },
      pinReadings: [
        {
          id: 'tap-1',
          courseId: 'tamanend',
          hole: 6,
          target: 'basket',
          variant: 'A',
          lat: 40.1777,
          lng: -75.0333,
          accuracyM: 4,
          timestamp: 2,
        },
      ],
    }
    const { file } = await buildRoundFile(course, round, [], () => 'main', () => 'A')
    const bytes = new Uint8Array(await file.arrayBuffer())
    const readings = new TextDecoder().decode(readStored(bytes, 'readings.json'))
    const parsed = parseReadingsExport(readings)
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return
    expect(parsed.data.readings).toEqual([
      {
        id: 'tap-1',
        role: 'visit',
        courseId: 'tamanend',
        hole: 6,
        target: 'basket',
        variant: 'A',
        lat: 40.1777,
        lng: -75.0333,
        accuracyM: 4,
        timestamp: 2,
      },
    ])
    expect(new TextDecoder().decode(readStored(bytes, 'round.json'))).toContain('"strokes": 3')
  })
})

function readStored(zip: Uint8Array, name: string): Uint8Array {
  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength)
  const wanted = new TextEncoder().encode(name)
  let offset = 0
  while (offset + 30 <= zip.length && view.getUint32(offset, true) === 0x04034b50) {
    const size = view.getUint32(offset + 18, true)
    const nameLength = view.getUint16(offset + 26, true)
    const extra = view.getUint16(offset + 28, true)
    const fileName = zip.subarray(offset + 30, offset + 30 + nameLength)
    const start = offset + 30 + nameLength + extra
    if (fileName.length === wanted.length && fileName.every((byte, index) => byte === wanted[index])) {
      return zip.subarray(start, start + size)
    }
    offset = start + size
  }
  throw new Error(`missing ${name}`)
}
