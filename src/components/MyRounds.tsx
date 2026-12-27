import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, Navigate, useParams } from 'react-router'
import { DriveMarking, ReviewMap } from './CourseMap.tsx'
import { useStore } from '../context/store-context.ts'
import { getCourse } from '../data/courses.ts'
import { useReviewHoles } from '../hooks/useReviewHoles.ts'
import { reviewColor, reviewWhen, roundStrokes, type ReviewDrive } from '../lib/review.ts'
import {
  feedHasCourse,
  fetchResults,
  hasTeeChoice,
  mergeResults,
  photosFor,
  resultDrives,
  ResultsError,
  type HolePhoto,
  type ResultRound,
} from '../lib/results.ts'
import { SIGN_IN_HOST, signInWithGoogle, signOutHere, watchToken } from '../lib/results-auth.ts'
import { cameFromSignIn, rememberReturn } from '../lib/results-return.ts'
import type { CourseSeed } from '../types.ts'

type View = { mode: 'all' } | { mode: 'round'; id: string } | { mode: 'hole'; hole: number }

const NONE: ResultRound[] = []

export default function MyRounds() {
  const { courseId = '' } = useParams()
  const course = getCourse(courseId)
  if (!course) return <Navigate to="/" replace />
  return <CourseRounds key={course.id} course={course} />
}

function CourseRounds({ course }: { course: CourseSeed }) {
  const { data } = useStore()
  const holes = useReviewHoles(course)
  const uploads = useUploads(course.id)
  const [view, setView] = useState<View>({ mode: 'all' })

  useEffect(() => {
    document.title = `My rounds · ${course.shortName} · Pinfall`
  }, [course])

  const rounds = useMemo(() => mergeResults(course.id, data.rounds, uploads.rounds), [course.id, data.rounds, uploads.rounds])
  const drivesByRound = useMemo(
    () => new Map(rounds.map((round) => [round.id, resultDrives(course, round, holes)])),
    [course, holes, rounds],
  )
  const numberOf = new Map(rounds.map((round, index) => [round.id, index]))
  const colorOf = (id: string) => reviewColor(numberOf.get(id) ?? 0)

  const round = view.mode === 'round' ? rounds.find((item) => item.id === view.id) ?? null : null
  const hole = view.mode === 'hole' ? view.hole : null
  const drives = (round ? [round] : rounds)
    .flatMap((item) => drivesByRound.get(item.id) ?? [])
    .filter((drive) => hole == null || drive.hole === hole)
  const pins = holes
    .filter((item) => hole == null || item.hole === hole)
    .flatMap((item) => [item.tee, item.basket])
    .filter((pin) => pin != null)
  const fitPoints = [...pins, ...drives.map((drive) => ({ lat: drive.lat, lng: drive.lng }))]
  const photos = photosFor(round ? [round] : rounds, hole)
  const photosRef = useRef<HTMLDivElement | null>(null)
  const latest = rounds.at(-1)
  const firstHole = course.holes[0]?.number ?? 1

  return (
    <main className="page results-page">
      <div className="results-top">
        <Link to={`/c/${course.id}`} className="map-back">
          Course
        </Link>
        {uploads.signedIn ? (
          <button type="button" className="play-text" data-testid="sign-out" onClick={() => void signOutHere()}>
            Sign out
          </button>
        ) : null}
      </div>
      <h1 className="play-course">My rounds</h1>
      <UploadStatus courseId={course.id} uploads={uploads} />
      <div className="review-modes results-modes" role="group" aria-label="Rounds view">
        <button type="button" data-testid="view-all" aria-pressed={view.mode === 'all'} onClick={() => setView({ mode: 'all' })}>
          All
        </button>
        <button
          type="button"
          data-testid="view-round"
          aria-pressed={view.mode === 'round'}
          disabled={!latest}
          onClick={() => {
            if (latest) setView({ mode: 'round', id: latest.id })
          }}
        >
          Round
        </button>
        <button
          type="button"
          data-testid="view-hole"
          aria-pressed={view.mode === 'hole'}
          onClick={() => setView({ mode: 'hole', hole: firstHole })}
        >
          Hole
        </button>
      </div>
      {view.mode === 'round' ? (
        <div className="review-pick" role="group" aria-label="Round">
          {rounds.map((item, index) => (
            <button key={item.id} type="button" aria-pressed={item.id === round?.id} onClick={() => setView({ mode: 'round', id: item.id })}>
              <span className="review-swatch" style={{ background: colorOf(item.id) }} />
              Round {index + 1}
            </button>
          ))}
        </div>
      ) : null}
      {view.mode === 'hole' ? (
        <div className="review-pick" role="group" aria-label="Hole">
          {course.holes.map((item) => (
            <button
              key={item.number}
              type="button"
              data-testid="hole-option"
              aria-pressed={item.number === hole}
              onClick={() => setView({ mode: 'hole', hole: item.number })}
            >
              {item.number}
            </button>
          ))}
        </div>
      ) : null}
      <div className="results-map">
        <ReviewMap
          course={course}
          holes={holes}
          fitKey={`${JSON.stringify(view)}:${fitPoints.map((point) => `${point.lat.toFixed(5)},${point.lng.toFixed(5)}`).join('|')}`}
          fitPoints={fitPoints}
          maxZoom={hole == null ? 18 : 20}
          pageScrolls
        >
          {drives.map((drive) => (
            <DriveMarking
              key={`${drive.roundId}-${drive.hole}`}
              drive={drive}
              tee={hasTeeChoice(course, drive.hole) ? null : holes.find((item) => item.hole === drive.hole)?.tee ?? null}
              color={colorOf(drive.roundId)}
              labeled={hole == null}
              onPick={round ? undefined : () => setView({ mode: 'round', id: drive.roundId })}
            />
          ))}
        </ReviewMap>
      </div>
      {photos.length > 0 ? (
        <button
          type="button"
          className="play-secondary"
          data-testid="see-photos"
          onClick={() => photosRef.current?.scrollIntoView({ behavior: 'smooth' })}
        >
          {photos.length === 1 ? 'See 1 photo' : `See ${photos.length} photos`}
        </button>
      ) : null}
      {round ? (
        <RoundCard
          course={course}
          round={round}
          title={`Round ${(numberOf.get(round.id) ?? 0) + 1}`}
          drives={drivesByRound.get(round.id) ?? []}
          onHole={(number) => setView({ mode: 'hole', hole: number })}
        />
      ) : (
        <section className="results-list" data-testid="round-list">
          <h2>{hole == null ? 'All rounds' : `Hole ${hole}`}</h2>
          {rounds.length === 0 ? <p className="play-help">No finished rounds yet.</p> : null}
          {rounds.map((item, index) => {
            const feet = drivesByRound.get(item.id)?.find((drive) => drive.hole === hole)?.driveFt
            return (
              <button key={item.id} type="button" data-testid="round-row" onClick={() => setView({ mode: 'round', id: item.id })}>
                <span className="review-swatch" style={{ background: colorOf(item.id) }} />
                <span className="results-when">
                  Round {index + 1}
                  <small>{reviewWhen(item.startedAt)}</small>
                </span>
                {item.photos.length > 0 && hole == null ? <small>{item.photos.length} 📷</small> : null}
                {hole == null ? null : <small>{feet == null ? '—' : `${feet} ft`}</small>}
                <strong>{hole == null ? roundStrokes(item) : item.strokes[String(hole)] ?? '—'}</strong>
                {hole == null ? (
                  <span className="results-strip">
                    {course.holes.map((entry) => (
                      <span key={entry.number}>
                        <small>{entry.number}</small>
                        {item.strokes[String(entry.number)] ?? '—'}
                      </span>
                    ))}
                  </span>
                ) : null}
              </button>
            )
          })}
        </section>
      )}
      <div ref={photosRef}>
        {photos.length > 0 ? (
          <Photos key={JSON.stringify(view)} photos={photos} />
        ) : uploads.signedIn && !uploads.loading && !uploads.error && feedHasCourse(course.id) ? (
          <p className="play-help" data-testid="no-photos">
            No uploaded photos {round ? 'for this round' : hole == null ? 'yet' : 'on this hole'}.
          </p>
        ) : null}
      </div>
      <CourseChart course={course} hole={hole} />
    </main>
  )
}

