import type { AttachmentMeta, CourseSeed, PositionPoint, Round } from '../types.ts'
import { loadMedia } from './media.ts'
import { driveFeet } from './play.ts'
import { zipStore } from './zip.ts'

export const MAX_UPLOAD_BYTES = 100 * 1024 * 1024

export interface PlannedMedia {
  mediaId: string
  hole: number
  name: string
  fileName: string
  zipPath: string
  mime: string
  size: number
}

export interface RoundAttachment {
  file: string
  hole: number
  name: string
  mime: string
  size: number
}

export async function buildRoundFile(
  course: CourseSeed,
  round: Round,
  points: readonly PositionPoint[],
  teeVariant: (hole: number) => string,
  basketVariant: (hole: number) => string,
): Promise<{ file: File; missingPhotos: number }> {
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
  const body = roundDocument(course, round, points, teeVariant, basketVariant, attachments)
  files.unshift(
    { name: 'readings.json', data: new TextEncoder().encode(JSON.stringify(readings, null, 2)) },
    { name: 'round.json', data: new TextEncoder().encode(JSON.stringify(body, null, 2)) },
  )
  const day = exportedAt.slice(0, 10)
  const file = new File([new Uint8Array(zipStore(files))], `pinfall-round-${day}.zip`, { type: 'application/zip' })
  return { file, missingPhotos }
}

export function roundDocument(
  course: CourseSeed,
  round: Round,
  points: readonly PositionPoint[],
  teeVariant: (hole: number) => string,
  basketVariant: (hole: number) => string,
  attachments: readonly RoundAttachment[],
) {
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
  return {
    app: 'pinfall',
    kind: 'round',
    version: 1,
    courseId: course.id,
    startedAt: round.startedAt,
    finishedAt: round.finishedAt ?? null,
    holes,
    attachments,
  }
}

/** Image and video files at or under 100 MB. Names stay stable if a blob is missing. */
export function plannedMedia(round: Round): PlannedMedia[] {
  const planned: PlannedMedia[] = []
  const perHole = new Map<number, number>()
  for (const item of round.attachments ?? []) {
    if (!uploadableMedia(item)) continue
    const index = (perHole.get(item.hole) ?? 0) + 1
    perHole.set(item.hole, index)
    const fileName = `hole-${item.hole}-${index}.${extensionForMime(item.mime)}`
    planned.push({
      mediaId: item.id,
      hole: item.hole,
      name: item.name,
      fileName,
      zipPath: `files/${fileName}`,
      mime: item.mime.split(';')[0]?.trim() || item.mime,
      size: item.size,
    })
  }
  return planned
}

export function uploadableMedia(item: AttachmentMeta): boolean {
  const mime = item.mime.toLowerCase().split(';')[0]?.trim() ?? ''
  if (!mime.startsWith('image/') && !mime.startsWith('video/')) return false
  return Number.isFinite(item.size) && item.size >= 0 && item.size <= MAX_UPLOAD_BYTES
}

export function extensionForMime(mime: string): string {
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
