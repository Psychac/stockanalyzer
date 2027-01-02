import { createHash } from 'node:crypto'
import https from 'node:https'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { hasSession, holdingsAllowed } from './auth.js'

/**
 * Relay for ICICI Breeze, which a browser cannot call directly: its login is a GET with a JSON body and its data host
 * sends no CORS headers. The same code runs in the Vite dev/preview server and as Vercel functions (`api/breeze/*`),
 * so what is tested locally is what is deployed.
 *
 * It is stateless: the caller's own app key and session token pass through to ICICI and are never stored or logged. Because a
 * deployed copy is a public URL, it is deliberately narrow: five fixed ICICI endpoints that only read, whitelisted parameters,
 * same-origin callers only, and a sign-in (see auth.ts) when deployed.
 *
 * Reading holdings and trades has to be signed with the secret key of the Breeze app (BREEZE_SECRET_KEY). That key could also sign
 * orders, so it stays here, is never sent or shown, and signs only the three requests written out below, each to a fixed address that
 * only reads. All the caller can choose is the exchange and the days of the trade list, both checked.
 *
 * The underscore folder keeps Vercel from exposing this file as a route.
 */
const SESSION = { hostname: 'api.icicidirect.com', path: '/breezeapi/api/v1/customerdetails' }
const DATA = { hostname: 'breezeapi.icicidirect.com', path: '/api/v2/historicalcharts' }

const HOLDINGS = { hostname: 'api.icicidirect.com', demat: '/breezeapi/api/v1/dematholdings', portfolio: '/breezeapi/api/v1/portfolioholdings', trades: '/breezeapi/api/v1/trades' }

/** A real day, as 2026-12-31. */
const isDay = (v: string) => /^20\d\d-\d\d-\d\d$/.test(v) && !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().startsWith(v)

/** Vercel's default function limit is 10 s; stay under it so errors come from us, not a platform timeout. */
const TIMEOUT_MS = 9000
const MAX_BODY = 4096
const MAX_RESPONSE = 5_000_000
const LOOPBACK = new Set(['localhost', '127.0.0.1', '[::1]'])

const HISTORY_PARAMS = new Set(['interval', 'stock_code', 'exch_code', 'from_date', 'to_date', 'product_type', 'expiry_date', 'right', 'strike_price'])
const PARAM_VALUE = /^[A-Za-z0-9:.+\-_ ]{0,64}$/
/**
 * App keys, session codes and the base64 session token. Breeze app keys contain symbols such as ^ $ % @, so allow any
 * printable ASCII (no spaces, controls or newlines). That is safe: the body is built with JSON.stringify, and header
 * values with a CR or LF are impossible here.
 */
const CREDENTIAL = /^[!-~]{1,512}$/

export interface RelayOptions {
  /** Decides whether a call may reach ICICI (a signed-in browser). Unset means no check, which is only right for a local dev server. */
  authorize?: (req: IncomingMessage) => boolean
  /** What to tell a caller that failed `authorize`. */
  authHint?: string
  /** Dev servers only: also require a loopback Host header, which blocks DNS-rebinding attacks. */
  loopbackOnly?: boolean
  /** The Breeze app's secret key, or why holdings cannot be read here. */
  holdings?: { secret: string } | { why: string }
  now?: () => number
  /** Injectable for tests. */
  request?: typeof https.request
}

type Handler = (req: IncomingMessage, res: ServerResponse) => Promise<void>

function send(res: ServerResponse, status: number, body: unknown) {
  res.statusCode = status
  res.setHeader('content-type', 'application/json; charset=utf-8')
  res.setHeader('cache-control', 'no-store')
  res.setHeader('x-content-type-options', 'nosniff')
  res.end(JSON.stringify(body))
}

/** Refusals from the relay itself carry `relayError`, which the app uses to tell them apart from ICICI's own errors. */
const refuse = (res: ServerResponse, status: number, relayError: 'origin' | 'auth' | 'request' | 'method' | 'setup', message: string) =>
  send(res, status, { relayError, message })

