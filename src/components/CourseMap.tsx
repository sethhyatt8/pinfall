import { useEffect, useMemo, useRef, useState } from 'react'
import { CircleMarker, MapContainer, Marker, Polyline, TileLayer, useMap } from 'react-leaflet'
import L from 'leaflet'
import type { TileEvent } from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { Link, Navigate, useParams } from 'react-router'
import { useStore } from '../context/store-context.ts'
import { getCourse } from '../data/courses.ts'
import { resolveBasket, resolveTee, selectionKey } from '../lib/holes.ts'
import {
  driveDetail,
  drivesForHole,
  drivesForRound,
  loadRemoteRounds,
  reviewColor,
  reviewHoles,
  reviewWhen,
  roundStrokes,
  roundsForReview,
  type ReviewDrive,
  type ReviewRound,
} from '../lib/review.ts'
import { ESRI_ATTRIBUTION, ESRI_TILES } from '../lib/tiles.ts'

export function CourseMap() {
  const { courseId = '', roundId: roundParam = '' } = useParams()
  const course = getCourse(courseId)
  const { data, mergedPoints } = useStore()
  const [mode, setMode] = useState<'round' | 'hole'>('round')
  const [holeNumber, setHoleNumber] = useState(1)
  const [pickedRound, setPickedRound] = useState(roundParam)
  const [pickedDrive, setPickedDrive] = useState<string | null>(null)
  const [online, setOnline] = useState(() => navigator.onLine)
  const [remote, setRemote] = useState<ReviewRound[]>([])

  useEffect(() => {
    if (course) document.title = `Map · ${course.shortName} · Pinfall`
  }, [course])

  useEffect(() => {
    const up = () => setOnline(true)
    const down = () => setOnline(false)
    window.addEventListener('online', up)
    window.addEventListener('offline', down)
    return () => {
      window.removeEventListener('online', up)
      window.removeEventListener('offline', down)
    }
  }, [])

  useEffect(() => {
    if (!courseId) return
    let cancel = false
    void loadRemoteRounds(courseId).then((rows) => {
      if (!cancel) setRemote(rows)
    })
    return () => {
      cancel = true
    }
  }, [courseId])

  const rounds = useMemo(
    () => (course ? roundsForReview(course.id, data.rounds, remote) : []),
    [course, data.rounds, remote],
  )
  const holes = useMemo(() => {
    if (!course) return []
    return reviewHoles(
      course,
      mergedPoints,
      (hole) => {
        const item = course.holes.find((entry) => entry.number === hole)
        return item ? resolveTee(item, data.settings.lastTee[selectionKey(course.id, hole)]).id : 'main'
      },
      (hole) => {
        const item = course.holes.find((entry) => entry.number === hole)
        return item ? resolveBasket(item, data.settings.lastBasket[selectionKey(course.id, hole)]) : 'A'
      },
    )
  }, [course, data.settings.lastBasket, data.settings.lastTee, mergedPoints])

  if (!course) return <Navigate to="/" replace />

  const selected = rounds.find((round) => round.id === pickedRound) ?? rounds[0] ?? null
  const roundDrives = selected ? drivesForRound(selected, holes) : []
  const hole = holes.find((item) => item.hole === holeNumber) ?? holes[0]
  const holeDrives = hole ? drivesForHole(rounds, hole.hole, hole.tee) : []
  const detail = mode === 'hole' ? holeDrives.find((drive) => drive.roundId === pickedDrive) ?? null : null
  const colorOf = new Map(rounds.map((round, index) => [round.id, reviewColor(index)]))
  const fitKey = holes.map((item) => `${item.hole}:${item.tee?.lat ?? ''}:${item.basket?.lat ?? ''}`).join('|')
  const fitPoints = holes.flatMap((item) => [item.tee, item.basket].filter((point) => point != null))

  return (
    <main className="page review-page">
      <Link to={`/c/${course.id}`} className="map-back">
        Course
      </Link>
      <div className="review-modes" role="group" aria-label="Map view">
        <button type="button" data-testid="view-round" aria-pressed={mode === 'round'} onClick={() => setMode('round')}>
          Round
        </button>
        <button type="button" data-testid="view-hole" aria-pressed={mode === 'hole'} onClick={() => setMode('hole')}>
          Hole
        </button>
      </div>
      {mode === 'round' ? (
        <div className="review-pick">
          {rounds.length === 0 ? <p className="review-empty">No rounds yet.</p> : null}
          {rounds.map((round) => (
            <button
              key={round.id}
              type="button"
              data-testid="round-option"
              aria-pressed={selected?.id === round.id}
              onClick={() => setPickedRound(round.id)}
            >
              <span className="review-swatch" style={{ background: colorOf.get(round.id) }} />
              <span>
                {reviewWhen(round.finishedAt ?? round.startedAt)}
                <br />
                {roundStrokes(round)} strokes
              </span>
            </button>
          ))}
        </div>
      ) : (
        <div className="review-pick" role="group" aria-label="Hole">
          {course.holes.map((item) => (
            <button
              key={item.number}
              type="button"
              data-testid="hole-option"
              aria-pressed={hole?.hole === item.number}
              onClick={() => {
                setHoleNumber(item.number)
                setPickedDrive(null)
              }}
            >
              {item.number}
            </button>
          ))}
        </div>
      )}
      {detail ? (
        <p className="review-detail" data-testid="drive-detail">
          {driveDetail(detail)}
        </p>
      ) : null}
      <div className="review-map" data-testid="review-map">
        {online ? null : (
          <p className="review-offline" data-testid="map-offline">
            No satellite photo. The map needs a connection.
          </p>
        )}
        <MapContainer
          center={[course.center.lat, course.center.lng]}
          zoom={16}
          className="map-canvas"
          zoomControl
          attributionControl
          touchZoom
          scrollWheelZoom
          dragging
        >
          {online ? <TileLayer url={ESRI_TILES} attribution={ESRI_ATTRIBUTION} maxZoom={19} maxNativeZoom={19} /> : null}
          <Frame fitKey={fitKey} fitPoints={fitPoints} fallback={course.center} />
          <WatchZoom />
          <InvalidateSize />
          <ReleaseHungTiles />
          {holes.map((item) => (
            <HoleShape key={item.hole} hole={item.hole} tee={item.tee} basket={item.basket} />
          ))}
          {mode === 'round'
            ? roundDrives.map((drive) => (
                <DriveMarking key={`${drive.roundId}-${drive.hole}`} drive={drive} tee={holes.find((item) => item.hole === drive.hole)?.tee ?? null} color={colorOf.get(drive.roundId) ?? '#d6f25c'} labeled />
              ))
            : holeDrives.map((drive) => (
                <DriveMarking
                  key={`${drive.roundId}-${drive.hole}`}
                  drive={drive}
                  tee={null}
                  color={colorOf.get(drive.roundId) ?? '#d6f25c'}
                  labeled={false}
                  onPick={() => setPickedDrive(drive.roundId)}
                />
              ))}
        </MapContainer>
      </div>
    </main>
  )
}

