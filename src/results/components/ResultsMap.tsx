import { useEffect, useMemo, useRef, useState } from 'react'
import { Circle, MapContainer, Marker, Polyline, TileLayer, useMap } from 'react-leaflet'
import L from 'leaflet'
import type { TileEvent } from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { ESRI_ATTRIBUTION, ESRI_TILES } from '../../lib/tiles'
import type { PinData, RoundData } from '../data'

const TEE_RADIUS_M = 2.4
const BASKET_RADIUS_M = 1.8
const DRIVE_RADIUS_M = 2.2
const MAX_ZOOM = 19 // Cap zoom where Esri imagery looks OK

interface ResultsMapProps {
  center: { lat: number; lng: number }
  pins: PinData[]
  rounds: RoundData[]
  selectedRoundIndex: number | null
  selectedHole: number | null
  onDriveClick?: (roundIndex: number, hole: number) => void
}

export function ResultsMap({ center, pins, rounds, selectedRoundIndex, selectedHole, onDriveClick }: ResultsMapProps) {
  const [online, setOnline] = useState(() => navigator.onLine)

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

  const tees = useMemo(() => pins.filter((p) => p.target === 'tee'), [pins])
  const baskets = useMemo(() => pins.filter((p) => p.target === 'basket'), [pins])

  const fitPoints = useMemo(() => {
    const points: { lat: number; lng: number }[] = []

    if (selectedHole !== null) {
      const tee = tees.find((p) => p.hole === selectedHole)
      const basket = baskets.find((p) => p.hole === selectedHole)
      if (tee) points.push(tee)
      if (basket) points.push(basket)
      rounds.forEach((round) => {
        const hole = round.holes.find((h) => h.hole === selectedHole)
        if (hole) points.push({ lat: hole.drive.lat, lng: hole.drive.lng })
      })
    } else if (selectedRoundIndex !== null) {
      const round = rounds[selectedRoundIndex]
      if (round) {
        round.holes.forEach((hole) => {
          points.push({ lat: hole.drive.lat, lng: hole.drive.lng })
        })
      }
    } else {
      pins.forEach((pin) => points.push(pin))
    }

    return points.length > 0 ? points : [center]
  }, [selectedHole, selectedRoundIndex, rounds, pins, tees, baskets, center])

  const fitKey = `${selectedRoundIndex ?? 'all'}:${selectedHole ?? 'all'}`
  const maxZoom = selectedHole !== null ? MAX_ZOOM : 18

  return (
    <div className="results-map-container">
      {!online && (
        <div className="results-map-offline">
          <p>No satellite photo. The map needs a connection.</p>
        </div>
      )}
      <MapContainer
        center={[center.lat, center.lng]}
        zoom={17}
        maxZoom={MAX_ZOOM}
        zoomSnap={0.25}
        className="results-map"
        zoomControl
        attributionControl
      >
        {online && <TileLayer url={ESRI_TILES} attribution={ESRI_ATTRIBUTION} maxZoom={MAX_ZOOM} maxNativeZoom={19} />}
        <Frame fitKey={fitKey} fitPoints={fitPoints} fallback={center} maxZoom={maxZoom} />
        <InvalidateSize />
        <ReleaseHungTiles />

        {/* Draw holes */}
        {tees.map((tee) => {
          const basket = baskets.find((b) => b.hole === tee.hole)
          return (
            <HoleLayer
              key={tee.hole}
              hole={tee.hole}
              tee={tee}
              basket={basket || null}
              dimmed={selectedHole !== null && selectedHole !== tee.hole}
            />
          )
        })}

        {/* Draw drives */}
        {selectedRoundIndex !== null
          ? // Single round view
            rounds[selectedRoundIndex]?.holes.map((hole) => {
              const tee = tees.find((t) => t.hole === hole.hole)
              return (
                <DriveLayer
                  key={`${selectedRoundIndex}-${hole.hole}`}
                  drive={hole.drive}
                  tee={tee || null}
                  color={getRoundColor(selectedRoundIndex)}
                  labeled
                />
              )
            })
          : selectedHole !== null
            ? // Single hole across rounds
              rounds.map((round, roundIndex) => {
                const hole = round.holes.find((h) => h.hole === selectedHole)
                if (!hole) return null
                const tee = tees.find((t) => t.hole === selectedHole)
                return (
                  <DriveLayer
                    key={`${roundIndex}-${hole.hole}`}
                    drive={hole.drive}
                    tee={tee || null}
                    color={getRoundColor(roundIndex)}
                    labeled={false}
                    onClick={() => onDriveClick?.(roundIndex, hole.hole)}
                  />
                )
              })
            : // All rounds view
              rounds.map((round, roundIndex) =>
                round.holes.map((hole) => {
                  const tee = tees.find((t) => t.hole === hole.hole)
                  return (
                    <DriveLayer
                      key={`${roundIndex}-${hole.hole}`}
                      drive={hole.drive}
                      tee={tee || null}
                      color={getRoundColor(roundIndex)}
                      labeled
                    />
                  )
                }),
              )}
      </MapContainer>
    </div>
  )
}

