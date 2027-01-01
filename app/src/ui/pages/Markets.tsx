import { useEffect, useMemo, useState } from 'react'
import { STATUSES, type ShortlistItem } from '../../db/db'
import { marks } from '../../domain/board'
import { circuitLock, lockMark } from '../../domain/circuit'
import { watchMark } from '../../domain/surveillance'
import { exact } from '../../domain/buying'
import { STRATEGIES } from '../../domain/trade'
import { breadthWords, company, marketWords, say, testedWords } from '../../domain/words'
import { istDate } from '../../domain/time'
import { isBehind, isGauge, type IndexLevel } from '../../indices'
import { pulseFromSets } from '../../market/pulse'
import type { ExchangePulse, PulseMover } from '../../market/client'
import { staleNote } from '../../market/freshness'
import { isSynthetic } from '../../providers/registry'
import { useCurrentEntry } from '../../stores/connection'
import { useLive } from '../../stores/live'
import { isFundAt, listingFor, useMarket, watchFor } from '../../stores/market'
import { go } from '../../stores/nav'
import { openChart, openIndex, openMarketStock } from '../../stores/stocks'
import { AreaLine, Change, Disclaimer, Empty, Icon, NoData, Segmented, Skeleton, Sparkline, exchangeOf } from '../components/bits'
import { MoodCard } from '../components/MoodCard'
import { SwipeRow } from '../components/SwipeRow'
import { restar, unstar } from '../../stores/app'
import { reportProblem } from '../../stores/problems'
import { isIndex } from '../../stores/watchlist'
import { FUNDS } from './Funds'
import { dayLong, dayMonth, pct, price, timeOnly, tone } from '../format'
import { useGroup, useLiveSince, usePrices, useTradeAlerts, useWatchRows, type WatchRow } from '../hooks'

const change = (l: Pick<IndexLevel, 'ltp' | 'prevClose'>) => (l.prevClose ? (l.ltp / l.prevClose - 1) * 100 : null)
const openStock = (id: string) => (isIndex(id) ? go('stock', id) : useLive.getState().sets.has(id) ? openChart(id) : void openMarketStock(id))

export function MarketsPage() {
  const status = useLive(s => s.marketStatus)
  const rows = useWatchRows()
  const [removed, setRemoved] = useState<{ item: ShortlistItem; name: string } | null>(null)
  const remove = (r: WatchRow) => { void unstar(r.item.instrumentId).then(() => setRemoved({ item: r.item, name: nameOf(r) }), (e: unknown) => reportProblem('Your stocks', e)) }
  if (status === 'loading') return <div className="space-y-3" aria-busy><Skeleton className="h-16" /><Skeleton className="h-52" /><Skeleton className="h-80" /></div>
  if (status === 'error') return <><TradesNeedYou /><NoData /></>
  return (
    <>
      <Indices />
      <TradesNeedYou />
      <NeedsYou rows={rows.filter(r => r.needsYou)} />
      <MoodCard />
      <Watchlist rows={rows} onRemove={remove} />
      <FundsLink />
      <WholeMarket />
      <Disclaimer />
      {removed && <Undo name={removed.name} onUndo={() => { void restar(removed.item).catch((e: unknown) => reportProblem('Your stocks', e)); setRemoved(null) }} onDone={() => setRemoved(null)} />}
    </>
  )
}

/** Real prices only, so not beside demo ones. */
function FundsLink() {
  if (useCurrentEntry()?.synthetic) return null
  return (
    <button className="card mt-3 flex w-full items-center gap-3 text-left" onClick={() => go('markets', FUNDS)}>
      <span className="min-w-0 flex-1"><span className="card-title block">ETFs</span><span className="note block">Index, gold, sector and other funds you buy like a share</span></span>
      <Icon name="next" className="size-5 text-mute" />
    </button>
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
    <div role="status" className="fixed inset-x-4 bottom-24 z-20 mx-auto flex max-w-md items-center gap-3 rounded-[14px] bg-ink py-1 pr-2 pl-4 text-sm text-on-ink shadow-xl wide:bottom-6">
      <span className="min-w-0 flex-1 truncate">Removed {name}</span>
      <button className="min-h-11 px-3 font-semibold underline underline-offset-4" onClick={onUndo}>Undo</button>
    </div>
  )
}

