import { istDate } from '../../domain/time'
import type { BrokerTrade } from '../../domain/tradeHistory'
import type { TradeList } from '../entry'
import { ProviderError } from '../errors'
import type { RateLimiter } from '../rateLimiter'
import { limiter } from './client'
import { HELPER, HELPER_MISSING, helperHeaders, relayRefusal, type BreezeSession } from './session'

type FetchFn = (input: string, init?: RequestInit) => Promise<Response>
export type TradeExchange = 'NSE' | 'BSE'
interface Answer { Success?: unknown; Status?: number; Error?: string | null }
export interface TradePage { trades: BrokerTrade[]; /** Rows that could not be read. */ unread: number }

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
/** "05-Feb-2025" as "2025-02-05". */
function dayOf(v: unknown): string | null {
  const m = /^(\d{1,2})-([a-z]{3})-(\d{4})/i.exec(typeof v === 'string' ? v.trim() : '')
  const month = m ? MONTHS.indexOf(m[2].toLowerCase()) + 1 : 0
  return m && month ? `${m[3]}-${String(month).padStart(2, '0')}-${m[1].padStart(2, '0')}` : null
}
const num = (v: unknown) => { const n = typeof v === 'string' && v.trim() ? Number(v.replace(/,/g, '')) : v; return typeof n === 'number' && Number.isFinite(n) ? n : null }

/**
 * Shares bought and sold. Futures and options are left out. `average_cost` is, despite its name, what all the shares of the trade cost
 * together: seen in a real account on 2 Jan 2027, where 1 share was 1,570 and 5 on the same day 7,900.
 */
export function parseTrades(rows: unknown[]): TradePage {
  const trades: BrokerTrade[] = []
  let unread = 0
  for (const r of rows as Record<string, unknown>[]) {
    if (r.expiry_date || r.strike_price || /^(futures|options)/i.test(String(r.product_type ?? ''))) continue
    const code = typeof r.stock_code === 'string' ? r.stock_code.trim() : '', date = dayOf(r.trade_date), quantity = num(r.quantity), total = num(r.average_cost)
    const side = /^b/i.test(String(r.action ?? '')) ? 'buy' : /^s/i.test(String(r.action ?? '')) ? 'sell' : null
    if (!code || !date || !side || total === null || total < 0 || quantity === null || quantity <= 0 || !Number.isInteger(quantity)) { unread++; continue }
    trades.push({ code, side, date, quantity, amountPaise: Math.round(total * 100), chargesPaise: Math.round(((num(r.brokerage_amount) ?? 0) + (num(r.total_taxes) ?? 0)) * 100) })
  }
  return { trades, unread }
}

/** The trades from one day to another, both included, through this app's own server, which signs the request. */
export async function fetchTrades(s: BreezeSession, exchange: TradeExchange, from: string, to: string, lim: RateLimiter = limiter, fetchFn: FetchFn = (i, init) => fetch(i, init)): Promise<TradePage> {
  await lim.take()
  let res: Response
  try { res = await fetchFn(`${HELPER}/holdings?${new URLSearchParams({ exchange, from, to })}`, { cache: 'no-store', headers: { 'X-SessionToken': s.sessionToken, apikey: s.appKey, ...helperHeaders() } }) } catch { throw new ProviderError('Could not reach the server.', 'network') }
  const body = (await res.json().catch(() => null)) as (Answer & { relayError?: string; message?: string }) | null
  if (body === null) throw new ProviderError(HELPER_MISSING, 'api')
  const refused = relayRefusal(body, res.status)
  // Every later request would be refused too.
  if (refused) throw new ProviderError(refused.message, 'auth')
  if (Array.isArray(body.Success)) return parseTrades(body.Success)
  const why = body.Error ?? `HTTP ${res.status}`
  if (/no (data|record|trade)/i.test(why)) return { trades: [], unread: 0 }
  if (res.status === 429 || /limit exceed|too many/i.test(why)) throw new ProviderError('Breeze allows no more requests for now. Try again later.', 'rate')
  if (res.status === 401 || body.Status === 401 || /checksum|session|public key|unauthori/i.test(why)) throw new ProviderError(`Breeze refused: ${why}. Log in to Breeze again. If it stays, check BREEZE_SECRET_KEY in Vercel.`, 'auth')
  throw new ProviderError(why, 'api')
}