interface Uploads {
  /** null until the saved sign-in has been read. */
  signedIn: boolean | null
  /** Signed in earlier on this page, then signed out. */
  signedOut: boolean
  rounds: ResultRound[]
  loading: boolean
  error: string | null
}

function useUploads(courseId: string): Uploads {
  // undefined: not read yet. null: signed out.
  const [token, setToken] = useState<string | null | undefined>(undefined)
  const [rounds, setRounds] = useState<ResultRound[]>(NONE)
  const [settledToken, setSettledToken] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [hadToken, setHadToken] = useState(false)
  const available = feedHasCourse(courseId)

  useEffect(
    () =>
      watchToken((next) => {
        setToken(next)
        if (next) setHadToken(true)
      }),
    [],
  )

  useEffect(() => {
    if (!available || !token) return
    let cancel = false
    fetchResults(token, courseId)
      .then((loaded) => {
        if (cancel) return
        setRounds(loaded)
        setError(null)
      })
      .catch((reason: unknown) => {
        if (cancel) return
        const status = reason instanceof ResultsError ? reason.status : null
        if (status === 401 || status === 403) {
          setError(status === 403 ? 'That Google account can’t see these rounds.' : 'Your sign-in ran out. Sign in again.')
          void signOutHere()
          return
        }
        setError(reason instanceof Error ? reason.message : 'Could not load your uploaded rounds.')
      })
      .finally(() => {
        if (!cancel) setSettledToken(token)
      })
    return () => {
      cancel = true
    }
  }, [available, courseId, token])

  const loading = available && !!token && settledToken !== token
  return { signedIn: token === undefined ? null : token !== null, signedOut: hadToken && token === null, rounds: token ? rounds : NONE, loading, error: loading ? null : error }
}

