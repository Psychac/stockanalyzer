import { describe, expect, it } from 'vitest'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { codeAt, secretBytes } from './code'
import { COOKIE, SESSION_DAYS, createAuthHandler, createLoginGuard, hasCronSecret, hasSession, mintSession, validSession } from './auth'

const NOW = 1_800_000_000_000
const env = { APP_PASSWORD: 'correct horse', CRON_SECRET: 'cron-secret' }
const req = (headers: Record<string, string> = {}, extra: Partial<IncomingMessage> = {}) => ({ headers, ...extra }) as unknown as IncomingMessage

describe('session cookie', () => {
  it('is valid for its lifetime, then expires', () => {
    const t = mintSession('pw', NOW)
    expect(validSession(t, 'pw', NOW)).toBe(true)
    expect(validSession(t, 'pw', NOW + (SESSION_DAYS * 86_400 - 5) * 1000)).toBe(true)
    expect(validSession(t, 'pw', NOW + (SESSION_DAYS * 86_400 + 5) * 1000)).toBe(false)
  })
  it('is rejected when forged, tampered with, or the password changed', () => {
    const t = mintSession('pw', NOW)
    expect(validSession(t, 'other', NOW)).toBe(false)
    const [exp, sig] = t.split('.')
    expect(validSession(`${Number(exp) + 9999}.${sig}`, 'pw', NOW)).toBe(false)
    for (const bad of [undefined, '', 'x', '.', 'abc.def', `${exp}.`]) expect(validSession(bad, 'pw', NOW), String(bad)).toBe(false)
    expect(validSession(t, undefined, NOW)).toBe(false)
  })
})

describe('who may call', () => {
  const cookie = (v: string) => req({ cookie: `a=b; ${COOKIE}=${v}` })
  const bearer = (v: string) => req({ authorization: `Bearer ${v}` })
  it('keeps the signed-in cookie and the cron secret apart', () => {
    expect(hasSession(cookie(mintSession(env.APP_PASSWORD, NOW)), env, NOW)).toBe(true)
    expect(hasSession(bearer('cron-secret'), env, NOW)).toBe(false)
    expect(hasCronSecret(bearer('cron-secret'), env)).toBe(true)
    expect(hasCronSecret(cookie(mintSession(env.APP_PASSWORD, NOW)), env)).toBe(false)
    expect(hasCronSecret(bearer('nope'), env)).toBe(false)
    expect(hasSession(req({}), env, NOW) || hasCronSecret(req({}), env)).toBe(false)
  })
  it('never matches an unset secret, so an empty header cannot get in', () => {
    expect(hasCronSecret(bearer(''), { CRON_SECRET: '' })).toBe(false)
    expect(hasSession(cookie(mintSession('', NOW)), {}, NOW)).toBe(false)
  })
})

describe('login guard', () => {
  it('blocks after repeated failures and forgets them after the window', () => {
    const g = createLoginGuard(3, 1000)
    for (let i = 0; i < 3; i++) g.fail(NOW)
    expect(g.blocked(NOW + 10)).toBe(true)
    expect(g.blocked(NOW + 1001)).toBe(false)
  })
})

/** Drive the handler with a plain object standing in for the response. */
async function call(handler: ReturnType<typeof createAuthHandler>, method: string, body?: unknown, headers: Record<string, string> = {}) {
  const out = { status: 0, headers: {} as Record<string, string>, json: undefined as unknown }
  const res = {
    statusCode: 0,
    setHeader(k: string, v: string) { out.headers[k.toLowerCase()] = v },
    end(text: string) { out.status = (res as unknown as { statusCode: number }).statusCode; out.json = JSON.parse(text) },
  } as unknown as ServerResponse
  await handler(req({ host: 'app.test', ...headers }, { method, body } as Partial<IncomingMessage>), res)
  return out
}

describe('auth endpoint', () => {
  it('signs in with the right password, setting an HttpOnly, SameSite=Strict cookie that then authorizes', async () => {
    const h = createAuthHandler({ ...env, VERCEL: '1' }, 0)
    const r = await call(h, 'POST', { password: 'correct horse' })
    expect(r.status).toBe(200)
    const set = r.headers['set-cookie']
    expect(set).toMatch(/HttpOnly/)
    expect(set).toMatch(/SameSite=Strict/)
    expect(set).toMatch(/Secure/)
    const cookie = set.split(';')[0]
    expect(hasSession(req({ cookie }), env)).toBe(true)
    expect((await call(h, 'GET', undefined, { cookie })).json).toEqual({ configured: true, signedIn: true, code: false })
  })
  it('refuses a wrong password and a cross-origin sign-in, and reports when no password is configured', async () => {
    const h = createAuthHandler(env, 0)
    const wrong = await call(h, 'POST', { password: 'nope' })
    expect(wrong.status).toBe(401)
    expect(wrong.headers['set-cookie']).toBeUndefined()
    expect((await call(h, 'POST', { password: 'correct horse' }, { origin: 'https://evil.test' })).status).toBe(403)
    expect((await call(createAuthHandler({}, 0), 'POST', { password: 'x' })).status).toBe(503)
    expect((await call(createAuthHandler({}, 0), 'GET')).json).toEqual({ configured: false, signedIn: false, code: false })
  })
  it('locks out after repeated wrong passwords, even for the right one', async () => {
    const h = createAuthHandler(env, 0)
    for (let i = 0; i < 8; i++) await call(h, 'POST', { password: 'nope' })
    expect((await call(h, 'POST', { password: 'correct horse' })).status).toBe(429)
  })
  it('also needs a code once there is a secret for it, which works once and ends older sessions', async () => {
    const two = { ...env, TOTP_SECRET: 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ' }
    const h = createAuthHandler(two, 0)
    const code = codeAt(secretBytes(two.TOTP_SECRET)!, Date.now())
    const password = 'correct horse'
    expect((await call(h, 'GET')).json).toMatchObject({ code: true })
    expect((await call(h, 'POST', { password })).status).toBe(401)
    expect((await call(h, 'POST', { password, code: 'abcdef' })).status).toBe(401)
    expect((await call(h, 'POST', { password: 'nope', code })).status).toBe(401)
    const ok = await call(h, 'POST', { password, code: `${code.slice(0, 3)} ${code.slice(3)}` })
    expect(ok.status).toBe(200)
    const cookie = ok.headers['set-cookie'].split(';')[0]
    expect(hasSession(req({ cookie }), two)).toBe(true)
    expect(hasSession(req({ cookie: `${COOKIE}=${mintSession(password, Date.now())}` }), two)).toBe(false) // made with the password alone
    expect((await call(h, 'POST', { password, code })).status).toBe(401)
  })
  it('lets nobody in when the secret is not a proper one', async () => {
    expect((await call(createAuthHandler({ ...env, TOTP_SECRET: 'oops' }, 0), 'POST', { password: 'correct horse' })).status).toBe(503)
  })
  it('signs out by expiring the cookie', async () => {
    const r = await call(createAuthHandler(env, 0), 'DELETE')
    expect(r.headers['set-cookie']).toMatch(/Max-Age=0/)
  })
})
