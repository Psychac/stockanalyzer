import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const root = join(import.meta.dirname, '..')
const { headers } = JSON.parse(readFileSync(join(root, 'vercel.json'), 'utf8')) as { headers: { source: string; headers: { key: string; value: string }[] }[] }
const policy = headers.find(h => h.source === '/(.*)')?.headers.find(h => h.key === 'Content-Security-Policy')?.value ?? ''
const allowed = (directive: string) => policy.split(';').map(d => d.trim().split(/\s+/)).find(d => d[0] === directive)?.slice(1) ?? []

/** Pages the browser is sent to for a broker login. Going to a page is not a request the policy covers. */
const PAGES = ['https://api.icicidirect.com']

describe('content security policy', () => {
  it('is enforced, and runs only our own script files', () => {
    expect(allowed('default-src')).toEqual(["'self'"])
    expect(allowed('script-src')).toEqual(["'self'"])
    expect(allowed('object-src')).toEqual(["'none'"])
    expect(allowed('frame-ancestors')).toEqual(["'none'"])
  })
  it('lets the app reach every host named in its code', () => {
    const files = readdirSync(join(root, 'src'), { recursive: true, encoding: 'utf8' }).filter(f => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f))
    const hosts = new Set(files.flatMap(f => readFileSync(join(root, 'src', f), 'utf8').match(/(?:https|wss):\/\/[a-z0-9-]+(?:\.[a-z0-9-]+)+/g) ?? []))
    expect(hosts.size).toBeGreaterThan(0)
    expect([...hosts].filter(h => !PAGES.includes(h) && !allowed('connect-src').includes(h))).toEqual([])
  })
})
