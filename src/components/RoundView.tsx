import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router'
import { Missing } from './Chrome.tsx'
import { useStore } from '../context/store-context.ts'
import { getCourse, getHole } from '../data/courses.ts'
import { useGeolocation } from '../hooks/useGeolocation.ts'
import { formatAccuracy } from '../lib/geo.ts'
import { defaultTee, resolveBasket, resolveTee, selectionKey } from '../lib/holes.ts'
import { locationHelpText } from '../lib/location.ts'
import { mediaErrorText, saveMedia } from '../lib/media.ts'
import { usablePinAccuracy } from '../lib/pin.ts'
import { createId } from '../lib/persist.ts'
import { ageLabel, arrivedAtTee, driveFeet, liveFeet, playPin } from '../lib/play.ts'
import { uploadFinishedRound } from '../lib/outbox.ts'
import { activeRound } from '../lib/scoring.ts'

export function RoundView() {
  const { courseId = '', hole: holeParam = '' } = useParams()
  const course = getCourse(courseId)
  const hole = course ? getHole(course, Number(holeParam)) : undefined
  const { data, mergedPoints, pinsReady, rememberHole, setStrokes, setRoundHole, setWalkingTo, setDrive, addAttachment, removeAttachment, addPinReading, finishRound } =
    useStore()
  const geo = useGeolocation(true)
  const navigate = useNavigate()
  const location = useLocation()
  const [now, setNow] = useState(() => Date.now())
  const [marking, setMarking] = useState(false)
  const [markError, setMarkError] = useState<string | null>(null)
  const [mediaError, setMediaError] = useState<string | null>(null)
  const [spotNote, setSpotNote] = useState<{ hole: number; target: 'tee' | 'basket'; text: string } | null>(null)
  const [savingSpot, setSavingSpot] = useState<'tee' | 'basket' | null>(null)
  const [confirmEnd, setConfirmEnd] = useState<number | null>(null)
  const [ending, setEnding] = useState(false)
  const [arrivedHole, setArrivedHole] = useState<number | null>(null)
  const [skippedHole, setSkippedHole] = useState<number | null>(null)

  const tee = hole ? resolveTee(hole, data.settings.lastTee[selectionKey(course?.id ?? '', hole.number)]) : undefined
  const basketId = hole ? resolveBasket(hole, data.settings.lastBasket[selectionKey(course?.id ?? '', hole.number)]) : 'A'

  useEffect(() => {
    if (course && hole && tee) rememberHole(course.id, hole.number, tee.id, basketId)
  }, [rememberHole, course, hole, tee, basketId])

  useEffect(() => {
    if (course && hole) setRoundHole(course.id, hole.number)
  }, [course, hole, setRoundHole])

  useEffect(() => {
    if (course && hole) document.title = `Hole ${hole.number} · ${course.shortName} · Pinfall`
  }, [course, hole])

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(id)
  }, [])

  const round = course ? activeRound(data.rounds, course.id) : undefined
  const routeWalk = Boolean(
    location.state && typeof location.state === 'object' && (location.state as { toTee?: boolean }).toTee,
  )
  const wantsWalk = Boolean(hole && (round?.walkingTo === hole.number || routeWalk))
  const teePin = course && hole && tee && pinsReady ? playPin(mergedPoints, course.id, hole.number, 'tee', tee.id) : null
  const teeLat = teePin?.lat
  const teeLng = teePin?.lng
  const gpsOnTee = Boolean(
    wantsWalk &&
      hole &&
      geo.fix &&
      teeLat != null &&
      teeLng != null &&
      arrivedAtTee(geo.fix, { lat: teeLat, lng: teeLng }, geo.fix.accuracyM),
  )
  if (gpsOnTee && hole && arrivedHole !== hole.number) setArrivedHole(hole.number)
  const onTee = hole != null && (arrivedHole === hole.number || gpsOnTee)
  const walking = Boolean(wantsWalk && !onTee && skippedHole !== hole?.number)

  useEffect(() => {
    if (!onTee || !course || round?.walkingTo == null) return
    setWalkingTo(course.id, null)
  }, [onTee, course, round?.walkingTo, setWalkingTo])

  if (!course || !hole || !tee) return <Missing message="That hole isn’t on this course." />

  const strokes = round?.strokes[String(hole.number)]
  const drive = round?.drives?.[String(hole.number)]
  const photos = (round?.attachments ?? []).filter((item) => item.hole === hole.number)
  const basket = pinsReady ? playPin(mergedPoints, course.id, hole.number, 'basket', basketId) : null
  const target = walking ? teePin : basket
  // Whole feet from the latest GPS fix. The basket number is left raw on purpose.
  const feet = pinsReady && geo.fix && target ? liveFeet(geo.fix, target) : null
  const driveResult = driveFeet(mergedPoints, course.id, hole.number, tee.id, basketId, drive)
  const holeIndex = course.holes.findIndex((item) => item.number === hole.number)
  const next = holeIndex >= 0 && holeIndex < course.holes.length - 1 ? course.holes[holeIndex + 1] : undefined
  const primaryTee = defaultTee(hole)
  const teeChoices = [primaryTee, ...hole.tees.filter((item) => item.id !== primaryTee.id)]
  const basketLabel = hole.baskets.length > 1 ? `Basket ${hole.baskets.indexOf(basketId) + 1}` : 'basket'

  const status: string[] = []
  if (!pinsReady) status.push('Checking saved pins…')
  else if (walking && !teePin) status.push('No saved tee')
  else if (!walking && !basket) status.push('No saved basket')
  if (geo.issue === 'denied' || geo.issue === 'unavailable') status.push('No location')
  else if (geo.issue === 'unsupported') status.push('No GPS')
  else if (!geo.fix) status.push('Waiting for GPS')
  else if (feet != null) {
    const accuracy = geo.fix.accuracyM > 0 ? `${formatAccuracy(geo.fix.accuracyM, 'ft')} · ` : ''
    status.push(`${accuracy}${ageLabel(geo.fix.timestamp ?? now, now)}`)
  }

  async function saveSpot(target: 'tee' | 'basket') {
    if (!course || !hole || !tee) return
    setSavingSpot(target)
    setSpotNote(null)
    try {
      const reading = geo.fix ?? (await readOnce())
      const accuracy = Number.isFinite(reading.accuracyM) && reading.accuracyM >= 0 ? reading.accuracyM : 0
      addPinReading({
        courseId: course.id,
        hole: hole.number,
        target,
        variant: target === 'tee' ? tee.id : basketId,
        lat: reading.lat,
        lng: reading.lng,
        accuracyM: accuracy,
        timestamp: reading.timestamp || Date.now(),
      })
      if (!usablePinAccuracy(accuracy)) {
        setSpotNote({ hole: hole.number, target, text: 'Accuracy over 15 m. Not used.' })
        return
      }
      const count = (target === 'tee' ? (teePin?.count ?? 0) : (basket?.count ?? 0)) + 1
      setSpotNote({ hole: hole.number, target, text: `✓ Saved · ${count === 1 ? '1 reading' : `${count} readings`}` })
    } catch (error) {
      const code = error && typeof error === 'object' && 'code' in error ? Number(error.code) : 0
      setSpotNote({
        hole: hole.number,
        target,
        text: code === 1 ? locationHelpText('denied') : 'No location. Stand in the open and tap again.',
      })
    } finally {
      setSavingSpot(null)
    }
  }

  const spotForHole = spotNote && hole && spotNote.hole === hole.number ? spotNote : null

  function spotLine(target: 'tee' | 'basket', count: number): string {
    if (spotForHole?.target === target) return spotForHole.text
    if (count === 0) return 'No readings'
    return count === 1 ? '1 reading' : `${count} readings`
  }

  async function markDrive() {
    setMarking(true)
    setMarkError(null)
    try {
      const reading = geo.fix ?? (await readOnce())
      if (!Number.isFinite(reading.lat) || !Number.isFinite(reading.lng)) {
        setMarkError('No location. Stand in the open and mark again.')
        return
      }
      const accuracy = Number.isFinite(reading.accuracyM) && reading.accuracyM >= 0 ? reading.accuracyM : 0
      setDrive(course!.id, hole!.number, {
        lat: reading.lat,
        lng: reading.lng,
        accuracyM: accuracy,
        timestamp: reading.timestamp || Date.now(),
      })
      leaveWalk()
    } catch (error) {
      const code = error && typeof error === 'object' && 'code' in error ? Number(error.code) : 0
      setMarkError(code === 1 ? locationHelpText('denied') : 'No location. Stand in the open and mark again.')
    } finally {
      setMarking(false)
    }
  }

  async function addFile(file: File | undefined) {
    if (!file || !course || !hole) return
    setMediaError(null)
    const id = createId()
    const saved = await saveMedia(id, file)
    if (!saved.ok) {
      setMediaError(mediaErrorText(saved.reason))
      return
    }
    addAttachment(course.id, {
      id,
      hole: hole.number,
      name: file.name || 'photo',
      mime: file.type || 'application/octet-stream',
      size: file.size,
      createdAt: Date.now(),
    })
  }

  /** Ends the walk to this tee without storing a tee reading. */
  function leaveWalk() {
    if (!course || !hole || !walking) return
    setSkippedHole(hole.number)
    setWalkingTo(course.id, null)
  }

  function tapTee() {
    if (!course || !hole) return
    if (walking) {
      setArrivedHole(hole.number)
      setWalkingTo(course.id, null)
    }
    void saveSpot('tee')
  }

  function changeStrokes(strokes: number | null) {
    if (!course || !hole) return
    leaveWalk()
    setStrokes(course.id, hole.number, strokes)
  }

  async function finishHole() {
    if (!strokes || !round || !course || !tee) return
    if (next) {
      setWalkingTo(course.id, next.number)
      setRoundHole(course.id, next.number)
      navigate(`/c/${course.id}/round/${next.number}`, { state: { toTee: true } })
      return
    }
    await closeAndSend(round)
  }

  async function endRound() {
    if (!round || !course || !tee || ending) return
    setEnding(true)
    await closeAndSend(round)
  }

  async function closeAndSend(current: NonNullable<typeof round>) {
    if (!course || !tee) return
    const finishedAt = Date.now()
    const finished = { ...current, finishedAt, pinReadings: current.pinReadings ?? [] }
    finishRound(course.id, finishedAt)
    let uploadStatus: 'uploaded' | 'waiting' = 'waiting'
    try {
      uploadStatus = await uploadFinishedRound(finished, data)
    } catch {
      uploadStatus = 'waiting'
    }
    navigate(`/c/${course.id}/rounds/${current.id}`, { state: { uploadStatus } })
  }

  return (
    <main className="page play-mode">
      <Link to={`/c/${course.id}`} className="map-back">
        Course
      </Link>
      <h1 className="play-hole">HOLE {hole.number}</h1>
      <p className="play-of">of {course.holes.length}</p>
      {hole.tees.length > 1 ? (
        <div className="map-toggle" role="radiogroup" aria-label="Tee">
          {teeChoices.map((item, index) => (
            <button
              key={item.id}
              type="button"
              role="radio"
              aria-checked={item.id === tee.id}
              onClick={() => rememberHole(course.id, hole.number, item.id, basketId)}
            >
              {index === 0 ? 'Main tee' : 'Alternate tee'}
            </button>
          ))}
        </div>
      ) : null}
      {hole.baskets.length > 1 ? (
        <div className="map-toggle" role="radiogroup" aria-label="Basket">
          {hole.baskets.map((id, index) => (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={id === basketId}
              onClick={() => rememberHole(course.id, hole.number, tee.id, id)}
            >
              {index === 0 ? 'Basket 1' : 'Basket 2'}
            </button>
          ))}
        </div>
      ) : null}
      {onTee ? (
        <p className="play-target" data-testid="on-tee">
          On tee
        </p>
      ) : null}
      <p className="play-distance" data-testid="live-distance">
        {feet == null ? '—' : feet}
      </p>
      <p className="play-unit" data-testid="distance-label">
        {walking ? `To hole ${hole.number} tee` : feet == null ? status.join(' · ') : `ft to ${basketLabel}`}
      </p>
      {(walking || feet != null) && status.length > 0 ? <p className="play-fresh">{status.join(' · ')}</p> : null}
      {geo.issue === 'denied' || geo.issue === 'unavailable' ? (
        <p className="play-help">{locationHelpText(geo.issue)}</p>
      ) : null}
      {walking ? (
        <button type="button" className="play-text" data-testid="show-basket" onClick={leaveWalk}>
          Show distance to {basketLabel}
        </button>
      ) : null}
      <button type="button" className="play-go" data-testid="at-tee" disabled={savingSpot !== null} onClick={tapTee}>
        {savingSpot === 'tee' ? 'Reading GPS…' : "I'm at the tee"}
      </button>
      <p className={`play-pin-count${spotForHole?.target === 'tee' && spotForHole.text.startsWith('✓') ? ' saved' : ''}`} data-testid="tee-readings">
        {spotLine('tee', teePin?.count ?? 0)}
      </p>
      <button type="button" className="play-go basket" data-testid="at-basket" disabled={savingSpot !== null} onClick={() => void saveSpot('basket')}>
        {savingSpot === 'basket' ? 'Reading GPS…' : "I'm at the basket"}
      </button>
      <p className={`play-pin-count${spotForHole?.target === 'basket' && spotForHole.text.startsWith('✓') ? ' saved' : ''}`} data-testid="basket-readings">
        {spotLine('basket', basket?.count ?? 0)}
      </p>
      <p className="play-help">Tee and basket taps are optional. Tap one only when you’re standing there.</p>
      <button type="button" className="play-go" data-testid="mark-drive" disabled={marking} onClick={() => void markDrive()}>
        {marking ? 'Reading GPS…' : drive ? 'Mark again' : 'Mark drive landing'}
      </button>
      {drive ? (
        <p className="play-drive" data-testid="drive-result">
          {driveResult.driveFt == null ? 'No saved tee' : `Drive ${driveResult.driveFt} ft`}
          {driveResult.remainingFt == null ? '' : ` · ${driveResult.remainingFt} ft left`}
        </p>
      ) : null}
      {markError ? <p className="play-help">{markError}</p> : null}
      <div className="play-score">
        <button type="button" aria-label="Fewer strokes" onClick={() => changeStrokes(strokes == null || strokes <= 1 ? null : strokes - 1)}>
          −
        </button>
        <p data-testid="strokes">{strokes ?? '—'}</p>
        <button type="button" aria-label="More strokes" onClick={() => changeStrokes((strokes ?? 0) + 1)}>
          +
        </button>
      </div>
      <p className="play-score-label">strokes</p>
      <button type="button" className="play-finish" data-testid="finish-hole" disabled={!strokes} onClick={finishHole}>
        Finish hole
      </button>
      <label className="play-photo">
        Add photo or video
        <input
          type="file"
          accept="image/*,video/*"
          data-testid="add-photo"
          onChange={(event) => {
            const file = event.target.files?.[0]
            event.target.value = ''
            void addFile(file)
          }}
        />
      </label>
      {photos.map((photo) => (
        <p key={photo.id} className="play-file" data-testid="attachment">
          <span>{photo.name}</span>
          <button type="button" onClick={() => removeAttachment(course.id, photo.id)}>
            Remove
          </button>
        </p>
      ))}
      {mediaError ? <p className="play-help">{mediaError}</p> : null}
      {confirmEnd !== hole.number ? (
        <button type="button" className="play-end" data-testid="end-round" onClick={() => setConfirmEnd(hole.number)}>
          End round
        </button>
      ) : (
        <div className="play-confirm">
          <p>End this round? The holes you played are saved.</p>
          <button type="button" className="play-secondary" data-testid="confirm-end-round" disabled={ending} onClick={() => void endRound()}>
            {ending ? 'Saving…' : 'End round'}
          </button>
          <button type="button" className="play-secondary" data-testid="keep-playing" disabled={ending} onClick={() => setConfirmEnd(null)}>
            Keep playing
          </button>
        </div>
      )}
    </main>
  )
}

function readOnce(): Promise<{ lat: number; lng: number; accuracyM: number; timestamp: number }> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error('unsupported'))
      return
    }
    const timer = window.setTimeout(() => reject(new Error('timeout')), 8000)
    navigator.geolocation.getCurrentPosition(
      (position) => {
        window.clearTimeout(timer)
        const accuracy = position.coords.accuracy
        resolve({
          lat: position.coords.latitude,
          lng: position.coords.longitude,
          accuracyM: Number.isFinite(accuracy) && accuracy >= 0 ? accuracy : 0,
          timestamp: position.timestamp || Date.now(),
        })
      },
      (error) => {
        window.clearTimeout(timer)
        reject(error)
      },
      { enableHighAccuracy: true, maximumAge: 1000, timeout: 8000 },
    )
  })
}