function getRoundColor(index: number): string {
  const colors = ['#d6f25c', '#79d4ff', '#ff6b3d', '#5dffa8', '#ffc14d', '#ff6b81']
  return colors[index % colors.length]
}

function HoleLayer({
  hole,
  tee,
  basket,
  dimmed,
}: {
  hole: number
  tee: PinData
  basket: PinData | null
  dimmed: boolean
}) {
  const opacity = dimmed ? 0.3 : 0.75
  return (
    <>
      {tee && basket && (
        <Polyline
          positions={[
            [tee.lat, tee.lng],
            [basket.lat, basket.lng],
          ]}
          pathOptions={{ color: '#f4f7f2', weight: 1.5, opacity, interactive: false }}
        />
      )}
      <Circle
        center={[tee.lat, tee.lng]}
        radius={TEE_RADIUS_M}
        pathOptions={{ color: '#79d4ff', weight: 1, opacity, fillColor: '#79d4ff', fillOpacity: dimmed ? 0.2 : 0.4 }}
      />
      {basket && (
        <Circle
          center={[basket.lat, basket.lng]}
          radius={BASKET_RADIUS_M}
          pathOptions={{
            color: '#ff6b3d',
            weight: 1,
            opacity,
            fillColor: '#ff6b3d',
            fillOpacity: dimmed ? 0.2 : 0.4,
          }}
        />
      )}
      {!dimmed && (
        <Marker position={[tee.lat, tee.lng]} icon={holeIcon(hole)} interactive={false} zIndexOffset={500} />
      )}
    </>
  )
}

function DriveLayer({
  drive,
  tee,
  color,
  labeled,
  onClick,
}: {
  drive: { lat: number; lng: number; driveFt: number }
  tee: PinData | null
  color: string
  labeled: boolean
  onClick?: () => void
}) {
  return (
    <>
      {tee && (
        <Polyline
          positions={[
            [tee.lat, tee.lng],
            [drive.lat, drive.lng],
          ]}
          pathOptions={{ color, weight: 2, opacity: 0.9, interactive: false }}
        />
      )}
      <Circle
        center={[drive.lat, drive.lng]}
        radius={DRIVE_RADIUS_M}
        pathOptions={{ color: '#f4f7f2', weight: 1, fillColor: color, fillOpacity: 0.92 }}
        eventHandlers={onClick ? { click: onClick } : undefined}
      />
      {labeled && (
        <Marker
          position={[drive.lat, drive.lng]}
          icon={feetIcon(drive.driveFt, color)}
          interactive={false}
          zIndexOffset={450}
        />
      )}
    </>
  )
}

function holeIcon(hole: number): L.DivIcon {
  const px = 14
  const width = Math.ceil(px * 1.4)
  return L.divIcon({
    className: 'results-icon',
    html: `<div style="font-size:${px}px;font-family:var(--font-mono);font-weight:600;color:#f4f7f2;text-align:center;">${hole}</div>`,
    iconSize: [width, px + 2],
    iconAnchor: [width / 2, px + 7],
  })
}

function feetIcon(feet: number, color: string): L.DivIcon {
  const px = 12
  const label = `${feet} ft`
  const width = Math.ceil(Math.max(px * 2, label.length * px * 0.62))
  return L.divIcon({
    className: 'results-icon',
    html: `<div style="font-size:${px}px;font-family:var(--font-mono);font-weight:500;color:${color};text-align:center;">${label}</div>`,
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

    if (points.length === 1) {
      const first = points[0]
      if (first) {
        map.setView([first.lat, first.lng], Math.min(MAX_ZOOM, maxZoomRef.current), { animate: false })
        return
      }
    }

    const bounds = L.latLngBounds(points.map((point) => [point.lat, point.lng] as [number, number]))
    map.fitBounds(bounds, { animate: false, padding: [24, 24], maxZoom: maxZoomRef.current })
  }, [fitKey, map])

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
