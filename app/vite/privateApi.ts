import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { runnerImport, type Connect, type Plugin } from 'vite'
import type { Client } from '@libsql/client'

const LOOPBACK = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/
const PATHS = ['/api/sync', '/api/config', '/api/jobs']

type Load = <T>(file: string) => Promise<T>

/**
 * Serves `/api/sync`, `/api/config` and `/api/jobs` in `vite` and `vite preview` from a SQLite file on this computer (app/.data,
 * ignored by git), so real private data never reaches a development run. There is no sign-in here; only this computer is
 * answered. The server code is loaded when first asked for, not imported: imported, it would become part of the Vite config, and
 * a registry index that is out of date would then stop Vite before it could be rewritten.
 */
export function privateApi(): Plugin {
  let root = ''
  let db: Promise<Client> | null = null
  const handler = (load: Load): Connect.NextHandleFunction => async (req, res, next) => {
    const path = new URL(req.url ?? '', 'http://local').pathname
    if (!PATHS.includes(path)) return next()
    try {
      const { openDb } = await load<typeof import('../api/_lib/private/db')>('api/_lib/private/db.ts')
      const open = () => db ??= (async () => {
        mkdirSync(join(root, '.data'), { recursive: true })
        return openDb(`file:${join(root, '.data', 'private.sqlite').replaceAll('\\', '/')}`)
      })()
      const options = { open, holdings: true, allowed: () => LOOPBACK.test(req.headers.host ?? '') }
      // Market data is not published from here: there is no Blob store, so the ingest says so and stops.
      if (path === '/api/jobs') return await (await load<typeof import('../api/_lib/jobsEndpoint')>('api/_lib/jobsEndpoint.ts')).jobsEndpoint(options)(req, res)
      const { syncEndpoint, configEndpoint } = await load<typeof import('../api/_lib/private/endpoints')>('api/_lib/private/endpoints.ts')
      return await (path === '/api/sync' ? syncEndpoint : configEndpoint)(options)(req, res)
    } catch (e) { next(e) }
  }
  return {
    name: 'private-api',
    configResolved: c => { root = c.root },
    configureServer: s => { s.middlewares.use(handler(file => s.ssrLoadModule(`/${file}`) as Promise<never>)) },
    configurePreviewServer: s => {
      const loaded = new Map<string, Promise<unknown>>()
      s.middlewares.use(handler(file => {
        if (!loaded.has(file)) loaded.set(file, runnerImport(join(root, file), { configFile: false, root }).then(r => r.module))
        return loaded.get(file) as Promise<never>
      }))
    },
  }
}
