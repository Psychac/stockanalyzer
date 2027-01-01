import type { Config } from '../config/schema'
import type { Change, SyncResponse } from '../../api/_lib/private/records'
import type { JobsReply } from '../../api/_lib/jobsEndpoint'
import type { JobResult } from '../../api/_lib/job'
import type { ConfigVersion, Change as ConfigChange } from '../../api/_lib/private/config'

/** The deployment's private endpoints: what is shared between your devices. Reached only when signed in. */

/** `unavailable`: this copy of the app has no private database (a static host, or not set up), so trying again is pointless. */
export type PrivateErrorKind = 'signedOut' | 'unavailable' | 'offline' | 'failed'
export class PrivateError extends Error {
  constructor(message: string, readonly kind: PrivateErrorKind) { super(message) }
}

/** `accept`: error statuses whose body is still an answer worth showing. */
async function call<T>(path: string, body?: unknown, accept: number[] = []): Promise<T> {
  let r: Response
  try {
    r = await fetch(path, { cache: 'no-store', ...(body === undefined ? {} : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }) })
  } catch { throw new PrivateError('Could not reach the server.', 'offline') }
  const json = (await r.json().catch(() => null)) as (T & { error?: string }) | null
  if (r.status === 401) throw new PrivateError('Sign in first.', 'signedOut')
  // A function that was cut off answers with a page from the host.
  if (json === null && r.status >= 500) throw new PrivateError(`The server gave no answer (HTTP ${r.status}).`, 'failed')
  // A static host answers unknown paths with a page of its own.
  if (r.status === 503 || json === null) throw new PrivateError(json?.error ?? 'This copy of the app has no private database.', 'unavailable')
  if (accept.includes(r.status)) return json
  if (!r.ok) throw new PrivateError(json.error ?? `HTTP ${r.status}`, 'failed')
  return json
}

export const postChanges = (changes: Change[]) => call<SyncResponse<Config>>('/api/sync', { changes })
export const fetchConfig = () => call<{ current: { id: number; yaml: string }; versions: ConfigVersion[] }>('/api/config')
export const postConfig = (change: ConfigChange, note: string, base: number) => call<{ version: number; config: Config }>('/api/config', { change, note, base })

/** The result of a call, or `ok: false` with why it did not run. */
export type JobReply = Partial<JobResult> & { ok?: boolean; why?: string; error?: string }
export const fetchJobs = () => call<JobsReply>('/api/jobs')
/** What a job's last finished run made, or null. */
export const fetchOutput = <T>(job: string) => call<{ output: T | null }>(`/api/jobs?output=${job}`)
export const postJob = (job: string, params: Record<string, unknown>, resume: boolean) => call<JobReply>('/api/jobs', { job, params, resume }, [400, 404, 409, 429, 502])
