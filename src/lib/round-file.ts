import type { CourseSeed, PositionPoint, Round } from '../types.ts'
import { loadMedia } from './media.ts'
import { driveFeet } from './play.ts'
import { zipStore } from './zip.ts'

export async function buildRoundFile(
  course: CourseSeed,
  round: Round,
  points: readonly PositionPoint[],
  teeVariant: (hole: number) => string,
  basketVariant: (hole: number) => string,
): Promise<{ file: File; missingPhotos: number }> {
  const holes = course.holes.map((hole) => {
    const drive = round.drives?.[String(hole.number)]
    const distances = driveFeet(points, course.id, hole.number, teeVariant(hole.number), basketVariant(hole.number), drive)
    return {
      hole: hole.number,
      strokes: round.strokes[String(hole.number)] ?? null,
      drive: drive
        ? {
            lat: drive.lat,
            lng: drive.lng,
            accuracyM: drive.accuracyM,
            timestamp: drive.timestamp,
            driveFt: distances.driveFt,
            remainingFt: distances.remainingFt,
          }
        : null,
    }
  })
  const files: { name: string; data: Uint8Array }[] = []
  const attachments = []
  const perHole = new Map<number, number>()
  let missingPhotos = 0
  for (const item of round.attachments ?? []) {
    const blob = await loadMedia(item.id)
    if (!blob) {
      missingPhotos += 1
      continue
    }
    const index = (perHole.get(item.hole) ?? 0) + 1
    perHole.set(item.hole, index)
    const fileName = `files/hole-${item.hole}-${index}.${extensionForMime(item.mime)}`
    files.push({ name: fileName, data: new Uint8Array(await blob.arrayBuffer()) })
    attachments.push({ file: fileName, hole: item.hole, name: item.name, mime: item.mime, size: item.size })
  }
  const exportedAt = new Date(round.finishedAt ?? Date.now()).toISOString()
  const readings = {
    app: 'pinfall',
    kind: 'readings',
    version: 1,
    exportedAt,
    readings: (round.pinReadings ?? []).map((reading) => ({
      id: reading.id,
      role: 'visit',
      courseId: reading.courseId,
      hole: reading.hole,
      target: reading.target,
      variant: reading.variant,
      lat: reading.lat,
      lng: reading.lng,
      accuracyM: reading.accuracyM,
      timestamp: reading.timestamp,
    })),
  }
  const body = {
    app: 'pinfall',
    kind: 'round',
    version: 1,
    courseId: course.id,
    startedAt: round.startedAt,
    finishedAt: round.finishedAt ?? null,
    holes,
    attachments,
  }
  files.unshift(
    { name: 'readings.json', data: new TextEncoder().encode(JSON.stringify(readings, null, 2)) },
    { name: 'round.json', data: new TextEncoder().encode(JSON.stringify(body, null, 2)) },
  )
  const day = exportedAt.slice(0, 10)
  const file = new File([new Uint8Array(zipStore(files))], `pinfall-round-${day}.zip`, { type: 'application/zip' })
  return { file, missingPhotos }
}

function extensionForMime(mime: string): string {
  const subtype = mime.toLowerCase().split(';')[0]?.split('/')[1]?.trim() ?? ''
  const known: Record<string, string> = {
    jpeg: 'jpg',
    jpg: 'jpg',
    png: 'png',
    gif: 'gif',
    webp: 'webp',
    heic: 'heic',
    heif: 'heif',
    avif: 'avif',
    mp4: 'mp4',
    quicktime: 'mov',
    webm: 'webm',
    mpeg: 'mpg',
    '3gpp': '3gp',
    '3gpp2': '3g2',
    'x-m4v': 'm4v',
  }
  if (known[subtype]) return known[subtype]
  const cleaned = subtype.replace(/[^a-z0-9]+/g, '')
  return cleaned.slice(0, 8) || 'bin'
}