/** Yesterday, live now, or the time it was last live. Amber when the stocks beside it are from a later session. */
function IndexDate({ level }: { level: IndexLevel }) {
  const behind = isBehind(level, useMarket(s => s.publishedDate))
  const since = useLiveSince()
  if (level.live && !since) return <span className="text-mute">{timeOnly(level.at)}</span>
  return <span className={level.live ? 'text-up' : behind ? 'text-warn' : 'text-mute'} title={behind ? 'Older than the stock prices. The index source has not published the latest close yet.' : undefined}>{level.live ? 'live' : dayMonth(level.at)}</span>
}

function Indices() {
  const levels = useLive(s => s.indexLevels)
  const benchmark = useLive(s => s.benchmark)
  const sparks = useMarket(s => s.indexSpark)
  const pulse = useMarket(s => s.pulse)
  const demo = !!useCurrentEntry()?.synthetic
  const [all, setAll] = useState(false)

  // Demo prices never sit beside real index levels.
  const bars = demo ? benchmark?.candles : undefined
  const main: IndexLevel | undefined = bars && bars.length > 1
    ? { id: 'demo', name: 'Demo index', ltp: bars[bars.length - 1].c, prevClose: bars[bars.length - 2].c, live: false, at: bars[bars.length - 1].t }
    : demo ? undefined : levels.find(l => l.id === 'NSE:NIFTY50') ?? levels[0]
  const others = demo ? [] : levels.filter(l => l !== main)
  const shown = all ? others : others.slice(0, 3)
  const nse = pulse?.NSE
  // One sentence about both only when both are from the same day.
  const together = !demo && nse && main && !main.live && (nse.date ?? pulse?.date) === istDate(main.at)
  const behind = useMarket(s => !!main && !demo && isBehind(main, s.publishedDate))
  const words = main && marketWords({ name: main.name, changePct: change(main), live: main.live, on: behind ? dayMonth(main.at) : null, breadth: together ? nse : null })
  const x = main ? change(main) : null
  const lateExchange = useMarket(s => s.behind)
  const stale = demo ? null : staleNote(pulse?.date) ?? lateExchange

  return (
    <section aria-label="Market">
      <h1 className="px-1 text-[25px] font-semibold leading-[1.16] tracking-[-0.015em] text-balance">{words ?? 'Markets'}</h1>
      {stale && <p className="mt-3 rounded-xl bg-hint p-3 text-sm">{stale}</p>}
      {!main ? <p className="mt-2 px-1 text-mute">Index levels appear here once the shared market data provides them.</p> : (
        <button className="mt-4 block w-full text-left" disabled={demo} onClick={() => openIndex(main.id)}>
          <span className="flex flex-wrap items-baseline gap-x-2.5 px-1">
            <span className="text-sm text-mute">{main.name}</span>
            <span className="text-[26px] font-semibold leading-tight">{price(main.ltp)}</span>
            {x !== null && <span className={`font-semibold ${tone(x)}`}>{pct(x)}</span>}
            <span className="text-[13px]"><IndexDate level={main} /></span>
          </span>
          <span className="-mx-4 block wide:mx-0"><AreaLine values={bars ? bars.slice(-60).map(c => c.c) : sparks[main.id] ?? []} /></span>
        </button>
      )}
      {shown.length > 0 && (
        <div className="mt-3 grid grid-cols-3 gap-2">
          {shown.map(l => {
            const c = change(l)
            return (
              <button key={l.id} onClick={() => openIndex(l.id)} className="min-w-0 rounded-[14px] bg-panel px-3 py-2.5 text-left" title={`${l.name}, ${exchangeOf(l.id)}`}>
                <span className="block truncate text-[13px] text-mute">{l.name}</span>
                <span className="block truncate text-sm font-semibold" title={price(l.ltp)}>{l.ltp >= 1000 ? Math.round(l.ltp).toLocaleString('en-IN') : price(l.ltp)}</span>
                <span className="flex flex-wrap justify-between gap-x-1.5 text-[13px]">
                  {/* A rise in the volatility index is not good or bad news, so it has no colour. */}
                  <span className={`font-semibold ${c === null || isGauge(l.id) ? 'text-mute' : tone(c)}`}>{c === null ? '–' : pct(c)}</span>
                  {main && (l.live !== main.live || istDate(l.at) !== istDate(main.at)) && <IndexDate level={l} />}
                </span>
              </button>
            )
          })}
        </div>
      )}
      {others.length > 3 && <button className="btn-text px-1" onClick={() => setAll(!all)}>{all ? 'Fewer indices' : `All ${others.length + 1} indices`}</button>}
    </section>
  )
}

