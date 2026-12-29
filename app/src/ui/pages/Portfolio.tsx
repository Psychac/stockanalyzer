import { useEffect, useMemo, useState } from 'react'
import { worth, worthOf, type Position } from '../../domain/holdings'
import { istDate } from '../../domain/time'
import { company } from '../../domain/words'
import { useCurrentEntry } from '../../stores/connection'
import { followedExchanges, useHoldings } from '../../stores/holdings'
import { useLive } from '../../stores/live'
import { loadMarketData, useMarket } from '../../stores/market'
import { go } from '../../stores/nav'
import { openMarketStock } from '../../stores/stocks'
import { useSync } from '../../stores/sync'
import { Change, Disclaimer, Empty } from '../components/bits'
import { EntrySheet } from '../components/EntrySheet'
import { ImportSheet } from '../components/ImportSheet'
import { PROVIDERS } from '../../providers/registry'
import type { ProviderEntry } from '../../providers/entry'
import { missingWords } from '../components/HoldingCard'
import { dateOnly, dayLong, pct, price, rupees, tone } from '../format'
import { heldSet } from '../hooks'

interface Row { p: Position; last: { price: number; at: number } | null }

export function PortfolioPage() {
  const { positions, open } = useHoldings()
  const [adding, setAdding] = useState(false)
  const [from, setFrom] = useState<ProviderEntry | null>(null)
  const demo = !!useCurrentEntry()?.synthetic
  const loading = useMarket(s => s.market.status === 'loading')
  // What heldSet reads.
  const sets = useLive(s => s.sets)
  const extras = useLive(s => s.extras)
  const counts = useMarket(s => s.market.counts)
  const rows = useMemo(() => positions.filter(p => p.quantity > 0 || p.short > 0).map((p): Row => {
    const c = heldSet(p.instrumentId)?.candles.at(-1)
    return { p, last: c ? { price: c.c, at: c.t } : null }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [positions, sets, extras, counts])
  const wanted = followedExchanges().filter(ex => counts[ex] === undefined).join()
  useEffect(() => { if (wanted) void loadMarketData(wanted.split(',') as ('NSE' | 'BSE')[]) }, [wanted])

  if (!open && !rows.length) return <Locked known={open === false} />
  const add = (
    <div className="mt-4 flex flex-wrap justify-center gap-2 wide:justify-start">
      <button className="btn btn-primary" onClick={() => setAdding(true)}>Add a stock you own</button>
      {PROVIDERS.list.filter(p => p.holdings).map(p => <button key={p.id} className="btn" onClick={() => setFrom(p)}>Import from {p.holdings!.account}</button>)}
    </div>
  )
  const sheet = adding ? <EntrySheet onClose={() => setAdding(false)} /> : from && <ImportSheet from={from} onClose={() => setFrom(null)} />
  if (!rows.length) return <><Empty title="Add your first holding">Enter what you own by hand or import it, and see here what it is worth. Only you can see it.{add}</Empty>{sheet}</>

  const priced = rows.filter((r): r is Row & { last: NonNullable<Row['last']> } => !!r.last && r.p.quantity > 0)
  const sum = (f: (r: typeof priced[number]) => number) => priced.reduce((n, r) => n + f(r), 0)
  const total = worth(sum(r => worthOf(r.p, r.last.price).valuePaise), sum(r => r.p.costPaise))
  const newest = Math.max(...priced.map(r => r.last.at))
  const without = rows.filter(r => r.p.quantity > 0).length - priced.length
  const accounts = [...new Set(rows.map(r => r.p.account))]
  return (
    <>
      <section aria-label="Total" className="px-1">
        <h1 className="text-sm text-mute">Your holdings</h1>
        {priced.length > 0 ? (
          <>
            <p className="text-[40px] font-semibold leading-tight tracking-[-0.02em]">{rupees(total.valuePaise / 100)}</p>
            <p className={`font-semibold ${tone(total.gainPaise)}`}>{total.gainPaise < 0 ? 'Down' : 'Up'} {rupees(Math.abs(total.gainPaise) / 100)}{total.gainPct !== null && `, ${pct(total.gainPct)}`}</p>
            <p className="text-[13px] text-mute">Prices of {dayLong(newest)}. You paid {rupees(sum(r => r.p.costPaise) / 100)}, without charges.{demo && ' Real prices, also while the rest of the app shows demo ones.'}</p>
          </>
        ) : <p className="mt-1 text-mute">{loading ? 'Loading prices…' : 'No prices for these stocks yet.'}</p>}
        {without > 0 && !loading && priced.length > 0 && <p className="mt-2 rounded-xl bg-hint p-3 text-sm">{without === 1 ? 'One stock has' : `${without} stocks have`} no price in the market data, so the total leaves {without === 1 ? 'it' : 'them'} out.</p>}
      </section>
      {accounts.map(a => {
        const own = rows.filter(r => r.p.account === a)
        return (
          <section key={a} className="card mt-3">
            <div className="flex items-baseline justify-between gap-3"><h2 className="card-title truncate">{a}</h2><span className="shrink-0 text-[13px] text-mute">Changed {dateOnly(Math.max(...own.map(r => r.p.updatedAt)))}</span></div>
            <ul>{own.map(r => <li key={r.p.instrumentId}><HoldingRow {...r} newest={newest} loading={loading} /></li>)}</ul>
          </section>
        )
      })}
      {add}
      {sheet}
      <Disclaimer />
    </>
  )
}

function HoldingRow({ p, last, newest, loading }: Row & { newest: number; loading: boolean }) {
  const w = last && worthOf(p, last.price)
  return (
    <button className="row" onClick={() => void openMarketStock(p.instrumentId)}>
      <span className="min-w-0 flex-1 py-2">
        <span className="line-clamp-2 text-base font-semibold leading-snug">{company(p.name)}</span>
        <span className="note block">{p.short > 0 ? missingWords(p.short) : `${p.quantity.toLocaleString('en-IN')} at ${price(p.costPaise / 100 / p.quantity)}`}{last && istDate(last.at) !== istDate(newest) && `, price of ${dayLong(last.at)}`}</span>
      </span>
      {w && p.quantity > 0 ? <span className="shrink-0 text-right"><span className="block text-base font-semibold">{rupees(w.valuePaise / 100)}</span>{w.gainPct !== null && <Change value={w.gainPct} />}</span>
        : p.quantity > 0 && <span className="shrink-0 text-[13px] text-mute">{loading ? 'Loading…' : 'No price'}</span>}
    </button>
  )
}

/** Holdings are private, so they wait until the app is properly locked. */
function Locked({ known }: { known: boolean }) {
  const status = useSync(s => s.status)
  if (!known && (status === 'off' || status === 'syncing')) return <p className="px-1 text-mute">Checking…</p>
  return (
    <Empty title={known ? 'One step before your holdings' : 'Sign in to see your holdings'}>
      {known ? 'Holdings are private, so signing in must first need a 6-digit code as well as the password. The steps are in the README, under "The 6-digit code".'
        : 'They are kept in your private database, and are the same on all your devices.'}
      {!known && <div className="mt-4"><button className="btn btn-primary" onClick={() => go('more', 'devices')}>Your devices</button></div>}
    </Empty>
  )
}
