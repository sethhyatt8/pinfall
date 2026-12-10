import { describe, expect, it, vi } from 'vitest'
import { getCourse } from '../data/courses.ts'
import { parseReadingsExport } from './readings.ts'
import { buildRoundFile } from './round-file.ts'
import type { AttachmentMeta, Round } from '../types.ts'

const media = vi.hoisted(() => new Map<string, Uint8Array>())

vi.mock('./media.ts', () => ({
  loadMedia: async (id: string) => {
    const bytes = media.get(id)
    return bytes ? new Blob([bytes.slice()]) : null
  },
}))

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

  it('names every photo on a hole and still exports taps from an unfinished round', async () => {
    const course = getCourse('tamanend')
    expect(course).toBeTruthy()
    if (!course) return
    media.clear()
    media.set('a', new TextEncoder().encode('photo-a'))
    media.set('b', new TextEncoder().encode('photo-b'))
    media.set('c', new TextEncoder().encode('photo-c'))
    media.set('d', new TextEncoder().encode('photo-png'))
    media.set('e', new TextEncoder().encode('hole-two'))
    const photos: AttachmentMeta[] = [
      { id: 'a', hole: 1, name: 'image.jpg', mime: 'image/jpeg', size: 7, createdAt: 1 },
      { id: 'gone', hole: 1, name: 'image.jpg', mime: 'image/jpeg', size: 1, createdAt: 2 },
      { id: 'b', hole: 1, name: 'image.jpg', mime: 'image/jpeg', size: 7, createdAt: 3 },
      { id: 'c', hole: 1, name: 'image.jpg', mime: 'IMAGE/JPEG; charset=binary', size: 7, createdAt: 4 },
      { id: 'd', hole: 1, name: 'image.jpg', mime: 'image/png', size: 9, createdAt: 5 },
      { id: 'e', hole: 2, name: 'image.jpg', mime: 'video/quicktime', size: 8, createdAt: 6 },
    ]
    const round: Round = {
      id: 'r',
      courseId: 'tamanend',
      startedAt: 1,
      strokes: { '1': 3, '2': 4 },
      pinReadings: [
        {
          id: 'tee-tap',
          courseId: 'tamanend',
          hole: 1,
          target: 'tee',
          variant: 'main',
          lat: 40.1801,
          lng: -75.035,
          accuracyM: 4,
          timestamp: 10,
        },
        {
          id: 'basket-tap',
          courseId: 'tamanend',
          hole: 1,
          target: 'basket',
          variant: 'A',
          lat: 40.1797,
          lng: -75.0359,
          accuracyM: 5,
          timestamp: 11,
        },
      ],
      attachments: photos,
    }
    const { file, missingPhotos } = await buildRoundFile(course, round, [], () => 'main', () => 'A')
    expect(missingPhotos).toBe(1)
    const bytes = new Uint8Array(await file.arrayBuffer())
    const names = listStored(bytes)
    expect(names.filter((name) => name.startsWith('files/'))).toEqual([
      'files/hole-1-1.jpg',
      'files/hole-1-2.jpg',
      'files/hole-1-3.jpg',
      'files/hole-1-4.png',
      'files/hole-2-1.mov',
    ])
    expect(new Set(names).size).toBe(names.length)
    expect(new TextDecoder().decode(readStored(bytes, 'files/hole-1-1.jpg'))).toBe('photo-a')
    expect(new TextDecoder().decode(readStored(bytes, 'files/hole-1-2.jpg'))).toBe('photo-b')
    expect(new TextDecoder().decode(readStored(bytes, 'files/hole-1-3.jpg'))).toBe('photo-c')
    expect(new TextDecoder().decode(readStored(bytes, 'files/hole-1-4.png'))).toBe('photo-png')
    expect(new TextDecoder().decode(readStored(bytes, 'files/hole-2-1.mov'))).toBe('hole-two')
    const roundJson = JSON.parse(new TextDecoder().decode(readStored(bytes, 'round.json'))) as {
      holes: { hole: number; strokes: number | null }[]
      attachments: { file: string; name: string }[]
    }
    expect(roundJson.attachments.map((item) => item.file)).toEqual([
      'files/hole-1-1.jpg',
      'files/hole-1-2.jpg',
      'files/hole-1-3.jpg',
      'files/hole-1-4.png',
      'files/hole-2-1.mov',
    ])
    expect(roundJson.attachments.every((item) => item.name === 'image.jpg')).toBe(true)
    expect(roundJson.holes.find((item) => item.hole === 1)?.strokes).toBe(3)
    expect(roundJson.holes.find((item) => item.hole === 3)?.strokes).toBeNull()
    const readings = parseReadingsExport(new TextDecoder().decode(readStored(bytes, 'readings.json')))
    expect(readings.ok).toBe(true)
    if (!readings.ok) return
    expect(readings.data.readings.map((item) => item.id)).toEqual(['tee-tap', 'basket-tap'])
    await unzipDistinct(bytes, {
      'files/hole-1-1.jpg': 'photo-a',
      'files/hole-1-2.jpg': 'photo-b',
      'files/hole-1-3.jpg': 'photo-c',
      'files/hole-1-4.png': 'photo-png',
      'files/hole-2-1.mov': 'hole-two',
    })
  })
})

function listStored(zip: Uint8Array): string[] {
  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength)
  const names: string[] = []
  let offset = 0
  while (offset + 30 <= zip.length && view.getUint32(offset, true) === 0x04034b50) {
    const size = view.getUint32(offset + 18, true)
    const nameLength = view.getUint16(offset + 26, true)
    const extra = view.getUint16(offset + 28, true)
    names.push(new TextDecoder().decode(zip.subarray(offset + 30, offset + 30 + nameLength)))
    offset = offset + 30 + nameLength + extra + size
  }
  return names
}

async function unzipDistinct(bytes: Uint8Array, expected: Record<string, string>): Promise<void> {
  const stamp = Date.now()
  const dir = `/tmp/pinfall-unzip-${stamp}`
  const fsName = 'node:fs/promises'
  const cpName = 'node:child_process'
  const utilName = 'node:util'
  const fs = (await import(fsName)) as {
    mkdir: (path: string, options: { recursive: boolean }) => Promise<void>
    readFile: (path: string) => Promise<Uint8Array>
    writeFile: (path: string, data: Uint8Array) => Promise<void>
  }
  const cp = (await import(cpName)) as { execFile: (cmd: string, args: string[]) => unknown }
  const util = (await import(utilName)) as { promisify: (fn: unknown) => (cmd: string, args: string[]) => Promise<unknown> }
  await fs.mkdir(dir, { recursive: true })
  await fs.writeFile(`${dir}/round.zip`, bytes)
  const execFile = util.promisify(cp.execFile)
  await execFile('unzip', ['-o', `${dir}/round.zip`, '-d', `${dir}/out`])
  const listed = (await execFile('unzip', ['-l', `${dir}/round.zip`])) as { stdout?: Uint8Array | string }
  const listing = typeof listed.stdout === 'string' ? listed.stdout : new TextDecoder().decode(listed.stdout ?? new Uint8Array())
  for (const [name, text] of Object.entries(expected)) {
    expect(listing).toContain(name)
    expect(new TextDecoder().decode(await fs.readFile(`${dir}/out/${name}`))).toBe(text)
  }
}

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
