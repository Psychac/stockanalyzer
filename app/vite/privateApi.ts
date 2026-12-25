import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import type { Connect, Plugin } from 'vite'
import type { Client } from '@libsql/client'

const LOOPBACK = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/

/**
 * Serves `/api/sync` and `/api/config` in `vite` and `vite preview` from a SQLite file on this computer (app/.data, ignored by
 * git), so real private data never reaches a development run. There is no sign-in here; only this computer is answered.
 */
export function privateApi(): Plugin {
  let root = ''
  let db: Promise<Client> | null = null
  const open = () => db ??= (async () => {
    mkdirSync(join(root, '.data'), { recursive: true })
    const { openDb } = await import('../api/_lib/private/db')
    return openDb(`file:${join(root, '.data', 'private.sqlite').replaceAll('\\', '/')}`)
  })()
  const handler: Connect.NextHandleFunction = async (req, res, next) => {
    const path = new URL(req.url ?? '', 'http://local').pathname
    if (path !== '/api/sync' && path !== '/api/config') return next()
    const { syncEndpoint, configEndpoint } = await import('../api/_lib/private/endpoints')
    const options = { open, allowed: () => LOOPBACK.test(req.headers.host ?? '') }
    return (path === '/api/sync' ? syncEndpoint : configEndpoint)(options)(req, res)
  }
  return {
    name: 'private-api',
    configResolved: c => { root = c.root },
    configureServer: s => { s.middlewares.use(handler) },
    configurePreviewServer: s => { s.middlewares.use(handler) },
  }
}
