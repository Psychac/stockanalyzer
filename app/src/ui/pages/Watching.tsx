import { useEffect, useState } from 'react'
import { STATUSES, type ShortlistItem } from '../../db/db'
import { marks } from '../../domain/board'
import { circuitLock, lockMark } from '../../domain/circuit'
import { watchMark } from '../../domain/surveillance'
import { exact } from '../../domain/buying'
import { STRATEGIES } from '../../domain/trade'
import { company, say, testedWords, watchingWords } from '../../domain/words'
import { isGauge } from '../../indices'
import { isSynthetic } from '../../providers/registry'
import { useLive } from '../../stores/live'
import { isFundAt, listingFor, useMarket, watchFor } from '../../stores/market'
import { go } from '../../stores/nav'
import { setOrder } from '../../stores/order'
import { openStock } from '../../stores/stocks'
import { Change, Disclaimer, NoData, Sparkline } from '../components/bits'
import { Icon } from '../components/icon'
import { Empty, Skeleton } from '../components/parts'
import { SwipeRow } from '../components/SwipeRow'
import { restar, unstar } from '../../stores/app'
import { reportProblem } from '../../stores/problems'
import { pct, price } from '../format'
import { useGroup, useWatchRows, type WatchRow } from '../hooks'
import { SCANS } from './Scans'

/** What you follow and do not own yet, the closest to an entry first. */
export function WatchingPage() {
  const status = useLive(s => s.marketStatus)
  const rows = useWatchRows()
  const [removed, setRemoved] = useState<{ item: ShortlistItem; name: string } | null>(null)
  useEffect(() => setOrder('watching', rows.map(r => r.item.instrumentId)), [rows])
  const remove = (r: WatchRow) => { void unstar(r.item.instrumentId).then(() => setRemoved({ item: r.item, name: nameOf(r) }), (e: unknown) => reportProblem('Your stocks', e)) }
  if (status === 'loading') return <div className="space-y-3" aria-busy><Skeleton className="h-16" /><Skeleton className="h-80" /></div>
  if (status === 'error') return <NoData />
  return (
    <>
      {rows.length > 0 && <h1 className="text-say font-semibold text-balance">{watchingWords(rows.filter(r => r.needsYou).length, rows.length)}</h1>}
      <NeedsYou rows={rows.filter(r => r.needsYou)} />
      <Watchlist rows={rows} onRemove={remove} />
      <Disclaimer />
      {removed && <Undo name={removed.name} onUndo={() => { void restar(removed.item).catch((e: unknown) => reportProblem('Your stocks', e)); setRemoved(null) }} onDone={() => setRemoved(null)} />}
    </>
  )
}

const nameOf = (r: WatchRow) => r.index ?? (r.set ? company(r.set.instrument.name) : r.item.instrumentId.slice(4))
/** How long a removal can be taken back, in milliseconds. */
const UNDO_MS = 8_000
function Undo({ name, onUndo, onDone }: { name: string; onUndo: () => void; onDone: () => void }) {
  // Only the name: a second removal starts the time again.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { const t = setTimeout(onDone, UNDO_MS); return () => clearTimeout(t) }, [name])
  return (
    <div role="status" className="fixed inset-x-4 bottom-36 z-20 mx-auto flex max-w-md items-center gap-3 rounded-xl bg-ink py-1 pr-2 pl-4 text-small text-on-ink wide:bottom-6">
      <span className="min-w-0 flex-1 truncate">Removed {name}</span>
      <button className="min-h-11 px-3 font-semibold underline underline-offset-4" onClick={onUndo}>Undo</button>
    </div>
  )
}

