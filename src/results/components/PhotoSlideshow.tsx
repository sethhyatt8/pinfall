import { useState } from 'react'
import { HOLE_1_PHOTOS } from '../data'

interface PhotoSlideshowProps {
  hole: number | null
}

export function PhotoSlideshow({ hole }: PhotoSlideshowProps) {
  const [currentIndex, setCurrentIndex] = useState(0)

  if (hole !== 1) {
    return null
  }

  const base = import.meta.env.BASE_URL
  const photo = HOLE_1_PHOTOS[currentIndex]
  if (!photo) return null

  const goNext = () => {
    setCurrentIndex((prev) => (prev + 1) % HOLE_1_PHOTOS.length)
  }

  const goPrev = () => {
    setCurrentIndex((prev) => (prev - 1 + HOLE_1_PHOTOS.length) % HOLE_1_PHOTOS.length)
  }

  return (
    <div className="photo-slideshow">
      <div className="photo-slideshow-header">
        <h3>Hole 1 Photos</h3>
        <div className="photo-slideshow-counter">
          {currentIndex + 1} / {HOLE_1_PHOTOS.length}
        </div>
      </div>

      <div className="photo-slideshow-viewer">
        <img src={`${base}results/photos/${photo.file}`} alt={photo.caption} className="photo-slideshow-image" />

        {HOLE_1_PHOTOS.length > 1 && (
          <>
            <button type="button" className="photo-slideshow-btn photo-slideshow-prev" onClick={goPrev}>
              ‹
            </button>
            <button type="button" className="photo-slideshow-btn photo-slideshow-next" onClick={goNext}>
              ›
            </button>
          </>
        )}
      </div>

      <div className="photo-slideshow-caption">{photo.caption}</div>

      {HOLE_1_PHOTOS.length > 1 && (
        <div className="photo-slideshow-dots">
          {HOLE_1_PHOTOS.map((_, index) => (
            <button
              key={index}
              type="button"
              className={`photo-slideshow-dot ${index === currentIndex ? 'active' : ''}`}
              onClick={() => setCurrentIndex(index)}
              aria-label={`Go to photo ${index + 1}`}
            />
          ))}
        </div>
      )}
    </div>
  )
}