function HoleShape({
  hole,
  tee,
  basket,
}: {
  hole: number
  tee: { lat: number; lng: number } | null
  basket: { lat: number; lng: number } | null
}) {
  return (
    <>
      {tee && basket ? (
        <Polyline
          positions={[
            [tee.lat, tee.lng],
            [basket.lat, basket.lng],
          ]}
          pathOptions={{ color: '#f4f7f2', weight: 2, opacity: 0.8, interactive: false }}
        />
      ) : null}
      {tee ? <Marker position={[tee.lat, tee.lng]} icon={holeIcon(hole)} interactive={false} zIndexOffset={200} /> : null}
      {basket ? (
        <CircleMarker
          center={[basket.lat, basket.lng]}
          radius={6}
          interactive={false}
          pathOptions={{ color: '#2a0d06', weight: 2, fillColor: '#ff6b3d', fillOpacity: 1 }}
        />
      ) : null}
    </>
  )
}

function DriveMarking({
  drive,
  tee,
  color,
  labeled,
  onPick,
}: {
  drive: ReviewDrive
  tee: { lat: number; lng: number } | null
  color: string
  labeled: boolean
  onPick?: () => void
}) {
  return (
    <>
      {tee ? (
        <Polyline
          positions={[
            [tee.lat, tee.lng],
            [drive.lat, drive.lng],
          ]}
          pathOptions={{ color, weight: 4, opacity: 0.95, interactive: false }}
        />
      ) : null}
      <Marker
        position={[drive.lat, drive.lng]}
        icon={labeled ? feetIcon(drive.driveFt, color) : dotIcon(color, drive.roundId)}
        zIndexOffset={400}
        eventHandlers={onPick ? { click: onPick } : undefined}
      />
    </>
  )
}

