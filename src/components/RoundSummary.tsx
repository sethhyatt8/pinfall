import { useState } from 'react'
import { Link, useLocation, useParams } from 'react-router'
import { Missing } from './Chrome.tsx'
import { useStore } from '../context/store-context.ts'
import { getCourse, getHole } from '../data/courses.ts'
import { resolveBasket, resolveTee, selectionKey } from '../lib/holes.ts'
import { buildRoundFile } from '../lib/round-file.ts'
import { ROUND_SHARE_LINE, roundShareNote, shareRoundFile, type RoundShareResult } from '../lib/share-file.ts'

export function RoundSummary() {
  const { courseId = '', roundId = '' } = useParams()
  const course = getCourse(courseId)
  const { data, mergedPoints } = useStore()
  const location = useLocation()
  const arrived = location.state as { sendResult?: RoundShareResult; missingPhotos?: number } | null
  const [note, setNote] = useState<string | null>(() => shareNote(arrived?.sendResult ?? null, arrived?.missingPhotos ?? 0))
  const [saving, setSaving] = useState(false)
  const round = course ? data.rounds.find((item) => item.id === roundId && item.courseId === course.id) : undefined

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
      <button type="button" className="play-finish" data-testid="send-round" disabled={saving} onClick={() => void sendRound()}>
        {saving ? 'Sending…' : 'Send round'}
      </button>
      <p className="play-help">{ROUND_SHARE_LINE}</p>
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
