import { getCourse, getHole } from '../data/courses.ts'
import type { Persisted, PositionPoint, Round, Settings } from '../types.ts'
import { fetchCommunity, isUuid, postJson, postMedia, readDeviceId, readingRow, readingsUrl, roundsUrl, writeDeviceId, type ReadingUpload, type RoundUpload } from './cloud.ts'
import { resolveBasket, resolveTee, selectionKey } from './holes.ts'
import { loadMedia } from './media.ts'
import { createId } from './persist.ts'
import { plannedMedia, roundDocument } from './round-file.ts'

export type OutboxJob =
  | { id: string; kind: 'reading'; row: ReadingUpload }
  | { id: string; kind: 'round'; row: RoundUpload }
  | { id: string; kind: 'media'; roundId: string; fileName: string; mediaId: string; mime: string }

export interface OutboxDb {
  list(): Promise<OutboxJob[]>
  put(job: OutboxJob): Promise<void>
  delete(id: string): Promise<void>
  isDone(id: string): Promise<boolean>
  markDone(id: string): Promise<void>
  readCommunity(): Promise<PositionPoint[]>
  writeCommunity(points: readonly PositionPoint[]): Promise<void>
  readDevice(): Promise<string | null>
  writeDevice(id: string): Promise<void>
}

export interface FlushResult {
  uploadedRoundIds: string[]
}

const listeners = new Set<() => void>()
let chain: Promise<unknown> = Promise.resolve()