/** Only there when an open trade is at its stop or target. All of them: a stop must never be hidden behind a count. Left out beside demo prices, as trades are real. */
function TradesNeedYou() {
  const demo = !!useCurrentEntry()?.synthetic
  const alerts = useTradeAlerts()
  usePrices()
  if (demo || !alerts.length) return null
  return (
    <section aria-label="Your trades" className="mt-3 rounded-[18px] bg-hint">
      {alerts.map(({ t, kind, last, at }) => (
        <button key={t.id} className="flex w-full items-center gap-3 px-[18px] py-3 text-left" onClick={() => void openMarketStock(t.instrumentId)}>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[13px] font-semibold text-warn">{company(t.name)}{t.account === 'paper' ? ', on paper' : ''}</span>
            <span className="mt-0.5 block font-semibold leading-snug">{kind === 'stop' ? 'At or below your stop. Your plan says to sell.' : 'It has reached your next target.'}</span>
            <span className="mt-0.5 block text-[13px]">{say(last)} on {dayLong(at)}{kind === 'stop' ? `, stop ${say(t.stopPaise / 100)}` : ''}</span>
          </span>
          <Icon name="next" className="size-5 text-warn" />
        </button>
      ))}
    </section>
  )
}

/** Only there when an entry is open on a stock you follow. */
function NeedsYou({ rows }: { rows: WatchRow[] }) {
  if (!rows.length) return null
  return (
    <section aria-label="Needs you" className="mt-3 rounded-[18px] bg-hint">
      {rows.length > 1 && <h2 className="px-[18px] pt-3.5 text-[13px] font-semibold text-warn">{rows.length} stocks need you</h2>}
      {rows.slice(0, 3).map(({ item, set, plan }) => (
        <button key={item.instrumentId} className="flex w-full items-center gap-3 px-[18px] py-3 text-left" onClick={() => openStock(item.instrumentId)}>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[13px] font-semibold text-warn">{company(set!.instrument.name)}{rows.length === 1 ? ' needs you' : ''}</span>
            <span className="mt-0.5 block font-semibold leading-snug">{plan!.kind} entry is open. Buy {plan!.high ? `for up to ${exact(plan!.high)}` : `near ${say(plan!.entry)}`}, get out below {say(plan!.stop)}.</span>
            {plan!.provisional && <span className="mt-0.5 block text-[13px]">Not final until today&rsquo;s close.</span>}
          </span>
          <Icon name="next" className="size-5 text-warn" />
        </button>
      ))}
      <p className="px-[18px] pb-3.5 text-[13px]">{testedWords(STRATEGIES)}</p>
      {rows.length > 3 && <p className="px-[18px] pb-3.5 text-[13px]">And {rows.length - 3} more, at the top of your stocks.</p>}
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
          Search for a stock or an index, or run a scanner, and tap its star. It then shows here with its price and any setup.
          <div className="mt-4"><button className="btn btn-primary" onClick={() => go('swing')}>Find stocks</button></div>
        </Empty>
      </div>
    )
  }
  const groups = STATUSES.map(s => ({ ...s, n: rows.filter(r => r.item.status === s.key).length })).filter(s => s.n > 0)
  const active = groups.some(g => g.key === group) ? group : 'all'
  const shown = active === 'all' ? rows : rows.filter(r => r.item.status === active)
  return (
    <section className="card mt-3">
      <h2 className="card-title">Your stocks</h2>
      {rows.length > 1 && (
        <div role="group" aria-label="Filter by group" className="no-bar -mx-[18px] mt-1.5 flex gap-1.5 overflow-x-auto px-[18px]">
          <button className="pill" aria-pressed={active === 'all'} onClick={() => useGroup.setState({ group: 'all' })}><span>All {rows.length}</span></button>
          {groups.map(g => <button key={g.key} className="pill" aria-pressed={active === g.key} onClick={() => useGroup.setState({ group: g.key })}><span>{g.label} {g.n}</span></button>)}
        </div>
      )}
      <ul>
        {shown.map(r => (
          <li key={r.item.instrumentId}><SwipeRow onRemove={() => onRemove(r)}>
            <button className="row" onClick={() => openStock(r.item.instrumentId)}>
              <span className="min-w-0 flex-1 py-2">
                <span className="line-clamp-2 text-base font-semibold leading-snug">{nameOf(r)}</span>
                <span className={r.needsYou ? 'block text-[13px] font-semibold leading-snug' : 'note block'}>{r.set || r.index ? r.note : loading ? 'Loading prices…' : 'Tap to load its prices'}{!r.index && marks(r.item.instrumentId, isSynthetic(r.set?.source ?? 'market') ? undefined : r.set?.instrument.board ?? listingFor(r.item.instrumentId).board, !isSynthetic(r.set?.source ?? 'market') && isFundAt(r.item.instrumentId, r.set?.instrument.name))}{!r.index && !isSynthetic(r.set?.source ?? 'market') && watchMark(watchFor(r.item.instrumentId))}{r.set && lockMark(circuitLock(r.set.candles))}</span>
              </span>
              {r.last > 0 && <>{r.spark.length > 1 && <Sparkline values={r.spark} plain={isGauge(r.item.instrumentId)} />}<span className="w-[76px] shrink-0 text-right"><span className="block text-base font-semibold">{price(r.last)}</span>{isGauge(r.item.instrumentId) ? <span className="text-[13px] font-semibold text-mute">{pct(r.changePct)}</span> : <Change value={r.changePct} />}</span></>}
            </button>
          </SwipeRow></li>
        ))}
      </ul>
      <p className="note mt-1.5 hidden pointer-coarse:block">Swipe a row left to remove it.</p>
    </section>
  )
}

