import type { BrokerRow } from '../../domain/importing'
import { ProviderError } from '../errors'
import { HELPER, HELPER_MISSING, helperHeaders, relayRefusal, type BreezeSession } from './session'

type FetchFn = (input: string, init?: RequestInit) => Promise<Response>
interface Answer { Success?: unknown; Status?: number; Error?: string | null }

const num = (v: unknown) => { const n = typeof v === 'string' && v.trim() ? Number(v) : v; return typeof n === 'number' && Number.isFinite(n) ? n : null }
const text = (v: unknown) => (typeof v === 'string' ? v.trim() : '')
const rowsOf = (a: Answer | null | undefined) => (Array.isArray(a?.Success) ? (a.Success as Record<string, unknown>[]) : [])

/**
 * The demat account says how many shares there are, with their ISIN; the portfolio says what they cost on average, by ICICI's own
 * stock code. Every number arrives as text. Whether an NSE share always comes with an average is not documented, so it may be null.
 */
export function parseHoldings(demat: Answer | null, portfolio: Answer | null): BrokerRow[] {
  const cost = new Map<string, { paise: number; shares: number }>()
  for (const r of rowsOf(portfolio)) {
    const shares = num(r.quantity), average = num(r.average_price), code = text(r.stock_code)
    if (!code || !shares || shares < 0 || !average || average <= 0) continue
    const c = cost.get(code) ?? { paise: 0, shares: 0 }
    cost.set(code, { paise: c.paise + shares * average * 100, shares: c.shares + shares })
  }
  return rowsOf(demat).flatMap((r): BrokerRow[] => {
    const code = text(r.stock_code), quantity = num(r.quantity)
    // Leaving a row out would look like the stock was sold, so refuse the whole answer.
    if (!code || quantity === null || quantity < 0 || !Number.isInteger(quantity)) throw new ProviderError(`Breeze gave a holding that cannot be read${code ? ` (${code})` : ''}, so nothing was imported.`, 'api')
    if (quantity === 0) return []
    const c = cost.get(code)
    return [{ code, isin: text(r.stock_ISIN) || null, quantity, averagePaise: c ? c.paise / c.shares : null }]
  })
}

/** Ask for them through this app's own server, which signs the request: the secret key never comes to the browser. */
export async function fetchHoldings(s: BreezeSession, fetchFn: FetchFn = (i, init) => fetch(i, init)): Promise<BrokerRow[]> {
  let res: Response
  try { res = await fetchFn(`${HELPER}/holdings`, { cache: 'no-store', headers: { 'X-SessionToken': s.sessionToken, apikey: s.appKey, ...helperHeaders() } }) } catch { throw new ProviderError('Could not reach the server.', 'network') }
  const body = (await res.json().catch(() => null)) as { demat?: Answer; portfolio?: Answer; Error?: string; relayError?: string; message?: string } | null
  if (body === null) throw new ProviderError(HELPER_MISSING, 'api')
  const refused = relayRefusal(body, res.status)
  if (refused) throw refused
  const { demat } = body
  if (!res.ok || !demat || !Array.isArray(demat.Success)) {
    const why = demat?.Error ?? body.Error ?? `HTTP ${res.status}`
    throw new ProviderError(`Breeze did not give the holdings: ${why}${/checksum|session|key|unauthori/i.test(why) ? '. Log in to Breeze again. If it stays, check BREEZE_SECRET_KEY in Vercel.' : ''}`, 'api')
  }
  return parseHoldings(demat, body.portfolio ?? null)
}
