import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { Circle, MapContainer, Marker, Polyline, TileLayer, useMap } from 'react-leaflet'
import L from 'leaflet'
import type { TileEvent } from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { Link, Navigate, useParams } from 'react-router'
import { useStore } from '../context/store-context.ts'
import { getCourse } from '../data/courses.ts'
import { useReviewHoles } from '../hooks/useReviewHoles.ts'
import {
  driveDetail,
  drivesForHole,
  drivesForRound,
  loadRemoteRounds,
  reviewColor,
  reviewWhen,
  roundStrokes,
  roundsForReview,
  type ReviewDrive,
  type ReviewHole,
  type ReviewRound,
} from '../lib/review.ts'
import { labelFontPx, radiusMeters, showDriveFeet, showHoleLabel } from '../lib/map-scale.ts'
import { ESRI_ATTRIBUTION, ESRI_TILES } from '../lib/tiles.ts'
import type { CourseSeed } from '../types.ts'

const MapZoomContext = createContext(17)

const TEE_RADIUS_M = 2.4
const BASKET_RADIUS_M = 1.8
const DRIVE_RADIUS_M = 2.2
/** Three lines of map credit on a phone. The lowest hole stays above it. */
const ATTRIBUTION_PX = 60

export function CourseMap() {
  const { courseId = '', roundId: roundParam = '' } = useParams()
  const course = getCourse(courseId)
  const { data } = useStore()
  const [mode, setMode] = useState<'round' | 'hole'>('round')
  const [holeNumber, setHoleNumber] = useState(1)
  const [pickedRound, setPickedRound] = useState(roundParam)
  const [pickedDrive, setPickedDrive] = useState<string | null>(null)
  const [remote, setRemote] = useState<ReviewRound[]>([])

  useEffect(() => {
    if (course) document.title = `Map · ${course.shortName} · Pinfall`
  }, [course])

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
  const holes = useReviewHoles(course)

  if (!course) return <Navigate to="/" replace />

  const selected = rounds.find((round) => round.id === pickedRound) ?? rounds[0] ?? null
  const roundDrives = selected ? drivesForRound(selected, holes) : []
  const hole = holes.find((item) => item.hole === holeNumber) ?? holes[0]
  const holeDrives = hole ? drivesForHole(rounds, hole.hole, hole.tee) : []
  const detail = mode === 'hole' ? holeDrives.find((drive) => drive.roundId === pickedDrive) ?? null : null
  const colorOf = new Map(rounds.map((round, index) => [round.id, reviewColor(index)]))
  const coursePoints = holes.flatMap((item) => [item.tee, item.basket].filter((point) => point != null))
  const holePoints = [
    hole?.tee ?? null,
    hole?.basket ?? null,
    ...holeDrives.map((drive) => ({ lat: drive.lat, lng: drive.lng })),
  ].filter((point) => point != null)
  const fitPoints = mode === 'hole' ? holePoints : coursePoints
  const fitKey = `${mode}:${mode === 'hole' ? hole?.hole ?? '' : 'all'}:${fitPoints.map((point) => `${point.lat.toFixed(5)},${point.lng.toFixed(5)}`).join('|')}`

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
      <ReviewMap course={course} holes={holes} fitKey={fitKey} fitPoints={fitPoints} maxZoom={mode === 'hole' ? 20 : 18}>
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
      </ReviewMap>
    </main>
  )
}

/** The satellite photo with each hole's tee and basket. The drives are passed as children. */
export function ReviewMap({
  course,
  holes,
  fitKey,
  fitPoints,
  maxZoom,
  pageScrolls = false,
  children,
}: {
  course: CourseSeed
  holes: readonly ReviewHole[]
  fitKey: string
  fitPoints: { lat: number; lng: number }[]
  maxZoom: number
  /** The page continues below the map, so one finger scrolls the page and two move the map. */
  pageScrolls?: boolean
  children: ReactNode
}) {
  const [online, setOnline] = useState(() => navigator.onLine)
  const [touch] = useState(() => window.matchMedia('(pointer: coarse)').matches)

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

  return (
    <div className={pageScrolls ? 'review-map review-map-inline' : 'review-map'} data-testid="review-map">
      {online ? null : (
        <p className="review-offline" data-testid="map-offline">
          No satellite photo. The map needs a connection.
        </p>
      )}
      <MapContainer
        center={[course.center.lat, course.center.lng]}
        zoom={17}
        maxZoom={21}
        zoomSnap={0.25}
        className="map-canvas"
        zoomControl
        attributionControl
        touchZoom
        scrollWheelZoom={!pageScrolls}
        dragging={!(pageScrolls && touch)}
      >
        {online ? <TileLayer url={ESRI_TILES} attribution={ESRI_ATTRIBUTION} maxZoom={21} maxNativeZoom={19} /> : null}
        <Frame fitKey={fitKey} fitPoints={fitPoints} fallback={course.center} maxZoom={maxZoom} />
        <WatchZoom />
        <InvalidateSize />
        <ReleaseHungTiles />
        <ZoomScope>
          {holes.map((item) => (
            <HoleShape key={item.hole} hole={item.hole} tee={item.tee} basket={item.basket} />
          ))}
          {children}
        </ZoomScope>
      </MapContainer>
    </div>
  )
}

