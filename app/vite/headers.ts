import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Plugin } from 'vite'

interface VercelConfig { headers: { source: string; headers: { key: string; value: string }[] }[] }

/**
 * Sends the headers of vercel.json in `vite preview`, so a production build can be tried under the same content security policy
 * as the deployed app. Not in `vite dev`: hot reloading needs inline scripts, which the policy forbids.
 */
export function vercelHeaders(): Plugin {
  let root = ''
  return {
    name: 'vercel-headers',
    configResolved: c => { root = c.root },
    configurePreviewServer: s => {
      const { headers } = JSON.parse(readFileSync(join(root, 'vercel.json'), 'utf8')) as VercelConfig
      const everywhere = headers.filter(h => h.source === '/(.*)').flatMap(h => h.headers)
      s.middlewares.use((_req, res, next) => { for (const h of everywhere) res.setHeader(h.key, h.value); next() })
    },
  }
}
