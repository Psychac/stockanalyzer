import { useSyncExternalStore } from 'react'

/**
 * Sign-in to this deployment's own backend (see api/_lib/auth.ts). The browser holds only an HttpOnly cookie that scripts
 * cannot read, so there is no secret to store, and nothing here is persisted.
 */
export interface AuthState {
  /** Loaded from the server yet. */
  known: boolean
  /** The deployment has an APP_PASSWORD, so signing in is possible. False on a static host or a local run. */
  configured: boolean
  signedIn: boolean
  /** Signing in also needs the 6-digit code. */
  code: boolean
}

let state: AuthState = { known: false, configured: false, signedIn: false, code: false }
const listeners = new Set<() => void>()
const set = (next: Partial<AuthState>) => { state = { ...state, ...next }; listeners.forEach(l => l()) }

type FetchFn = typeof fetch

/** Secrets that earlier versions kept in this browser. They are not used any more, so remove them. */
export function forgetLegacySecrets() {
  try { localStorage.removeItem('ingestSecret'); localStorage.removeItem('breeze.relayCode') } catch { /* storage unavailable */ }
}

export async function refreshAuth(fetchFn: FetchFn = fetch): Promise<void> {
  try {
    const r = await fetchFn('/api/auth', { cache: 'no-store' })
    const body = (await r.json().catch(() => null)) as { configured?: boolean; signedIn?: boolean; code?: boolean } | null
    set({ known: true, configured: r.ok && body?.configured === true, signedIn: r.ok && body?.signedIn === true, code: body?.code === true })
  } catch {
    set({ known: true, configured: false, signedIn: false })
  }
}

/** Resolves to an error message, or null when signed in. */
export async function signIn(password: string, code = '', fetchFn: FetchFn = fetch): Promise<string | null> {
  try {
    const r = await fetchFn('/api/auth', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ password, code }) })
    const body = (await r.json().catch(() => ({}))) as { error?: string }
    if (r.ok) { set({ known: true, configured: true, signedIn: true }); return null }
    return body.error ?? `Sign-in failed (HTTP ${r.status}).`
  } catch {
    return 'Could not reach the server.'
  }
}

/** Only the server can remove the cookie, so without it you stay signed in. Resolves to what went wrong, or null when signed out. */
export async function signOut(fetchFn: FetchFn = fetch): Promise<string | null> {
  const ok = await fetchFn('/api/auth', { method: 'DELETE' }).then(r => r.ok, () => false)
  if (!ok) return 'Could not reach the server, so you are still signed in. Try again when you are online.'
  set({ signedIn: false })
  return null
}

/** Called when the server says this browser is signed in, having not been before. */
export function onSignIn(f: () => void) {
  let was = state.signedIn
  listeners.add(() => { const now = state.signedIn; if (now && !was) f(); was = now })
}

export function useAuth(): AuthState {
  return useSyncExternalStore(l => { listeners.add(l); return () => listeners.delete(l) }, () => state)
}

/** Test hook. */
export const authState = () => state
