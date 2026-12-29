import { createHash, createHmac, timingSafeEqual } from 'node:crypto'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { codesNow, secretBytes } from './code.js'
import { readJson, sameOrigin, send } from './http.js'

/**
 * One password for the whole deployment (APP_PASSWORD). Signing in sets a signed, HttpOnly cookie, so no secret is ever kept
 * in the page or in browser storage. There are no accounts and nothing is stored on the server: the cookie is an expiry time
 * plus an HMAC keyed from the password, so changing the password signs every device out.
 *
 * With TOTP_SECRET set, signing in also needs the 6-digit code of an authenticator app. That secret is part of the key too, so a
 * cookie from before it was set no longer counts. Holdings are only kept on a deployment that has it.
 *
 * The scheduled cron and scripts keep using `Authorization: Bearer $CRON_SECRET` for the nightly run.
 */
export const COOKIE = 'sa_session'
export const SESSION_DAYS = 30

type Env = Record<string, string | undefined>

/** What cookies are signed with: the password, and the code's secret when there is one. Undefined when nobody can sign in. */
const signingSecret = (env: Env) => (env.APP_PASSWORD && env.TOTP_SECRET ? `${env.APP_PASSWORD}\n${env.TOTP_SECRET}` : env.APP_PASSWORD)
/** Whether this deployment may keep holdings. */
export const holdingsAllowed = (env: Env = process.env) => !!env.TOTP_SECRET

const key = (password: string) => createHmac('sha256', 'stock-analyzer-session-v1').update(password).digest()
const sign = (exp: number, password: string) => createHmac('sha256', key(password)).update(String(exp)).digest('base64url')

function same(a: string, b: string): boolean {
  // Hash first so the comparison takes the same time whatever the lengths.
  const x = createHash('sha256').update(a).digest()
  const y = createHash('sha256').update(b).digest()
  return timingSafeEqual(x, y)
}

export const passwordMatches = (given: string, password: string) => same(given, password)

export function mintSession(password: string, now: number): string {
  const exp = Math.floor(now / 1000) + SESSION_DAYS * 86_400
  return `${exp}.${sign(exp, password)}`
}

export function validSession(token: string | undefined, password: string | undefined, now: number): boolean {
  if (!token || !password) return false
  const dot = token.indexOf('.')
  const exp = Number(token.slice(0, dot))
  if (dot <= 0 || !Number.isInteger(exp) || exp * 1000 <= now) return false
  return same(token.slice(dot + 1), sign(exp, password))
}

export function cookieOf(req: IncomingMessage, name: string): string | undefined {
  for (const part of String(req.headers.cookie ?? '').split(';')) {
    const i = part.indexOf('=')
    if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim()
  }
  return undefined
}

export const hasSession = (req: IncomingMessage, env: Env = process.env, now = Date.now()) => validSession(cookieOf(req, COOKIE), signingSecret(env), now)

/** The scheduled cron and scripts, for the nightly run only. An unset secret never matches. */
export function hasCronSecret(req: IncomingMessage, env: Env = process.env): boolean {
  const secret = env.CRON_SECRET
  return !!secret && same(String(req.headers.authorization ?? ''), `Bearer ${secret}`)
}

const cookie = (value: string, maxAge: number, secure: boolean) => `${COOKIE}=${value}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${maxAge}${secure ? '; Secure' : ''}`

/**
 * Failed sign-ins are slowed and then refused. Serverless instances do not share memory, so this only slows guessing against
 * one instance; a long random password is what actually protects it.
 */
export function createLoginGuard(max = 8, windowMs = 10 * 60_000) {
  let fails: number[] = []
  return {
    blocked: (now: number) => (fails = fails.filter(t => now - t < windowMs)).length >= max,
    fail: (now: number) => { fails.push(now) },
    reset: () => { fails = [] },
  }
}

/** GET: who am I, and is a code needed. POST: sign in with `{ password, code }`. DELETE: sign out. */
export function createAuthHandler(env: Env = process.env, delayMs = 800) {
  const guard = createLoginGuard()
  const secure = !!env.VERCEL
  /** The last code that was used here. Each works once. */
  let used = ''
  return async (req: IncomingMessage, res: ServerResponse) => {
    const now = Date.now()
    const password = env.APP_PASSWORD
    if (req.method === 'GET') return send(res, 200, { configured: !!password, signedIn: hasSession(req, env, now), code: !!env.TOTP_SECRET })
    if (req.method === 'DELETE') {
      res.setHeader('set-cookie', cookie('', 0, secure))
      return send(res, 200, { signedIn: false })
    }
    if (req.method !== 'POST') return send(res, 405, { error: 'Use GET, POST or DELETE.' })
    if (!password) return send(res, 503, { error: 'APP_PASSWORD is not set on this deployment.' })
    const secret = env.TOTP_SECRET ? secretBytes(env.TOTP_SECRET) : null
    if (env.TOTP_SECRET && !secret) return send(res, 503, { error: 'TOTP_SECRET on this deployment is not a valid key. Make one with npm run code-secret.' })
    // A sign-in must come from this app's own page, never another site.
    if (!sameOrigin(req)) return send(res, 403, { error: 'Cross-origin sign-in is not allowed.' })
    if (guard.blocked(now)) return send(res, 429, { error: 'Too many failed attempts. Try again in a few minutes.' })
    let given: { password?: unknown; code?: unknown } | null
    try { given = (await readJson(req, 2048)) as typeof given } catch { return send(res, 400, { error: 'Invalid request body.' }) }
    const typed = typeof given?.code === 'string' ? given.code.replace(/\s/g, '') : ''
    const codeOk = !secret || (typed !== used && codesNow(secret, now).some(c => same(typed, c)))
    if (typeof given?.password !== 'string' || !passwordMatches(given.password, password) || !codeOk) {
      guard.fail(now)
      if (delayMs) await new Promise(r => setTimeout(r, delayMs))
      return send(res, 401, { error: secret ? 'Wrong password or code. Each code works once.' : 'Wrong password.' })
    }
    used = typed
    guard.reset()
    res.setHeader('set-cookie', cookie(mintSession(signingSecret(env)!, now), SESSION_DAYS * 86_400, secure))
    send(res, 200, { signedIn: true })
  }
}
