import { AuthClient } from '@supabase/auth-js'

/** Google's account screen shows this name, so the page explains it before the button is used. */
export const SIGN_IN_HOST = 'sdntihnasnnvvhyvkbni.supabase.co'

/**
 * Sign-in for the results feed. Accounts live in the Lists project, and the feed
 * checks the token itself. The key is the public anon key the browser needs.
 */
const LISTS_URL = `https://${SIGN_IN_HOST}`
const LISTS_ANON_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InNkbnRpaG5hc25udnZoeXZrYm5pIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTU1MzEyNjEsImV4cCI6MjExMTEwNzI2MX0.eR5pZ2GPKmJx9KFrLJCB3CroANpEeaTIaxIrnTnqEVg'

const client = new AuthClient({
  url: `${LISTS_URL}/auth/v1`,
  headers: { apikey: LISTS_ANON_KEY, Authorization: `Bearer ${LISTS_ANON_KEY}` },
  storageKey: 'pinfall.results.auth',
  flowType: 'pkce',
  detectSessionInUrl: true,
  persistSession: true,
  autoRefreshToken: true,
})

/** Calls back with the access token, or null when signed out. Returns the unsubscribe. */
export function watchToken(onToken: (token: string | null) => void): () => void {
  const { data } = client.onAuthStateChange((_event, session) => onToken(session?.access_token ?? null))
  return () => data.subscription.unsubscribe()
}

/** Leaves the page for Google. `redirectTo` must be on the Lists project's redirect list. */
export async function signInWithGoogle(redirectTo: string): Promise<void> {
  const { error } = await client.signInWithOAuth({ provider: 'google', options: { redirectTo } })
  if (error) throw error
}

/** Only this phone. A global sign-out would also end sessions in the Lists app. */
export async function signOutHere(): Promise<void> {
  await client.signOut({ scope: 'local' })
}