export interface TradeWalk extends TradePage {
  /** The first day asked for. */
  askedFrom: string
  /** How many days one request could cover. */
  days: number
  /** Days that gave an error, newest first, with the reason. */
  failed: { from: string; to: string; why: string }[]
  /** It stopped because of errors, and not because there were no more trades. */
  stopped: boolean
}
const addDays = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10)
/** Before ICICI Direct began. */
const FIRST = '2000-01-01'
const MONTH = 30, SHORT = 10, QUIET_DAYS = 1096

/**
 * All trades, newest first, a month at a time. ICICI does not say how far back they go or how many days one request may cover (its
 * order list takes 10), so a month that fails is asked for again in pieces of 10 days. It ends after three years without a trade, with one
 * request for everything before, or after three failures in a row. `proven`: a month is known to work, so finding nothing means nothing is there.
 */
export async function walkTrades(ask: (from: string, to: string) => Promise<TradePage>, today: string, onProgress: (from: string, found: number) => void = () => {}, proven = false): Promise<TradeWalk> {
  const walk = async (start: number, quietDays: number): Promise<TradeWalk> => {
    const w: TradeWalk = { trades: [], unread: 0, askedFrom: today, days: start, failed: [], stopped: false }
    const take = async (from: string, to: string): Promise<boolean> => {
      const page = await ask(from, to)
      // Only what was asked for, so that no trade can be counted in two requests.
      const mine = page.trades.filter(t => t.date >= from && t.date <= to)
      w.trades.push(...mine)
      w.unread += page.unread
      return mine.length > 0 || page.unread > 0
    }
    let to = today, last = today, failures = 0
    while (to >= FIRST) {
      let from = addDays(to, 1 - w.days)
      try {
        let found: boolean
        try { found = await take(from, to) } catch (e) {
          if (!(e instanceof ProviderError) || e.kind === 'auth' || e.kind === 'rate') throw e
          // Once more, and shorter if it was a month. What works stays for the rest.
          const shorter = addDays(to, 1 - SHORT)
          found = await take(shorter, to)
          w.days = SHORT
          from = shorter
        }
        failures = 0
        if (found) last = from
      } catch (e) {
        if (!(e instanceof ProviderError) || e.kind === 'auth' || e.kind === 'rate') throw e
        w.failed.push({ from, to, why: e.message })
        if (++failures === 3) { w.stopped = true; break }
      }
      w.askedFrom = from
      onProgress(from, w.trades.length)
      to = addDays(from, -1)
      if (Date.parse(last) - Date.parse(to) > quietDays * 86_400_000) {
        // A long pause in trading is possible. Not every answer to so long a time can be trusted, so an error here means nothing.
        try { if (to >= FIRST && await take(FIRST, to)) w.askedFrom = FIRST } catch (e) { if (e instanceof ProviderError && e.kind === 'auth') throw e }
        break
      }
    }
    return w
  }
  const months = await walk(MONTH, QUIET_DAYS)
  // Nothing at all may also mean that a month is too long to ask for. A year in short pieces tells.
  if (proven || months.trades.length || months.unread || months.stopped || months.days === SHORT) return months
  const pieces = await walk(SHORT, 365)
  return pieces.trades.length ? walk(SHORT, QUIET_DAYS) : months
}

/** Everything bought and sold on both exchanges. About a minute, as Breeze limits the requests. */
export async function allTrades(s: BreezeSession, onProgress: (from: string, found: number) => void, ask: typeof fetchTrades = fetchTrades): Promise<TradeList> {
  const today = istDate(Date.now())
  const nse = await walkTrades((a, b) => ask(s, 'NSE', a, b), today, onProgress)
  const bse = await walkTrades((a, b) => ask(s, 'BSE', a, b), today, (from, n) => onProgress(from, nse.trades.length + n), nse.trades.length > 0 && nse.days === MONTH)
  const failed = [...nse.failed, ...bse.failed], unread = nse.unread + bse.unread
  const note = [failed.length && `ICICI did not answer for some days before ${failed[0].to} (${failed[0].why}).`, unread && `${unread} of the trades could not be read.`].filter(Boolean).join(' ')
  return { trades: [...nse.trades, ...bse.trades], note: note || null }
}
