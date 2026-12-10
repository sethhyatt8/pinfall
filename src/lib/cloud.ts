import type { PositionPoint, TargetKind } from '../types.ts'

/** Public by design. The key can only insert rounds and readings, and read readings. */
export const SUPABASE_URL = 'https://xjbczicveswmvfezogzz.supabase.co'
export const SUPABASE_KEY = 'sb_publishable_xnN5J4Tkvd1ut8GL0oLM6w_xnbokGv0'

const DEVICE_KEY = 'pinfall.device'

export interface ReadingUpload {
  id: string
  device_id: string
  round_id: string | null
  course_id: string
  hole: number
  target: TargetKind
  variant: string
  lat: number
  lng: number
  accuracy_m: number
  taken_at: string
}

export interface RoundUpload {
  id: string
  device_id: string
  course_id: string
  started_at: string
  finished_at: string
  data: unknown
}

export interface CloudResponse {
  ok: boolean
  status: number
  body: string
}

/** Only the apikey header. An Authorization header is never sent. */
export function cloudHeaders(extra?: Record<string, string>): Record<string, string> {
  const headers: Record<string, string> = { apikey: SUPABASE_KEY }
  if (!extra) return headers
  for (const [key, value] of Object.entries(extra)) {
    if (key.toLowerCase() === 'authorization') continue
    headers[key] = value
  }
  return headers
}

export function roundsUrl(): string {
  return `${SUPABASE_URL}/rest/v1/pinfall_rounds?on_conflict=id`
}

export function readingsUrl(): string {
  return `${SUPABASE_URL}/rest/v1/pinfall_readings?on_conflict=id`
}

export function communityUrl(courseId: string, offset: number, limit: number): string {
  return `${SUPABASE_URL}/rest/v1/pinfall_readings?course_id=eq.${encodeURIComponent(courseId)}&select=*&limit=${limit}&offset=${offset}`
}

export function mediaUrl(roundId: string, fileName: string): string {
  return `${SUPABASE_URL}/storage/v1/object/pinfall-media/rounds/${encodeURIComponent(roundId)}/${encodeURIComponent(fileName)}`
}

export function restAccepted(status: number): boolean {
  return (status >= 200 && status < 300) || status === 409
}

export function mediaAccepted(status: number, body: string): boolean {
  if (status >= 200 && status < 300) return true
  return body.includes('KeyAlreadyExists')
}

export function readingRow(
  input: {
    id: string
    courseId: string
    hole: number
    target: string
    variant: string
    lat: number
    lng: number
    accuracyM: number
    takenAt: number
  },
  deviceId: string,
  roundId: string | null,
): ReadingUpload | null {
  if (!input.id || !deviceId) return null
  if (input.target !== 'tee' && input.target !== 'basket') return null
  if (!input.courseId || !input.variant) return null
  if (!Number.isInteger(input.hole) || input.hole < 1) return null
  if (!Number.isFinite(input.lat) || input.lat < -90 || input.lat > 90) return null
  if (!Number.isFinite(input.lng) || input.lng < -180 || input.lng > 180) return null
  if (!Number.isFinite(input.accuracyM) || input.accuracyM < 0) return null
  if (!Number.isFinite(input.takenAt)) return null
  const taken = new Date(input.takenAt)
  if (Number.isNaN(taken.getTime())) return null
  return {
    id: input.id,
    device_id: deviceId,
    round_id: roundId,
    course_id: input.courseId,
    hole: input.hole,
    target: input.target,
    variant: input.variant,
    lat: input.lat,
    lng: input.lng,
    accuracy_m: input.accuracyM,
    taken_at: taken.toISOString(),
  }
}

export function pointFromCommunity(row: unknown): PositionPoint | null {
  if (typeof row !== 'object' || row === null) return null
  const item = row as Record<string, unknown>
  if (typeof item.id !== 'string' || item.id.length === 0) return null
  if (item.target !== 'tee' && item.target !== 'basket') return null
  if (typeof item.course_id !== 'string' || item.course_id.length === 0) return null
  if (typeof item.hole !== 'number' || !Number.isInteger(item.hole)) return null
  if (typeof item.variant !== 'string' || item.variant.length === 0) return null
  if (typeof item.lat !== 'number' || typeof item.lng !== 'number') return null
  if (typeof item.accuracy_m !== 'number' || !Number.isFinite(item.accuracy_m)) return null
  const taken = typeof item.taken_at === 'string' ? Date.parse(item.taken_at) : 0
  return {
    id: item.id,
    courseId: item.course_id,
    hole: item.hole,
    target: item.target,
    variant: item.variant,
    lat: item.lat,
    lng: item.lng,
    accuracyM: item.accuracy_m,
    source: 'gps',
    createdAt: Number.isFinite(taken) ? taken : 0,
  }
}

export function isUuid(value: string | null | undefined): value is string {
  return typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
}

export function readDeviceId(): string | null {
  try {
    if (typeof localStorage === 'undefined') return null
    const value = localStorage.getItem(DEVICE_KEY)
    return isUuid(value) ? value : null
  } catch {
    return null
  }
}

export function writeDeviceId(id: string): void {
  try {
    if (typeof localStorage === 'undefined') return
    localStorage.setItem(DEVICE_KEY, id)
  } catch {
    // IndexedDB keeps the same id when local storage is blocked.
  }
}

export async function postJson(url: string, body: unknown, fetchImpl: typeof fetch = fetch): Promise<CloudResponse> {
  try {
    const response = await fetchImpl(url, {
      method: 'POST',
      headers: cloudHeaders({
        'Content-Type': 'application/json',
        Prefer: 'resolution=ignore-duplicates',
      }),
      body: JSON.stringify(body),
    })
    const text = await response.text()
    return { ok: restAccepted(response.status), status: response.status, body: text }
  } catch {
    return { ok: false, status: 0, body: '' }
  }
}

export async function postMedia(
  roundId: string,
  fileName: string,
  mime: string,
  body: BodyInit,
  fetchImpl: typeof fetch = fetch,
): Promise<CloudResponse> {
  try {
    const response = await fetchImpl(mediaUrl(roundId, fileName), {
      method: 'POST',
      headers: cloudHeaders({ 'Content-Type': mime }),
      body,
    })
    const text = await response.text()
    return { ok: mediaAccepted(response.status, text), status: response.status, body: text }
  } catch {
    return { ok: false, status: 0, body: '' }
  }
}

export async function fetchCommunity(courseId: string, fetchImpl: typeof fetch = fetch): Promise<PositionPoint[]> {
  const points: PositionPoint[] = []
  const page = 1000
  for (let offset = 0; offset < 20000; offset += page) {
    const response = await fetchImpl(communityUrl(courseId, offset, page), { headers: cloudHeaders() })
    if (!response.ok) throw new Error(String(response.status))
    const rows: unknown = await response.json()
    if (!Array.isArray(rows)) throw new Error('readings')
    for (const row of rows) {
      const point = pointFromCommunity(row)
      if (point) points.push(point)
    }
    if (rows.length < page) break
  }
  return points
}