export function subscribeUpload(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

function notify(): void {
  for (const listener of listeners) listener()
}

export function memoryOutbox(): OutboxDb {
  const jobs = new Map<string, OutboxJob>()
  const done = new Set<string>()
  let community: PositionPoint[] = []
  let device: string | null = null
  return {
    async list() {
      return [...jobs.values()]
    },
    async put(job) {
      jobs.set(job.id, job)
    },
    async delete(id) {
      jobs.delete(id)
    },
    async isDone(id) {
      return done.has(id)
    },
    async markDone(id) {
      done.add(id)
    },
    async readCommunity() {
      return community
    },
    async writeCommunity(points) {
      community = [...points]
    },
    async readDevice() {
      return device
    },
    async writeDevice(id) {
      device = id
    },
  }
}

export async function enqueue(db: OutboxDb, job: OutboxJob): Promise<void> {
  if (await db.isDone(job.id)) return
  await db.put(job)
}

export async function queueLocal(db: OutboxDb, deviceId: string, data: Persisted): Promise<void> {
  const roundIdByReading = new Map<string, string>()
  for (const round of data.rounds) {
    for (const reading of round.pinReadings ?? []) roundIdByReading.set(reading.id, round.id)
  }
  for (const point of data.points) {
    if (point.source !== 'gps') continue
    const row = readingRow(
      {
        id: point.id,
        courseId: point.courseId,
        hole: point.hole,
        target: point.target,
        variant: point.variant,
        lat: point.lat,
        lng: point.lng,
        accuracyM: point.accuracyM,
        takenAt: point.createdAt,
      },
      deviceId,
      roundIdByReading.get(point.id) ?? null,
    )
    if (!row) continue
    await enqueue(db, { id: `reading:${row.id}`, kind: 'reading', row })
  }
  for (const round of data.rounds) {
    for (const reading of round.pinReadings ?? []) {
      if (data.points.some((point) => point.id === reading.id)) continue
      const row = readingRow(
        {
          id: reading.id,
          courseId: reading.courseId,
          hole: reading.hole,
          target: reading.target,
          variant: reading.variant,
          lat: reading.lat,
          lng: reading.lng,
          accuracyM: reading.accuracyM,
          takenAt: reading.timestamp,
        },
        deviceId,
        round.id,
      )
      if (!row) continue
      await enqueue(db, { id: `reading:${row.id}`, kind: 'reading', row })
    }
    if (round.finishedAt == null) continue
    await queueRound(db, deviceId, round, data)
  }
}

async function queueRound(db: OutboxDb, deviceId: string, round: Round, data: Persisted): Promise<void> {
  const course = getCourse(round.courseId)
  if (!course || round.finishedAt == null) return
  const files = plannedMedia(round)
  const document = roundDocument(
    course,
    round,
    data.points,
    (holeNumber) => variantFor(course.id, data.settings, holeNumber, 'tee'),
    (holeNumber) => variantFor(course.id, data.settings, holeNumber, 'basket'),
    files.map((file) => ({ file: file.zipPath, hole: file.hole, name: file.name, mime: file.mime, size: file.size })),
  )
  await enqueue(db, {
    id: `round:${round.id}`,
    kind: 'round',
    row: {
      id: round.id,
      device_id: deviceId,
      course_id: round.courseId,
      started_at: new Date(round.startedAt).toISOString(),
      finished_at: new Date(round.finishedAt).toISOString(),
      data: document,
    },
  })
  for (const file of files) {
    await enqueue(db, {
      id: `media:${round.id}:${file.fileName}`,
      kind: 'media',
      roundId: round.id,
      fileName: file.fileName,
      mediaId: file.mediaId,
      mime: file.mime,
    })
  }
}

function variantFor(courseId: string, settings: Settings, holeNumber: number, target: 'tee' | 'basket'): string {
  const course = getCourse(courseId)
  const hole = course ? getHole(course, holeNumber) : undefined
  if (!hole) return target === 'tee' ? 'main' : 'A'
  if (target === 'tee') return resolveTee(hole, settings.lastTee[selectionKey(courseId, holeNumber)]).id
  return resolveBasket(hole, settings.lastBasket[selectionKey(courseId, holeNumber)])
}

export async function flushJobs(
  db: OutboxDb,
  fetchImpl: typeof fetch,
  loadBytes: (mediaId: string) => Promise<Blob | null> = loadMedia,
): Promise<FlushResult> {
  const uploadedRoundIds: string[] = []
  let jobs: OutboxJob[]
  try {
    jobs = await db.list()
  } catch {
    return { uploadedRoundIds }
  }
  const readings = jobs.filter((job): job is Extract<OutboxJob, { kind: 'reading' }> => job.kind === 'reading')
  const sent = await uploadReadings(readings.map((job) => job.row), fetchImpl)
  for (const job of readings) {
    if (!sent.has(job.row.id)) continue
    await db.delete(job.id)
    await db.markDone(job.id)
  }
  for (const job of jobs) {
    if (job.kind !== 'round') continue
    const result = await postJson(roundsUrl(), job.row, fetchImpl)
    if (result.status === 0) break
    if (!result.ok) continue
    await db.delete(job.id)
    await db.markDone(job.id)
    uploadedRoundIds.push(job.row.id)
  }
  for (const job of jobs) {
    if (job.kind !== 'media') continue
    const bytes = await loadBytes(job.mediaId)
    if (!bytes) continue
    const result = await postMedia(job.roundId, job.fileName, job.mime, bytes, fetchImpl)
    if (result.status === 0) break
    if (!result.ok) continue
    await db.delete(job.id)
    await db.markDone(job.id)
  }
  notify()
  return { uploadedRoundIds }
}

async function uploadReadings(rows: readonly ReadingUpload[], fetchImpl: typeof fetch): Promise<Set<string>> {
  const sent = new Set<string>()
  for (let index = 0; index < rows.length; index += 100) {
    const chunk = rows.slice(index, index + 100)
    try {
      const accepted = await uploadReadingChunk(chunk, fetchImpl)
      for (const id of accepted) sent.add(id)
    } catch {
      break
    }
  }
  return sent
}

async function uploadReadingChunk(rows: readonly ReadingUpload[], fetchImpl: typeof fetch): Promise<Set<string>> {
  if (rows.length === 0) return new Set()
  const result = await postJson(readingsUrl(), rows, fetchImpl)
  if (result.status === 0) throw new Error('offline')
  if (result.ok) return new Set(rows.map((row) => row.id))
  if (result.status >= 500 || rows.length === 1) return new Set()
  const mid = Math.floor(rows.length / 2)
  const left = await uploadReadingChunk(rows.slice(0, mid), fetchImpl)
  const right = await uploadReadingChunk(rows.slice(mid), fetchImpl)
  return new Set([...left, ...right])
}

const DB_NAME = 'pinfall-outbox'
const JOBS = 'jobs'
const DONE = 'done'
const COMMUNITY = 'community'
const META = 'meta'

function openOutboxDb(): Promise<IDBDatabase> {
  if (typeof indexedDB === 'undefined') return Promise.reject(new Error('unsupported'))
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1)
    request.onupgradeneeded = () => {
      const db = request.result
      if (!db.objectStoreNames.contains(JOBS)) db.createObjectStore(JOBS)
      if (!db.objectStoreNames.contains(DONE)) db.createObjectStore(DONE)
      if (!db.objectStoreNames.contains(COMMUNITY)) db.createObjectStore(COMMUNITY)
      if (!db.objectStoreNames.contains(META)) db.createObjectStore(META)
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('failed'))
  })
}