const header = (req: IncomingMessage, name: string) => {
  const v = req.headers[name]
  return typeof v === 'string' ? v : undefined
}

async function readJson(req: IncomingMessage): Promise<unknown> {
  // On Vercel the platform may already have parsed the body; elsewhere it is still a stream.
  const pre = (req as { body?: unknown }).body
  if (typeof pre === 'string') return JSON.parse(pre)
  if (Buffer.isBuffer(pre)) return JSON.parse(pre.toString('utf8'))
  if (pre !== undefined && pre !== null) return pre
  return new Promise((resolve, reject) => {
    let size = 0
    const chunks: Buffer[] = []
    req.on('data', (c: Buffer) => {
      size += c.length
      if (size > MAX_BODY) { reject(new Error('body too large')); req.destroy() } else chunks.push(c)
    })
    req.on('end', () => { try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))) } catch (e) { reject(e) } })
    req.on('error', reject)
  })
}

function readForm(req: IncomingMessage): Promise<URLSearchParams> {
  return new Promise((resolve, reject) => {
    let size = 0
    const chunks: Buffer[] = []
    req.on('data', (c: Buffer) => {
      size += c.length
      if (size > MAX_BODY) { reject(new Error('body too large')); req.destroy() } else chunks.push(c)
    })
    req.on('end', () => resolve(new URLSearchParams(Buffer.concat(chunks).toString('utf8'))))
    req.on('error', reject)
  })
}