function UploadStatus({ courseId, uploads }: { courseId: string; uploads: Uploads }) {
  const [failed, setFailed] = useState(false)
  if (!feedHasCourse(courseId)) return <p className="play-help">Showing the rounds on this phone.</p>
  return (
    <>
      {uploads.error ? (
        <p className="play-note" data-testid="results-error">
          {uploads.error}
        </p>
      ) : null}
      {uploads.loading ? <p className="play-help">Loading your uploaded rounds…</p> : null}
      {uploads.signedIn === false ? (
        <>
          {cameFromSignIn() && !uploads.error && !uploads.signedOut ? (
            <p className="play-note" data-testid="sign-in-unfinished">
              The sign-in didn’t finish. Tap Continue with Google to try again.
            </p>
          ) : null}
          <p className="play-help">Showing the rounds on this phone. Sign in to add every uploaded round and its photos.</p>
          <button
            type="button"
            className="play-secondary"
            data-testid="google-sign-in"
            onClick={() => {
              setFailed(false)
              rememberReturn(courseId)
              signInWithGoogle(window.location.origin + import.meta.env.BASE_URL).catch(() => setFailed(true))
            }}
          >
            Continue with Google
          </button>
          <p className="play-help" data-testid="sign-in-help">
            Google’s page may name a jumbled address, {SIGN_IN_HOST}. That is Pinfall’s sign-in service, so it’s expected. Pick your
            account and you come back here. Pinfall never sees your Google password.
          </p>
          {failed ? <p className="play-note">Google sign-in did not open. Check the connection and try again.</p> : null}
        </>
      ) : null}
    </>
  )
}

function RoundCard({
  course,
  round,
  title,
  drives,
  onHole,
}: {
  course: CourseSeed
  round: ResultRound
  title: string
  drives: readonly ReviewDrive[]
  onHole: (hole: number) => void
}) {
  return (
    <section className="results-list" data-testid="round-card">
      <h2>
        {title}
        <strong data-testid="round-strokes">{roundStrokes(round)}</strong>
      </h2>
      <p className="play-help">{reviewWhen(round.startedAt)}</p>
      <div className="results-holes">
        {course.holes.map((item) => {
          const feet = drives.find((drive) => drive.hole === item.number)?.driveFt
          return (
            <button key={item.number} type="button" aria-label={`Hole ${item.number}`} onClick={() => onHole(item.number)}>
              <small>{item.number}</small>
              <strong>{round.strokes[String(item.number)] ?? '—'}</strong>
              <small>{feet == null ? '—' : `${feet} ft`}</small>
            </button>
          )
        })}
      </div>
    </section>
  )
}

function Photos({ photos }: { photos: readonly HolePhoto[] }) {
  const [index, setIndex] = useState(0)
  const [failedUrl, setFailedUrl] = useState<string | null>(null)
  const photo = photos[Math.min(index, photos.length - 1)]
  if (!photo) return null
  const at = photos.indexOf(photo)
  const step = (by: number) => setIndex((at + by + photos.length) % photos.length)
  const label = `Hole ${photo.hole}, ${reviewWhen(photo.startedAt)}`
  return (
    <section className="results-photos" data-testid="slideshow">
      <h2>Photos</h2>
      {photo.video ? (
        <video key={photo.url} src={photo.url} aria-label={label} controls playsInline preload="metadata" onError={() => setFailedUrl(photo.url)} />
      ) : (
        <img key={photo.url} src={photo.url} alt={label} decoding="async" onError={() => setFailedUrl(photo.url)} />
      )}
      {failedUrl === photo.url ? <p className="play-note">This photo didn’t load. Close Pinfall and open it again.</p> : null}
      <div>
        <button type="button" aria-label="Previous photo" disabled={photos.length < 2} onClick={() => step(-1)}>
          ◀
        </button>
        <p data-testid="photo-count">
          Hole {photo.hole} · {reviewWhen(photo.startedAt)}
          <br />
          {at + 1} / {photos.length}
        </p>
        <button type="button" aria-label="Next photo" disabled={photos.length < 2} onClick={() => step(1)}>
          ▶
        </button>
      </div>
    </section>
  )
}

/** Listed lengths and pars. Courses without a chart show nothing. */
function CourseChart({ course, hole }: { course: CourseSeed; hole: number | null }) {
  const rows = course.holes
    .filter((item) => hole == null || item.number === hole)
    .flatMap((item) =>
      item.tees.map((tee) => ({
        key: `${item.number}-${tee.id}`,
        hole: item.number,
        tee: tee.label,
        baskets: item.baskets.flatMap((basket) => (tee.lengthFt[basket] ? [`${basket} ${tee.lengthFt[basket]} ft`] : [])),
        par: tee.par.A ?? null,
      })),
    )
    .filter((row) => row.baskets.length > 0)
  if (rows.length === 0) return null
  return (
    <details className="results-chart" open={hole != null}>
      <summary>Tees and baskets</summary>
      <table>
        <thead>
          <tr>
            <th>Hole</th>
            <th>Tee</th>
            <th>Basket</th>
            <th>Par</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.key}>
              <td>{row.hole}</td>
              <td>{row.tee}</td>
              <td>{row.baskets.join(' · ')}</td>
              <td>{row.par ?? '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  )
}
