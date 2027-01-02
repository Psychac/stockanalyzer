import { useEffect, useRef, useState } from 'react'
import { explainHoldings, type Explained } from '../../domain/tradeHistory'
import { istDate } from '../../domain/time'
import { company } from '../../domain/words'
import { PROVIDERS } from '../../providers/registry'
import type { BreezeSession } from '../../providers/breeze/session'
import { fetchTrades, walkTrades, type TradeExchange, type TradeWalk } from '../../providers/breeze/trades'
import { useConfig } from '../../stores/config'
import { fetchFrom } from '../../stores/holdings'
import { loadMarketData, marketSet } from '../../stores/market'
import { errText } from '../../stores/problems'
import { dateMs, dateOnly } from '../format'

const day = (d: string) => dateOnly(dateMs(d))
const many = (n: number, one: string) => `${n.toLocaleString('en-IN')} ${one}${n === 1 ? '' : 's'}`
interface Found { walks: { exchange: TradeExchange; walk: TradeWalk }[]; stocks: Explained[]; sold: number }

/** How far back ICICI's trade list goes, and whether it explains the shares held now. Only looks: nothing is saved. */
export function TradesCheck({ session }: { session: BreezeSession }) {
  const [doing, setDoing] = useState<string | null>(null)
  const [found, setFound] = useState<Found | null>(null)
  const [error, setError] = useState<string | null>(null)
  const open = useRef(true)
  useEffect(() => { open.current = true; return () => { open.current = false } }, [])

  async function check() {
    setError(null)
    setFound(null)
    setDoing('Getting your holdings…')
    try {
      const [held] = await Promise.all([fetchFrom(PROVIDERS.get('breeze')!), loadMarketData(['NSE', 'BSE'])])
      const walks: Found['walks'] = []
      for (const exchange of ['NSE', 'BSE'] as const) {
        const walk = await walkTrades((from, to) => {
          if (!open.current) throw new Error('Closed')
          return fetchTrades(session, exchange, from, to)
        }, istDate(Date.now()), (from, n) => setDoing(`${exchange}: back to ${day(from)}, ${many(n, 'trade')} so far`))
        walks.push({ exchange, walk })
      }
      const trades = walks.flatMap(w => w.walk.trades)
      const stocks = explainHoldings(held.map(h => ({ code: h.code, instrumentId: h.stock?.instrumentId ?? null, name: h.stock ? company(h.stock.name) : h.code, quantity: h.quantity })), trades, id => marketSet(id)?.events, useConfig.getState().values.bets.splitPct)
      const codes = new Set(held.map(h => h.code))
      setFound({ walks, stocks, sold: new Set(trades.filter(t => !codes.has(t.code)).map(t => t.code)).size })
    } catch (e) { if (open.current) setError(errText(e)) }
    setDoing(null)
  }

  const good = found?.stocks.filter(s => s.matches) ?? [], bad = found?.stocks.filter(s => !s.matches) ?? []
  const charged = found?.walks.some(w => w.walk.trades.some(t => t.chargesPaise > 0))
  return (
    <div className="inset">
      <div className="flex items-center justify-between gap-3">
        <span className="label">Purchase dates check</span>
        <button className="btn" disabled={doing !== null} onClick={() => void check()}>{doing ? 'Checking…' : 'Run check'}</button>
      </div>
      <p className="mt-2" role="status">{doing ?? error ?? (found ? 'Done. Nothing was saved.' : 'Reads your past trades from ICICI and sees whether they explain the shares you hold now. Nothing is saved. It can take a few minutes, so keep this page open.')}</p>
      {found && (
        <div className="mt-2 space-y-2">
          <p className="text-ink">{good.length} of {many(found.stocks.length, 'stock')} explained by your trades.</p>
          <ul className="space-y-1">
            {found.walks.map(({ exchange, walk: w }) => (
              <li key={exchange}>
                <span className="text-ink">{exchange}: {w.trades.length ? `${many(w.trades.length, 'trade')}, the oldest on ${day(w.trades.reduce((a, t) => (t.date < a ? t.date : a), w.trades[0].date))}` : 'no trades'}.</span>{' '}
                {w.stopped ? `ICICI refused everything before ${day(w.askedFrom)}: ${w.failed.at(-1)!.why}.` : `Asked back to ${day(w.askedFrom)}, ${w.days} days at a time.`}
                {!w.stopped && w.failed.length > 0 && ` ${many(w.failed.length, 'request')} failed: ${w.failed[0].why}.`}
                {w.unread > 0 && ` ${many(w.unread, 'row')} could not be read.`}
              </li>
            ))}
          </ul>
          <p>{many(found.sold, 'stock')} you no longer hold. Charges are {charged ? 'given' : 'not given'}.</p>
          {bad.length > 0 && (
            <>
              <h3 className="font-semibold text-ink">Not explained</h3>
              <ul className="space-y-1">{bad.map(s => <li key={s.code}><span className="text-ink">{s.name}</span>: you hold {s.held.toLocaleString('en-IN')}, the trades give {s.fromTrades.toLocaleString('en-IN')}{s.short > 0 && `, and ${s.short.toLocaleString('en-IN')} sold without a purchase`}</li>)}</ul>
            </>
          )}
          {good.length > 0 && (
            <>
              <h3 className="font-semibold text-ink">Explained</h3>
              <ul className="space-y-1">{good.map(s => <li key={s.code}><span className="text-ink">{s.name}</span>: {many(s.held, 'share')}{s.since && `, the oldest from ${day(s.since)}`}</li>)}</ul>
            </>
          )}
        </div>
      )}
    </div>
  )
}