export function createRelay(o: RelayOptions = {}) {
  const request = o.request ?? https.request

  /** Only this app's own pages may use the relay; a website open in another tab must not. */
  function allowed(req: IncomingMessage, res: ServerResponse, checkCode: boolean): boolean {
    const host = header(req, 'host') ?? ''
    if (o.loopbackOnly && !LOOPBACK.has(host.replace(/:\d+$/, ''))) { refuse(res, 403, 'origin', 'The relay only answers local requests.'); return false }
    if (header(req, 'x-breeze-helper') !== '1') { refuse(res, 403, 'origin', 'Missing relay header.'); return false }
    const site = header(req, 'sec-fetch-site')
    if (site && site !== 'same-origin' && site !== 'none') { refuse(res, 403, 'origin', 'Cross-site requests are not allowed.'); return false }
    const origin = header(req, 'origin')
    if (origin) {
      let originHost = ''
      try { originHost = new URL(origin).host } catch { /* opaque origins ("null") fall through and are refused */ }
      if (originHost !== host) { refuse(res, 403, 'origin', 'Cross-origin requests are not allowed.'); return false }
    }
    if (checkCode && o.authorize && !o.authorize(req)) {
      refuse(res, 403, 'auth', o.authHint ?? 'Sign in first.')
      return false
    }
    return true
  }

  /** Ask ICICI. Always gives an answer: a failure to reach it looks like one of its own errors. */
  function ask(options: https.RequestOptions, body?: string): Promise<{ status: number; text: string }> {
    return new Promise(resolve => {
      const failed = (Error: string) => resolve({ status: 502, text: JSON.stringify({ Success: null, Status: 502, Error }) })
      const out = request({ ...options, timeout: TIMEOUT_MS }, up => {
        const chunks: Buffer[] = []
        let size = 0
        up.on('data', (c: Buffer) => {
          size += c.length
          if (size > MAX_RESPONSE) { up.destroy(); failed('ICICI response was too large.') } else chunks.push(c)
        })
        up.on('end', () => resolve({ status: up.statusCode ?? 502, text: Buffer.concat(chunks).toString('utf8') }))
        up.on('error', () => failed('ICICI connection dropped.'))
      })
      out.on('timeout', () => out.destroy(new Error('timeout')))
      out.on('error', e => failed(`Could not reach ICICI: ${e.message}`))
      if (body !== undefined) out.write(body)
      out.end()
    })
  }

  /** Forward to ICICI and return its status and JSON body. Cookies and other upstream headers are dropped. */
  async function forward(res: ServerResponse, options: https.RequestOptions, body?: string): Promise<void> {
    const { status, text } = await ask(options, body)
    res.statusCode = status
    res.setHeader('content-type', 'application/json; charset=utf-8')
    res.setHeader('cache-control', 'no-store')
    res.setHeader('x-content-type-options', 'nosniff')
    res.end(text)
  }

  /** The caller's own Breeze login, or null when it is missing or malformed. */
  function login(req: IncomingMessage) {
    const token = header(req, 'x-sessiontoken'), apikey = header(req, 'apikey')
    return token && apikey && CREDENTIAL.test(token) && CREDENTIAL.test(apikey) ? { token, apikey } : null
  }

  const ping: Handler = async (req, res) => {
    if (req.method !== 'GET') return refuse(res, 405, 'method', 'Use GET.')
    if (!allowed(req, res, false)) return
    send(res, 200, { helper: 'breeze-relay', needsLogin: !!o.authorize })
  }

  const session: Handler = async (req, res) => {
    if (req.method !== 'POST') return refuse(res, 405, 'method', 'Use POST.')
    if (!allowed(req, res, true)) return
    let parsed: { appKey?: unknown; apiSession?: unknown }
    try { parsed = (await readJson(req)) as typeof parsed } catch { return refuse(res, 400, 'request', 'Invalid request body.') }
    const { appKey, apiSession } = parsed ?? {}
    if (typeof appKey !== 'string' || typeof apiSession !== 'string' || !CREDENTIAL.test(appKey) || !CREDENTIAL.test(apiSession)) {
      return refuse(res, 400, 'request', 'appKey and apiSession are required.')
    }
    // Breeze wants compact JSON in the body of a GET.
    const payload = JSON.stringify({ SessionToken: apiSession, AppKey: appKey })
    await forward(res, { ...SESSION, method: 'GET', headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) } }, payload)
  }

  const history: Handler = async (req, res) => {
    if (req.method !== 'GET') return refuse(res, 405, 'method', 'Use GET.')
    if (!allowed(req, res, true)) return
    const who = login(req)
    if (!who) return refuse(res, 400, 'request', 'Session headers are required.')
    const out = new URLSearchParams()
    for (const [k, v] of new URL(req.url ?? '', 'http://relay').searchParams) {
      if (!HISTORY_PARAMS.has(k) || !PARAM_VALUE.test(v)) return refuse(res, 400, 'request', `Unsupported parameter: ${k}`)
      out.set(k, v)
    }
    if (!out.get('stock_code')) return refuse(res, 400, 'request', 'stock_code is required.')
    await forward(res, { hostname: DATA.hostname, path: `${DATA.path}?${out}`, method: 'GET', headers: { 'Content-Type': 'application/json', 'X-SessionToken': who.token, apikey: who.apikey } })
  }

  /** Checks the caller, then gives what signs a request. Null when it was refused. */
  function signer(req: IncomingMessage, res: ServerResponse) {
    if (req.method !== 'GET') return refuse(res, 405, 'method', 'Use GET.'), null
    if (!allowed(req, res, true)) return null
    const setup = o.holdings ?? { why: 'Holdings are only read on your own deployment, not in a local run.' }
    if ('why' in setup) return refuse(res, 403, 'setup', setup.why), null
    const who = login(req)
    if (!who) return refuse(res, 400, 'request', 'Session headers are required.'), null
    const timestamp = `${new Date(o.now?.() ?? Date.now()).toISOString().slice(0, 19)}.000Z`
    const signed = async (path: string, fields: object) => {
      const body = JSON.stringify(fields)
      const checksum = createHash('sha256').update(timestamp + body + setup.secret).digest('hex')
      const { text } = await ask({ hostname: HOLDINGS.hostname, path, method: 'GET', headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body), 'X-Checksum': `token ${checksum}`, 'X-Timestamp': timestamp, 'X-AppKey': who.apikey, 'X-SessionToken': who.token } }, body)
      try { return JSON.parse(text) as unknown } catch { return { Success: null, Error: 'ICICI gave an answer that cannot be read.' } }
    }
    return { signed, timestamp }
  }

  /** What is in the demat account and what it cost. With an exchange: what was bought and sold there. One address for both, as Vercel allows 12 functions. */
  const holdings: Handler = async (req, res) => {
    if (new URL(req.url ?? '', 'http://relay').searchParams.has('exchange')) return trades(req, res)
    const s = signer(req, res)
    if (!s) return
    const { signed, timestamp } = s
    const [demat, portfolio] = await Promise.all([signed(HOLDINGS.demat, {}), signed(HOLDINGS.portfolio, { exchange_code: 'NSE', from_date: '2000-01-01T06:00:00.000Z', to_date: timestamp })])
    send(res, 200, { demat, portfolio })
  }

  /** What was bought and sold from one day to another on one exchange. */
  const trades: Handler = async (req, res) => {
    const s = signer(req, res)
    if (!s) return
    const q = new URL(req.url ?? '', 'http://relay').searchParams
    const exchange = q.get('exchange') ?? '', from = q.get('from') ?? '', to = q.get('to') ?? ''
    if ([...q.keys()].length !== 3 || !['NSE', 'BSE'].includes(exchange) || !isDay(from) || !isDay(to) || from > to) return refuse(res, 400, 'request', 'Give exchange (NSE or BSE), from and to.')
    send(res, 200, await s.signed(HOLDINGS.trades, { from_date: `${from}T06:00:00.000Z`, to_date: `${to}T06:00:00.000Z`, exchange_code: exchange, product_type: '', action: '', stock_code: '' }))
  }

  /**
   * ICICI returns the browser to the redirect URL with a POST (a static page answers that with HTTP 405), carrying the
   * one-time code as `apisession` in the query string and possibly the form body. Take the code from either, and send
   * the browser on to the app with a plain GET under a different parameter name so a rewrite cannot loop.
   * It only ever redirects to this app's own root, and a malformed code just lands on the app without one.
   */
  const callback: Handler = async (req, res) => {
    let code: string | null = null
    const take = (params: URLSearchParams) => {
      for (const [k, v] of params) if (!code && k.toLowerCase().replace(/_/g, '') === 'apisession' && v) code = v
    }
    take(new URL(req.url ?? '', 'http://relay').searchParams)
    if (!code && req.method === 'POST') {
      try {
        const pre = (req as { body?: unknown }).body
        if (typeof pre === 'string') take(new URLSearchParams(pre))
        else if (pre && typeof pre === 'object') take(new URLSearchParams(Object.entries(pre as Record<string, unknown>).filter(([, v]) => typeof v === 'string') as [string, string][]))
        else take(await readForm(req))
      } catch { /* no usable body */ }
    }
    res.statusCode = 303
    res.setHeader('location', code && CREDENTIAL.test(code) ? `/?breeze_session=${encodeURIComponent(code)}` : '/')
    res.setHeader('cache-control', 'no-store')
    res.setHeader('referrer-policy', 'no-referrer')
    res.end()
  }

  return { ping, session, history, holdings, callback }
}

/** The secret key is only used on a deployment whose sign-in asks for a 6-digit code. */
export const holdingsSetup = (env: Record<string, string | undefined>): { secret: string } | { why: string } => {
  if (!holdingsAllowed(env)) return { why: 'Turn on the 6-digit sign-in code first (TOTP_SECRET).' }
  return env.BREEZE_SECRET_KEY ? { secret: env.BREEZE_SECRET_KEY } : { why: 'BREEZE_SECRET_KEY is not set in the Vercel project.' }
}

/**
 * The relay as the Vercel functions run it. A deployed copy is a public URL, so on Vercel every call that reaches ICICI needs
 * the signed-in cookie from /api/auth. Local runs (no VERCEL variable) are only reachable from this machine and need none.
 */
export const deployedRelay = (env: Record<string, string | undefined> = process.env) =>
  createRelay(env.VERCEL
    ? {
        holdings: holdingsSetup(env),
        authorize: req => hasSession(req, env), authHint: env.APP_PASSWORD ? 'Sign in under Settings, Your devices first.' : 'This deployment has no APP_PASSWORD set, so nobody can sign in. Set it in the Vercel project.' }
    : {})
