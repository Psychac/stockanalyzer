import type { Config } from '../config/schema'
import type { Change, SyncResponse } from '../../api/_lib/private/records'
import type { ConfigVersion, SavedConfig, Change as ConfigChange } from '../../api/_lib/private/config'

/** The deployment's private endpoints: what is shared between your devices. Reached only when signed in. */

/** `unavailable`: this copy of the app has no private database (a static host, or not set up), so trying again is pointless. */
export type PrivateErrorKind = 'signedOut' | 'unavailable' | 'offline' | 'failed'
export class PrivateError extends Error {
  constructor(message: string, readonly kind: PrivateErrorKind) { super(message) }
}

async function call<T>(path: string, body?: unknown): Promise<T> {
  let r: Response
  try {
    r = await fetch(path, { cache: 'no-store', ...(body === undefined ? {} : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }) })
  } catch { throw new PrivateError('Could not reach the server.', 'offline') }
  const json = (await r.json().catch(() => null)) as (T & { error?: string }) | null
  if (r.status === 401) throw new PrivateError('Sign in first.', 'signedOut')
  // A static host answers unknown paths with a page of its own.
  if (r.status === 503 || json === null) throw new PrivateError(json?.error ?? 'This copy of the app has no private database.', 'unavailable')
  if (!r.ok) throw new PrivateError(json.error ?? `HTTP ${r.status}`, 'failed')
  return json
}

export const postChanges = (changes: Change[]) => call<SyncResponse<Config>>('/api/sync', { changes })
export const fetchConfig = () => call<{ current: { id: number; yaml: string }; versions: ConfigVersion[] }>('/api/config')
export const fetchConfigVersion = (id: number) => call<SavedConfig>(`/api/config?id=${id}`)
export const postConfig = (change: ConfigChange, note: string, base: number) => call<{ version: number; config: Config }>('/api/config', { change, note, base })
