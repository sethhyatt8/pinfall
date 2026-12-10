import { useEffect, useState } from 'react'
import { Link, useLocation, useParams } from 'react-router'
import { Missing } from './Chrome.tsx'
import { useStore } from '../context/store-context.ts'
import { getCourse, getHole } from '../data/courses.ts'
import { resolveBasket, resolveTee, selectionKey } from '../lib/holes.ts'
import { roundIsUploaded, subscribeUpload } from '../lib/outbox.ts'
import { buildRoundFile } from '../lib/round-file.ts'
import { roundShareNote, shareRoundFile, type RoundShareResult } from '../lib/share-file.ts'

export function RoundSummary() {
  const { courseId = '', roundId = '' } = useParams()
  const course = getCourse(courseId)
  const { data, mergedPoints } = useStore()
  const location = useLocation()
  const arrived = location.state as { uploadStatus?: 'uploaded' | 'waiting' } | null
  const [status, setStatus] = useState<'uploaded' | 'waiting' | null>(arrived?.uploadStatus ?? null)
  const [note, setNote] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const round = course ? data.rounds.find((item) => item.id === roundId && item.courseId === course.id) : undefined

  useEffect(() => {
    if (!roundId) return
    let cancel = false
    const pull = () => {
      void roundIsUploaded(roundId)
        .then((uploaded) => {
          if (cancel) return
          setStatus((current) => (uploaded || current === 'uploaded' ? 'uploaded' : 'waiting'))
        })
        .catch(() => {
          if (!cancel) setStatus((current) => current ?? 'waiting')
        })
    }
    pull()
    const stop = subscribeUpload(pull)
    return () => {
      cancel = true
      stop()
    }
  }, [roundId])

  if (!course || !round) return <Missing message="That round isn’t on this phone." />

  const total = Object.values(round.strokes).reduce((sum, value) => sum + value, 0)

  async function sendRound() {
    if (!course || !round) return
    setSaving(true)
    setNote(null)
    try {
      const built = await buildRoundFile(
        course,
        round,
        mergedPoints,
        (holeNumber) => {
          const hole = getHole(course, holeNumber)
          return hole ? resolveTee(hole, data.settings.lastTee[selectionKey(course.id, holeNumber)]).id : 'main'
        },
        (holeNumber) => {
          const hole = getHole(course, holeNumber)
          return hole ? resolveBasket(hole, data.settings.lastBasket[selectionKey(course.id, holeNumber)]) : 'A'
        },
      )
      const result = await shareRoundFile(built.file)
      setNote(shareNote(result, built.missingPhotos))
    } catch {
      setNote('The share sheet did not open. Tap Send round again.')
    }
    setSaving(false)
  }

  return (
    <main className="page play-menu">
      <Link to={`/c/${course.id}`} className="map-back">
        Course
      </Link>
      <h1 className="play-hole">Round done</h1>
      {status ? (
        <p className="upload-status" data-testid="upload-status">
          {status === 'uploaded' ? '✓ Uploaded' : 'Saved on phone, will upload when online'}
        </p>
      ) : null}
      <p className="play-distance" data-testid="round-total">
        {total}
      </p>
      <p className="play-unit">strokes</p>
      <ul className="play-holes">
        {course.holes.map((hole) => (
          <li key={hole.number}>
            Hole {hole.number}
            <strong>{round.strokes[String(hole.number)] ?? '—'}</strong>
          </li>
        ))}
      </ul>
      <Link className="play-choice" data-testid="round-map" to={`/c/${course.id}/map/${round.id}`}>
        Map
      </Link>
      <button type="button" className="play-end" data-testid="send-round" disabled={saving} onClick={() => void sendRound()}>
        {saving ? 'Sending…' : 'Send round'}
      </button>
      {note ? <p className="play-note">{note}</p> : null}
    </main>
  )
}

function shareNote(result: RoundShareResult | null, missingPhotos: number): string | null {
  const parts: string[] = []
  if (missingPhotos > 0) parts.push(`${missingPhotos} photo could not be included. The scores are in the file.`)
  const share = result ? roundShareNote(result) : null
  if (share) parts.push(share)
  return parts.length > 0 ? parts.join(' ') : null
}