function idbOutbox(): OutboxDb {
  return {
    list: () =>
      withStore(JOBS, 'readonly', (store) => store.getAll()).then((values) =>
        (Array.isArray(values) ? values : []).filter(isJob),
      ),
    put: (job) => withStore(JOBS, 'readwrite', (store) => store.put(job, job.id)).then(() => undefined),
    delete: (id) => withStore(JOBS, 'readwrite', (store) => store.delete(id)).then(() => undefined),
    isDone: (id) => withStore(DONE, 'readonly', (store) => store.get(id)).then((value) => value === 1),
    markDone: (id) => withStore(DONE, 'readwrite', (store) => store.put(1, id)).then(() => undefined),
    readCommunity: () =>
      withStore(COMMUNITY, 'readonly', (store) => store.get('all')).then((value) =>
        Array.isArray(value) ? value.filter(isPoint) : [],
      ),
    writeCommunity: (points) => withStore(COMMUNITY, 'readwrite', (store) => store.put([...points], 'all')).then(() => undefined),
    readDevice: () =>
      withStore(META, 'readonly', (store) => store.get('device')).then((value) => (isUuid(typeof value === 'string' ? value : null) ? value : null)),
    writeDevice: (id) => withStore(META, 'readwrite', (store) => store.put(id, 'device')).then(() => undefined),
  }
}

function withStore<T>(name: string, mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return openOutboxDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const tx = db.transaction(name, mode)
        const request = run(tx.objectStore(name))
        tx.oncomplete = () => {
          db.close()
          resolve(request.result)
        }
        tx.onerror = () => {
          db.close()
          reject(tx.error ?? new Error('failed'))
        }
        tx.onabort = () => {
          db.close()
          reject(tx.error ?? new Error('failed'))
        }
      }),
  )
}

function isJob(value: unknown): value is OutboxJob {
  if (typeof value !== 'object' || value === null) return false
  const job = value as OutboxJob
  return typeof job.id === 'string' && (job.kind === 'reading' || job.kind === 'round' || job.kind === 'media')
}

function isPoint(value: unknown): value is PositionPoint {
  if (typeof value !== 'object' || value === null) return false
  const point = value as PositionPoint
  return typeof point.id === 'string' && (point.target === 'tee' || point.target === 'basket') && point.source === 'gps'
}

async function database(): Promise<OutboxDb> {
  return idbOutbox()
}

function afterCurrent<T>(task: () => Promise<T>): Promise<T> {
  const run = chain.then(task, task)
  chain = run.then(
    () => undefined,
    () => undefined,
  )
  return run
}

export async function ensureDeviceId(): Promise<string> {
  const local = readDeviceId()
  const db = await database()
  if (local) {
    try {
      if ((await db.readDevice()) !== local) await db.writeDevice(local)
    } catch {
      // The local copy is enough for this launch.
    }
    return local
  }
  try {
    const stored = await db.readDevice()
    if (stored) {
      writeDeviceId(stored)
      return stored
    }
  } catch {
    // Generate below.
  }
  const created = createId()
  if (!isUuid(created)) return created
  writeDeviceId(created)
  try {
    await db.writeDevice(created)
  } catch {
    // localStorage still has it.
  }
  return created
}

export function enqueuePersisted(data: Persisted): Promise<void> {
  return afterCurrent(async () => {
    const deviceId = await ensureDeviceId()
    if (!isUuid(deviceId)) return
    await queueLocal(await database(), deviceId, data)
  })
}

export function flushOutbox(): Promise<FlushResult> {
  return afterCurrent(async () => {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return { uploadedRoundIds: [] }
    return flushJobs(await database(), fetch, loadMedia)
  })
}

export async function roundIsUploaded(roundId: string): Promise<boolean> {
  return (await database()).isDone(`round:${roundId}`)
}

export async function uploadFinishedRound(round: Round, data: Persisted): Promise<'uploaded' | 'waiting'> {
  const finished: Round = { ...round, finishedAt: round.finishedAt ?? Date.now(), pinReadings: round.pinReadings ?? [] }
  const rounds = data.rounds.some((item) => item.id === finished.id)
    ? data.rounds.map((item) => (item.id === finished.id ? finished : item))
    : [finished, ...data.rounds]
  await enqueuePersisted({ ...data, rounds })
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return 'waiting'
  try {
    const result = await flushOutbox()
    if (result.uploadedRoundIds.includes(finished.id) || (await roundIsUploaded(finished.id))) return 'uploaded'
  } catch {
    return 'waiting'
  }
  return 'waiting'
}

export async function cachedCommunity(): Promise<PositionPoint[]> {
  try {
    return await (await database()).readCommunity()
  } catch {
    return []
  }
}

export async function refreshCommunity(courseIds: readonly string[]): Promise<PositionPoint[]> {
  const cached = await cachedCommunity()
  const offline = typeof navigator !== 'undefined' && navigator.onLine === false
  const next: PositionPoint[] = []
  for (const courseId of courseIds) {
    if (offline) {
      next.push(...cached.filter((point) => point.courseId === courseId))
      continue
    }
    try {
      next.push(...(await fetchCommunity(courseId)))
    } catch {
      next.push(...cached.filter((point) => point.courseId === courseId))
    }
  }
  try {
    await (await database()).writeCommunity(next)
  } catch {
    // The in-memory copy still updates the pins for this visit.
  }
  return next
}
