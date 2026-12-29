import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Client } from '@libsql/client'
import { z } from 'zod'
import { DEFAULT_YAML } from '../../../src/config/defaults.js'
import { hasSession, holdingsAllowed } from '../auth.js'
import { readJson, sameOrigin, send } from '../http.js'
import { getVersion, listVersions, saveConfig } from './config.js'
import { privateDb } from './db.js'
import { syncRequest } from './records.js'
import { sync } from './sync.js'

export interface PrivateOptions {
  /** Only a signed-in browser may read or write private data. The cron secret does not open it. */
  allowed?: (req: IncomingMessage) => boolean
  open?: () => Promise<Client> | null
  /** May this copy keep holdings? */
  holdings?: boolean
}
interface Reply { status: number; body: unknown }
type Method = (db: Client, input: { body: unknown; query: URLSearchParams; holdings: boolean }) => Promise<Reply>

const MAX_BODY = 4_000_000

/** A network error says only "fetch failed"; what went wrong (an unknown host, a refused connection) is in its cause. */
function reason(e: unknown): string {
  if (!(e instanceof Error)) return String(e)
  return e.cause instanceof Error && e.cause.message !== e.message ? `${e.message} (${e.cause.message})` : e.message
}

function endpoint(methods: Partial<Record<'GET' | 'POST', Method>>) {
  return ({ allowed = hasSession, open = privateDb, holdings = holdingsAllowed() }: PrivateOptions = {}) => async (req: IncomingMessage, res: ServerResponse) => {
    if (!allowed(req)) return send(res, 401, { error: 'Sign in first.' })
    if (!sameOrigin(req)) return send(res, 403, { error: 'Cross-origin requests are not allowed.' })
    const method = methods[req.method as 'GET' | 'POST']
    if (!method) return send(res, 405, { error: `Use ${Object.keys(methods).join(' or ')}.` })
    let body: unknown = null
    if (req.method === 'POST') try { body = await readJson(req, MAX_BODY) } catch { return send(res, 400, { error: 'Invalid request body.' }) }
    try {
      const db = await open()
      if (!db) return send(res, 503, { error: 'No private database is set up on this deployment (TURSO_DATABASE_URL is missing).' })
      const r = await method(db, { body, query: new URL(req.url ?? '', 'http://x').searchParams, holdings })
      send(res, r.status, r.body)
    } catch (e) {
      // The message can name tables, never values: queries are parameterised.
      console.error('Private database:', reason(e))
      send(res, 502, { error: 'The private database could not be reached. Try again.' })
    }
  }
}

export const syncEndpoint = endpoint({
  POST: async (db, { body, holdings }) => {
    const r = syncRequest.safeParse(body)
    return r.success ? { status: 200, body: await sync(db, r.data.changes, holdings) } : { status: 400, body: { error: r.error.issues[0].message } }
  },
})

const saveRequest = z.object({
  base: z.number().int().nonnegative(),
  note: z.string().max(200).default(''),
  change: z.union([
    z.strictObject({ yaml: z.string() }),
    z.strictObject({ section: z.string().regex(/^[a-z]\w*$/i), values: z.record(z.string(), z.unknown()) }),
    z.strictObject({ restore: z.number().int().positive() }),
  ]),
})

/** GET: the latest version and the history, or `?id=` for one version. POST: save a new version. */
export const configEndpoint = endpoint({
  GET: async (db, { query }) => {
    const id = query.get('id')
    if (id !== null) {
      const v = /^\d{1,9}$/.test(id) ? await getVersion(db, Number(id)) : null
      return v ? { status: 200, body: v } : { status: 404, body: { error: 'There is no such version.' } }
    }
    const [current, versions] = await Promise.all([getVersion(db), listVersions(db)])
    return { status: 200, body: { current: { id: current?.id ?? 0, yaml: current?.yaml ?? DEFAULT_YAML }, versions } }
  },
  POST: async (db, { body }) => {
    const r = saveRequest.safeParse(body)
    if (!r.success) return { status: 400, body: { error: 'Invalid request body.' } }
    const saved = await saveConfig(db, r.data.change, r.data.note, r.data.base)
    return saved.ok ? { status: 200, body: { version: saved.id, config: saved.config } } : { status: saved.status, body: { error: saved.error } }
  },
})
