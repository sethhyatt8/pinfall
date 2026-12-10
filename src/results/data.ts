export interface RoundData {
  app: string
  kind: string
  version: number
  courseId: string
  startedAt: number
  finishedAt: number
  holes: {
    hole: number
    strokes: number
    drive: {
      lat: number
      lng: number
      accuracyM: number
      timestamp: number
      driveFt: number
      remainingFt: number
    }
  }[]
}

export interface PinData {
  hole: number
  target: 'tee' | 'basket'
  variant: string
  lat: number
  lng: number
  accuracyM: number
}

export interface PlayerConfig {
  name: string
  courseId: string
  courseName: string
  courseCenter: { lat: number; lng: number }
}

// Single player config - centralized for future multi-player expansion
export const PLAYER: PlayerConfig = {
  name: 'Seth',
  courseId: 'tamanend',
  courseName: 'Tamanend Park',
  courseCenter: { lat: 40.18016, lng: -75.03501 },
}

// Round manifest - add new rounds here
export const ROUND_FILES = [
  'round-2026-12-10.json',
  'round-2026-12-10-round2.json',
]

// Photo manifest for hole 1
export const HOLE_1_PHOTOS = [
  {
    file: '2026-12-10-tamanend-hole-1_45d3.jpg',
    caption: 'Hole 1 basket',
  },
  {
    file: '2026-12-10-round2-hole-1-photo-1_ca1a.jpg',
    caption: 'Tee area',
  },
  {
    file: '2026-12-10-round2-hole-1-photo-2_7a1d.jpg',
    caption: 'Looking down the fairway',
  },
  {
    file: '2026-12-10-round2-hole-1-photo-3_f51b.jpg',
    caption: 'Tee pad and bench',
  },
]

export async function loadRounds(): Promise<RoundData[]> {
  const base = import.meta.env.BASE_URL
  const rounds = await Promise.all(
    ROUND_FILES.map(async (file) => {
      const response = await fetch(`${base}results/data/${file}`)
      if (!response.ok) throw new Error(`Failed to load ${file}`)
      return response.json() as Promise<RoundData>
    }),
  )
  return rounds.sort((a, b) => a.startedAt - b.startedAt)
}

export async function loadPins(): Promise<PinData[]> {
  const base = import.meta.env.BASE_URL
  const response = await fetch(`${base}data/tamanend-pins.json`)
  if (!response.ok) throw new Error('Failed to load pins')
  const data = await response.json()
  return data.pins as PinData[]
}

export function formatTime(epochMs: number): string {
  const date = new Date(epochMs)
  return date.toLocaleString('en-US', {
    timeZone: 'America/New_York',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
}

export function formatDate(epochMs: number): string {
  const date = new Date(epochMs)
  return date.toLocaleString('en-US', {
    timeZone: 'America/New_York',
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })
}

export function getRoundColor(index: number): string {
  const colors = ['#d6f25c', '#79d4ff', '#ff6b3d', '#5dffa8', '#ffc14d', '#ff6b81']
  return colors[index % colors.length]
}

export function calculateTotal(round: RoundData): number {
  return round.holes.reduce((sum, hole) => sum + hole.strokes, 0)
}