function holeIcon(hole: number): L.DivIcon {
  return L.divIcon({
    className: 'review-icon',
    html: `<div class="review-num" data-testid="hole-pin" data-hole="${hole}">${hole}</div>`,
    iconSize: [36, 36],
    iconAnchor: [18, 18],
  })
}

function feetIcon(feet: number | null, color: string): L.DivIcon {
  const label = feet == null ? '' : `${feet} ft`
  return L.divIcon({
    className: 'review-icon',
    html: `<div class="review-feet" data-testid="drive-feet" style="color:${color}">${label}</div>`,
    iconSize: [72, 24],
    iconAnchor: [36, 28],
  })
}

function dotIcon(color: string, roundId: string): L.DivIcon {
  return L.divIcon({
    className: 'review-icon',
    html: `<button type="button" class="review-hit" data-testid="drive-dot" data-round="${roundId}"><span style="background:${color}"></span></button>`,
    iconSize: [44, 44],
    iconAnchor: [22, 22],
  })
}

function Frame({
  fitKey,
  fitPoints,
  fallback,
}: {
  fitKey: string
  fitPoints: { lat: number; lng: number }[]
  fallback: { lat: number; lng: number }
}) {
  const map = useMap()
  const pointsRef = useRef(fitPoints)
  const fallbackRef = useRef(fallback)
  useEffect(() => {
    pointsRef.current = fitPoints
    fallbackRef.current = fallback
  })
  useEffect(() => {
    map.invalidateSize()
    const points = pointsRef.current
    const home = fallbackRef.current
    if (points.length === 0) {
      map.setView([home.lat, home.lng], 16, { animate: false })
      return
    }
    const first = points[0]
    if (points.length === 1 && first) {
      map.setView([first.lat, first.lng], 18, { animate: false })
      return
    }
    const bounds = L.latLngBounds(points.map((point) => [point.lat, point.lng] as [number, number]))
    map.fitBounds(bounds.pad(0.35), { animate: false, maxZoom: 18 })
  }, [fitKey, map])
  return null
}

function WatchZoom() {
  const map = useMap()
  useEffect(() => {
    const write = () => {
      map.getContainer().dataset.zoom = String(map.getZoom())
    }
    write()
    map.on('zoomend', write)
    return () => {
      map.off('zoomend', write)
    }
  }, [map])
  return null
}

function InvalidateSize() {
  const map = useMap()
  useEffect(() => {
    const observer = new ResizeObserver(() => map.invalidateSize())
    observer.observe(map.getContainer())
    return () => observer.disconnect()
  }, [map])
  return null
}

const TILE_LIMIT_MS = 8000

function ReleaseHungTiles() {
  const map = useMap()
  useEffect(() => {
    const timers = new Map<HTMLImageElement, number>()
    const drop = (tile: HTMLImageElement) => {
      const timer = timers.get(tile)
      if (timer != null) window.clearTimeout(timer)
      timers.delete(tile)
    }
    const arm = (tile: HTMLImageElement) => {
      if (timers.has(tile) || tile.complete) return
      const timer = window.setTimeout(() => {
        timers.delete(tile)
        if (!tile.complete) {
          tile.src = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7'
        }
      }, TILE_LIMIT_MS)
      timers.set(tile, timer)
    }
    const onStart = (event: TileEvent) => {
      const tile = event.tile
      if (!(tile instanceof HTMLImageElement)) return
      drop(tile)
      arm(tile)
    }
    const onDone = (event: TileEvent) => {
      if (event.tile instanceof HTMLImageElement) drop(event.tile)
    }
    map.getContainer().querySelectorAll('img.leaflet-tile').forEach((node) => {
      if (node instanceof HTMLImageElement) arm(node)
    })
    map.on('tileloadstart', onStart)
    map.on('tileload', onDone)
    map.on('tileerror', onDone)
    return () => {
      map.off('tileloadstart', onStart)
      map.off('tileload', onDone)
      map.off('tileerror', onDone)
      for (const timer of timers.values()) window.clearTimeout(timer)
    }
  }, [map])
  return null
}