/** Published by the backend for real data, worked out from the made-up stocks for demo. */
function WholeMarket() {
  const pulse = useMarket(s => s.pulse)
  const sets = useLive(s => s.sets)
  const demo = !!useCurrentEntry()?.synthetic
  const [pick, setPick] = useState<'NSE' | 'BSE'>('NSE')
  const demoPulse = useMemo(() => (demo ? pulseFromSets(sets.values()) : null), [demo, sets])
  const panels: Partial<Record<'NSE' | 'BSE', ExchangePulse>> | null = demo ? (demoPulse ? { NSE: demoPulse } : null) : pulse
  const exs = (['NSE', 'BSE'] as const).filter(e => panels?.[e])
  const ex = exs.includes(pick) ? pick : exs[0]
  const p = ex && panels?.[ex]
  if (!p) return demo ? null : <section className="card mt-3"><h2 className="card-title">The whole market</h2><p className="mt-1 text-mute">This summary appears after the next daily update.</p></section>
  const where = demo ? 'Demo stocks' : `${ex}, ${p.date ?? pulse?.date ? dayMonth(Date.parse(`${p.date ?? pulse?.date}T12:00:00+05:30`)) : 'last session'}`
  return (
    <>
      {!demo && exs.length > 1 && <div className="mt-6"><Segmented label="Exchange" value={ex} onPick={setPick} options={exs.map(e => ({ key: e, label: `Whole ${e}` }))} /></div>}
      <section className="card mt-3">
        <div className="flex items-baseline justify-between gap-3"><h2 className="card-title">{breadthWords(p.adv, p.total)}</h2><span className="shrink-0 text-[13px] text-mute">{where}</span></div>
        <div className="mt-3 mb-2 flex h-2.5 gap-[3px]" aria-hidden>
          <span className="rounded-full bg-up" style={{ flexGrow: p.adv }} />{p.unch > 0 && <span className="rounded-full bg-soft" style={{ flexGrow: p.unch }} />}<span className="rounded-full bg-down" style={{ flexGrow: p.dec }} />
        </div>
        <p className="text-sm text-mute">{p.adv.toLocaleString('en-IN')} up, {p.dec.toLocaleString('en-IN')} down, {p.unch.toLocaleString('en-IN')} flat. {p.highs} at a high, {p.lows} at a low.</p>
      </section>
      <section className="card mt-3">
        <div className="flex items-baseline justify-between gap-3"><h2 className="card-title">Biggest moves</h2><span className="shrink-0 text-[13px] text-mute">{where}</span></div>
        <div className="mt-2 grid grid-cols-2 gap-7"><Movers list={p.gainers} none="Nothing rose." /><Movers list={p.losers} none="Nothing fell." /></div>
      </section>
    </>
  )
}

const Movers = ({ list, none }: { list: PulseMover[]; none: string }) => (list.length === 0 ? <p className="text-sm text-mute">{none}</p> : (
  <ul>
    {list.slice(0, 5).map(m => (
      <li key={m.id}>
        <button className="flex min-h-12 w-full items-center justify-between gap-2 text-left text-sm" onClick={() => openStock(m.id)} title={m.name}>
          <span className="min-w-0"><span className="block truncate font-medium">{m.sym}</span><span className="block text-[13px] text-mute">{price(m.c / 100)}{m.b && marks('', m.b)}</span></span>
          <span className={`font-semibold ${tone(m.chg)}`}>{pct(m.chg, 1)}</span>
        </button>
      </li>
    ))}
  </ul>
))
