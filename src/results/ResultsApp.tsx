import { useEffect, useState } from 'react'
import { loadPins, loadRounds, PLAYER, type PinData, type RoundData } from './data'
import { ResultsMap } from './components/ResultsMap'
import { Scorecard } from './components/Scorecard'
import { PhotoSlideshow } from './components/PhotoSlideshow'
import { DroneSlot } from './components/DroneSlot'
import './results.css'

type ViewMode = 'all' | 'round' | 'hole'

export function ResultsApp() {
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [rounds, setRounds] = useState<RoundData[]>([])
  const [pins, setPins] = useState<PinData[]>([])
  const [viewMode, setViewMode] = useState<ViewMode>('all')
  const [selectedRoundIndex, setSelectedRoundIndex] = useState<number | null>(null)
  const [selectedHole, setSelectedHole] = useState<number | null>(null)

  useEffect(() => {
    document.title = `My Rounds · ${PLAYER.courseName}`

    Promise.all([loadRounds(), loadPins()])
      .then(([roundsData, pinsData]) => {
        setRounds(roundsData)
        setPins(pinsData)
        setLoading(false)
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : 'Failed to load data')
        setLoading(false)
      })
  }, [])

  const handleViewAll = () => {
    setViewMode('all')
    setSelectedRoundIndex(null)
    setSelectedHole(null)
  }

  const handleViewRound = (index: number) => {
    setViewMode('round')
    setSelectedRoundIndex(index)
    setSelectedHole(null)
  }

  const handleViewHole = (hole: number) => {
    setViewMode('hole')
    setSelectedHole(hole)
    setSelectedRoundIndex(null)
  }

  const handleDriveClick = (roundIndex: number) => {
    handleViewRound(roundIndex)
  }

  if (loading) {
    return (
      <div className="results-loading">
        <p>Loading rounds...</p>
      </div>
    )
  }

  if (error) {
    return (
      <div className="results-error">
        <p>Error: {error}</p>
      </div>
    )
  }

  const holeNumbers = rounds[0]?.holes.map((h) => h.hole) ?? []

  return (
    <div className="results-app">
      <header className="results-header">
        <h1>My Rounds</h1>
        <p className="results-subtitle">{PLAYER.courseName}</p>
      </header>

      <div className="results-controls">
        <div className="results-view-modes">
          <button
            type="button"
            className={`view-mode-btn ${viewMode === 'all' ? 'active' : ''}`}
            onClick={handleViewAll}
          >
            All Rounds
          </button>
          <button
            type="button"
            className={`view-mode-btn ${viewMode === 'round' ? 'active' : ''}`}
            onClick={() => selectedRoundIndex !== null && handleViewRound(selectedRoundIndex)}
            disabled={selectedRoundIndex === null && viewMode !== 'round'}
          >
            Single Round
          </button>
          <button
            type="button"
            className={`view-mode-btn ${viewMode === 'hole' ? 'active' : ''}`}
            onClick={() => selectedHole !== null && handleViewHole(selectedHole)}
            disabled={selectedHole === null && viewMode !== 'hole'}
          >
            By Hole
          </button>
        </div>

        {viewMode === 'hole' && (
          <div className="results-hole-picker">
            {holeNumbers.map((hole) => (
              <button
                key={hole}
                type="button"
                className={`hole-btn ${selectedHole === hole ? 'active' : ''}`}
                onClick={() => handleViewHole(hole)}
              >
                {hole}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="results-layout">
        <div className="results-main">
          <ResultsMap
            center={PLAYER.courseCenter}
            pins={pins}
            rounds={rounds}
            selectedRoundIndex={selectedRoundIndex}
            selectedHole={selectedHole}
            onDriveClick={handleDriveClick}
          />
        </div>

        <div className="results-sidebar">
          <Scorecard
            rounds={rounds}
            selectedRoundIndex={selectedRoundIndex}
            selectedHole={selectedHole}
            onSelectRound={handleViewRound}
          />

          <PhotoSlideshow hole={selectedHole} />

          <DroneSlot hole={selectedHole} />
        </div>
      </div>
    </div>
  )
}