function ZoomScope({ children }: { children: ReactNode }) {
  const map = useMap()
  const [zoom, setZoom] = useState(() => map.getZoom())
  useEffect(() => {
    const write = () => setZoom(map.getZoom())
    write()
    map.on('zoom', write)
    map.on('zoomend', write)
    return () => {
      map.off('zoom', write)
      map.off('zoomend', write)
    }
  }, [map])
  return <MapZoomContext.Provider value={zoom}>{children}</MapZoomContext.Provider>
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
  const zoom = useContext(MapZoomContext)
  return (
    <>
      {tee && basket ? (
        <Polyline
          positions={[
            [tee.lat, tee.lng],
            [basket.lat, basket.lng],
          ]}
          pathOptions={{ color: '#f4f7f2', weight: 1.5, opacity: 0.75, interactive: false }}
        />
      ) : null}
      {tee ? <GroundDot position={tee} groundRadiusM={TEE_RADIUS_M} fill="#79d4ff" testId="tee-dot" /> : null}
      {basket ? <GroundDot position={basket} groundRadiusM={BASKET_RADIUS_M} fill="#ff6b3d" testId="basket-dot" /> : null}
      {tee && showHoleLabel(zoom) ? <Marker position={[tee.lat, tee.lng]} icon={holeIcon(hole, labelFontPx(zoom))} interactive={false} zIndexOffset={500} /> : null}
    </>
  )
}

export function DriveMarking({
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
  const zoom = useContext(MapZoomContext)
  const position = { lat: drive.lat, lng: drive.lng }
  return (
    <>
      {tee ? (
        <Polyline
          positions={[
            [tee.lat, tee.lng],
            [drive.lat, drive.lng],
          ]}
          pathOptions={{ color, weight: 2, opacity: 0.9, interactive: false }}
        />
      ) : null}
      <GroundDot position={position} groundRadiusM={DRIVE_RADIUS_M} fill={color} testId="drive-dot" roundId={drive.roundId} onClick={onPick} />
      {labeled && showDriveFeet(zoom) ? (
        <Marker position={[drive.lat, drive.lng]} icon={feetIcon(drive.driveFt, color, labelFontPx(zoom))} interactive={false} zIndexOffset={450} />
      ) : null}
    </>
  )
}

function GroundDot({
  position,
  groundRadiusM,
  fill,
  testId,
  roundId,
  onClick,
}: {
  position: { lat: number; lng: number }
  groundRadiusM: number
  fill: string
  testId: string
  roundId?: string
  onClick?: () => void
}) {
  const zoom = useContext(MapZoomContext)
  const radius = radiusMeters(position.lat, zoom, groundRadiusM)
  const dotRef = useRef<L.Circle | null>(null)
  const hitRef = useRef<L.Circle | null>(null)
  useEffect(() => {
    const dot = dotRef.current?.getElement()
    const hit = hitRef.current?.getElement()
    const target = hit ?? dot
    if (dot) {
      dot.setAttribute('data-dot', testId)
      if (hit) dot.removeAttribute('data-testid')
    }
    if (!target) return
    target.setAttribute('data-testid', testId)
    if (roundId) target.setAttribute('data-round', roundId)
  }, [onClick, radius, roundId, testId])
  return (
    <>
      {onClick ? (
        <Circle
          ref={hitRef}
          center={[position.lat, position.lng]}
          radius={Math.max(radius * 2.2, radius)}
          bubblingMouseEvents={false}
          eventHandlers={{ click: onClick }}
          pathOptions={{ color: fill, weight: 0, opacity: 0, fillColor: fill, fillOpacity: 0 }}
        />
      ) : null}
      <Circle
        ref={dotRef}
        center={[position.lat, position.lng]}
        radius={radius}
        interactive={false}
        bubblingMouseEvents={false}
        pathOptions={{ color: '#f4f7f2', weight: 1, opacity: 0.95, fillColor: fill, fillOpacity: 0.92 }}
      />
    </>
  )
}

function holeIcon(hole: number, px: number): L.DivIcon {
  const width = Math.ceil(px * 1.4)
  return L.divIcon({
    className: 'review-icon',
    html: `<div class="review-num" data-testid="hole-pin" data-hole="${hole}" style="font-size:${px}px">${hole}</div>`,
    iconSize: [width, px + 2],
    iconAnchor: [width / 2, px + 7],
  })
}

function feetIcon(feet: number | null, color: string, px: number): L.DivIcon {
  const label = feet == null ? '' : `${feet} ft`
  const width = Math.ceil(Math.max(px * 2, label.length * px * 0.62))
  return L.divIcon({
    className: 'review-icon',
    html: `<div class="review-feet" data-testid="drive-feet" style="color:${color};font-size:${px}px">${label}</div>`,
    iconSize: [width, px + 2],
    iconAnchor: [width / 2, -2],
  })
}

function Frame({
  fitKey,
  fitPoints,
  fallback,
  maxZoom,
}: {
  fitKey: string
  fitPoints: { lat: number; lng: number }[]
  fallback: { lat: number; lng: number }
  maxZoom: number
}) {
  const map = useMap()
  const pointsRef = useRef(fitPoints)
  const fallbackRef = useRef(fallback)
  const maxZoomRef = useRef(maxZoom)
  useEffect(() => {
    pointsRef.current = fitPoints
    fallbackRef.current = fallback
    maxZoomRef.current = maxZoom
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
      map.setView([first.lat, first.lng], Math.min(19, maxZoomRef.current), { animate: false })
      return
    }
    const bounds = L.latLngBounds(points.map((point) => [point.lat, point.lng] as [number, number]))
    map.fitBounds(bounds, { animate: false, paddingTopLeft: [12, 12], paddingBottomRight: [12, ATTRIBUTION_PX], maxZoom: maxZoomRef.current })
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
