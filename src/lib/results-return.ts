const RETURN_KEY = 'pinfall.results.return'

let returned = false

/** True when this load came back from the sign-in, whether or not it worked. */
export function cameFromSignIn(): boolean {
  return returned
}

/** Google sends the browser back to the app root, so the course is remembered here. */
export function rememberReturn(courseId: string): void {
  try {
    sessionStorage.setItem(RETURN_KEY, courseId)
  } catch {
    // Without storage the app opens on the course list after sign-in.
  }
}

/** The hash route to open after a sign-in redirect, or null for an ordinary load. */
export function returnRoute(search: string, courseId: string | null): string | null {
  const params = new URLSearchParams(search)
  if (!params.has('code') && !params.has('error')) return null
  return courseId ? `#/c/${encodeURIComponent(courseId)}/results` : null
}

export function openReturnRoute(): void {
  try {
    const route = returnRoute(window.location.search, sessionStorage.getItem(RETURN_KEY))
    if (!route) return
    sessionStorage.removeItem(RETURN_KEY)
    returned = true
    window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search + route)
  } catch {
    // Same as above.
  }
}
