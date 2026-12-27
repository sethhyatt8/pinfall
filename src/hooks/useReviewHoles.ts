import { useMemo } from 'react'
import { useStore } from '../context/store-context.ts'
import { resolveBasket, resolveTee, selectionKey } from '../lib/holes.ts'
import { reviewHoles, type ReviewHole } from '../lib/review.ts'
import type { CourseSeed } from '../types.ts'

/** Averaged tee and basket for every hole, on the tee and basket last picked on this phone. */
export function useReviewHoles(course: CourseSeed | undefined): ReviewHole[] {
  const { data, mergedPoints } = useStore()
  const { lastTee, lastBasket } = data.settings
  return useMemo(() => {
    if (!course) return []
    return reviewHoles(
      course,
      mergedPoints,
      (hole) => {
        const item = course.holes.find((entry) => entry.number === hole)
        return item ? resolveTee(item, lastTee[selectionKey(course.id, hole)]).id : 'main'
      },
      (hole) => {
        const item = course.holes.find((entry) => entry.number === hole)
        return item ? resolveBasket(item, lastBasket[selectionKey(course.id, hole)]) : 'A'
      },
    )
  }, [course, lastBasket, lastTee, mergedPoints])
}
