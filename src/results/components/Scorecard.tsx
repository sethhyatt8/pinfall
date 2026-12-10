import type { RoundData } from '../data'
import { calculateTotal, formatDate, formatTime, getRoundColor } from '../data'

interface ScorecardProps {
  rounds: RoundData[]
  selectedRoundIndex: number | null
  selectedHole: number | null
  onSelectRound: (index: number) => void
}

export function Scorecard({ rounds, selectedRoundIndex, selectedHole, onSelectRound }: ScorecardProps) {
  if (selectedRoundIndex !== null) {
    return <SingleRoundCard round={rounds[selectedRoundIndex]!} roundIndex={selectedRoundIndex} />
  }

  if (selectedHole !== null) {
    return <HoleAcrossRounds rounds={rounds} hole={selectedHole} onSelectRound={onSelectRound} />
  }

  return <AllRounds rounds={rounds} onSelectRound={onSelectRound} />
}

function SingleRoundCard({ round, roundIndex }: { round: RoundData; roundIndex: number }) {
  const total = calculateTotal(round)
  const color = getRoundColor(roundIndex)

  return (
    <div className="scorecard">
      <div className="scorecard-header">
        <div className="scorecard-title">
          <span className="round-swatch" style={{ background: color }} />
          <div>
            <h2>Round {roundIndex + 1}</h2>
            <p className="scorecard-meta">{formatDate(round.startedAt)}</p>
            <p className="scorecard-meta">
              {formatTime(round.startedAt)} – {formatTime(round.finishedAt)}
            </p>
          </div>
        </div>
        <div className="scorecard-total">{total}</div>
      </div>

      <div className="scorecard-holes">
        {round.holes.map((hole) => (
          <div key={hole.hole} className="scorecard-hole">
            <div className="scorecard-hole-num">{hole.hole}</div>
            <div className="scorecard-hole-strokes">{hole.strokes}</div>
            <div className="scorecard-hole-drive">{hole.drive.driveFt} ft</div>
          </div>
        ))}
      </div>
    </div>
  )
}

function HoleAcrossRounds({
  rounds,
  hole,
  onSelectRound,
}: {
  rounds: RoundData[]
  hole: number
  onSelectRound: (index: number) => void
}) {
  return (
    <div className="scorecard">
      <div className="scorecard-header">
        <h2>Hole {hole}</h2>
      </div>

      <div className="scorecard-table">
        <table>
          <thead>
            <tr>
              <th>Round</th>
              <th>Date</th>
              <th>Strokes</th>
              <th>Drive</th>
            </tr>
          </thead>
          <tbody>
            {rounds.map((round, roundIndex) => {
              const holeData = round.holes.find((h) => h.hole === hole)
              if (!holeData) return null
              const color = getRoundColor(roundIndex)
              return (
                <tr key={roundIndex} onClick={() => onSelectRound(roundIndex)} className="scorecard-row-clickable">
                  <td>
                    <span className="round-swatch" style={{ background: color }} />
                    Round {roundIndex + 1}
                  </td>
                  <td>{formatDate(round.startedAt)}</td>
                  <td>{holeData.strokes}</td>
                  <td>{holeData.drive.driveFt} ft</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}

function AllRounds({ rounds, onSelectRound }: { rounds: RoundData[]; onSelectRound: (index: number) => void }) {
  return (
    <div className="scorecard">
      <div className="scorecard-header">
        <h2>All Rounds</h2>
      </div>

      <div className="scorecard-rounds-list">
        {rounds.map((round, roundIndex) => {
          const total = calculateTotal(round)
          const color = getRoundColor(roundIndex)
          return (
            <button
              key={roundIndex}
              className="round-summary-card"
              onClick={() => onSelectRound(roundIndex)}
              type="button"
            >
              <div className="round-summary-header">
                <span className="round-swatch" style={{ background: color }} />
                <div>
                  <h3>Round {roundIndex + 1}</h3>
                  <p className="round-summary-date">{formatDate(round.startedAt)}</p>
                </div>
                <div className="round-summary-total">{total}</div>
              </div>
              <div className="round-summary-holes">
                {round.holes.map((hole) => (
                  <div key={hole.hole} className="round-summary-hole">
                    <span className="round-summary-hole-num">{hole.hole}</span>
                    <span className="round-summary-hole-strokes">{hole.strokes}</span>
                  </div>
                ))}
              </div>
            </button>
          )
        })}
      </div>
    </div>
  )
}