/** Only there when an entry is open on a stock you follow. */
function NeedsYou({ rows }: { rows: WatchRow[] }) {
  if (!rows.length) return null
  return (
    <section aria-label="Open now" className="mt-3 rounded-xl bg-soft">
      {rows.slice(0, 3).map(({ item, set, plan }) => (
        <button key={item.instrumentId} className="flex w-full items-center gap-3 px-4 py-3 text-left" onClick={() => openStock(item.instrumentId)}>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-small">{company(set!.instrument.name)}</span>
            <span className="mt-0.5 block font-semibold">{plan!.kind} entry is open. Buy {plan!.high ? `for up to ${exact(plan!.high)}` : `near ${say(plan!.entry)}`}, get out below {say(plan!.stop)}.</span>
            {plan!.provisional && <span className="mt-0.5 block text-small">Not final until today&rsquo;s close.</span>}
          </span>
          <Icon name="next" className="size-5" />
        </button>
      ))}
      <p className="px-4 pb-3.5 text-small">{testedWords(STRATEGIES)}</p>
      {rows.length > 3 && <p className="px-4 pb-3.5 text-small">And {rows.length - 3} more, at the top of the list.</p>}
    </section>
  )
}

function Watchlist({ rows, onRemove }: { rows: WatchRow[]; onRemove: (r: WatchRow) => void }) {
  const { group } = useGroup()
  const loading = useMarket(s => s.market.status === 'loading')
  useMarket(s => s.surveillance) // the marks below
  if (!rows.length) {
    return (
      <div className="mt-3">
        <Empty title="Follow your first stock">
          Search for a stock or an index, or run a scan, and tap its star. It then shows here with its price and any setup.
          <div className="mt-4"><button className="btn btn-primary" onClick={() => go('market', SCANS)}>Find stocks</button></div>
        </Empty>
      </div>
    )
  }
  const groups = STATUSES.map(s => ({ ...s, n: rows.filter(r => r.item.status === s.key).length })).filter(s => s.n > 0)
  const active = groups.some(g => g.key === group) ? group : 'all'
  const shown = active === 'all' ? rows : rows.filter(r => r.item.status === active)
  return (
    <section className="card mt-3">
      {rows.length > 1 && (
        <div role="group" aria-label="Filter by group" className="no-bar -mx-5 mt-2 flex gap-1 overflow-x-auto px-5">
          <button className="pill" aria-pressed={active === 'all'} onClick={() => useGroup.setState({ group: 'all' })}><span>All {rows.length}</span></button>
          {groups.map(g => <button key={g.key} className="pill" aria-pressed={active === g.key} onClick={() => useGroup.setState({ group: g.key })}><span>{g.label} {g.n}</span></button>)}
        </div>
      )}
      <ul>
        {shown.map(r => (
          <li key={r.item.instrumentId}><SwipeRow onRemove={() => onRemove(r)}>
            <button className="row" onClick={() => openStock(r.item.instrumentId)}>
              <span className="min-w-0 flex-1 py-2">
                <span className="line-clamp-2 text-read font-semibold">{nameOf(r)}</span>
                <span className={r.needsYou ? 'block text-small font-semibold' : 'note block'}>{r.set || r.index ? r.note : loading ? 'Loading prices…' : 'Tap to load its prices'}{!r.index && marks(r.item.instrumentId, isSynthetic(r.set?.source ?? 'market') ? undefined : r.set?.instrument.board ?? listingFor(r.item.instrumentId).board, !isSynthetic(r.set?.source ?? 'market') && isFundAt(r.item.instrumentId, r.set?.instrument.name))}{!r.index && !isSynthetic(r.set?.source ?? 'market') && watchMark(watchFor(r.item.instrumentId))}{r.set && lockMark(circuitLock(r.set.candles))}</span>
              </span>
              {r.last > 0 && <>{r.spark.length > 1 && <Sparkline values={r.spark} plain={isGauge(r.item.instrumentId)} />}<span className="w-[76px] shrink-0 text-right"><span className="block text-read font-semibold">{price(r.last)}</span>{isGauge(r.item.instrumentId) ? <span className="text-small font-semibold text-quiet">{pct(r.changePct)}</span> : <Change value={r.changePct} />}</span></>}
            </button>
          </SwipeRow></li>
        ))}
      </ul>
      <p className="note mt-1.5 hidden pointer-coarse:block">Swipe a row left to remove it.</p>
    </section>
  )
}
