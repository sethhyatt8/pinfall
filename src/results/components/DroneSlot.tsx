interface DroneSlotProps {
  hole: number | null
}

export function DroneSlot({ hole }: DroneSlotProps) {
  if (hole === null) {
    return null
  }

  // Placeholder for future drone shots
  // To add a drone shot: place image in public/results/photos/drone-hole-{hole}.jpg
  // and uncomment the image rendering below

  return (
    <div className="drone-slot">
      <div className="drone-slot-header">
        <h3>Hole {hole} Aerial View</h3>
      </div>
      <div className="drone-slot-placeholder">
        <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
          <path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z" />
          <line x1="4" y1="22" x2="4" y2="15" />
        </svg>
        <p>Drone shot coming soon</p>
      </div>
    </div>
  )
}
