import { useMemo, useState } from 'react'
import { marks } from '../../domain/board'
import { breadthWords, marketWords } from '../../domain/words'
import { istDate } from '../../domain/time'
import { isBehind, isGauge, type IndexLevel } from '../../indices'
import { pulseFromSets } from '../../market/pulse'
import type { ExchangePulse, PulseMover } from '../../market/client'
import { staleNote } from '../../market/freshness'
import { useCurrentEntry } from '../../stores/connection'
import { useLive } from '../../stores/live'
import { useMarket } from '../../stores/market'
import { go } from '../../stores/nav'
import { setOrder } from '../../stores/order'
import { openIndex, openStock } from '../../stores/stocks'
import { AreaLine, Disclaimer, NoData, exchangeOf } from '../components/bits'
import { Choice, Row, Skeleton } from '../components/parts'
import { MoodCard } from '../components/MoodCard'
import { FUNDS } from './Funds'
import { SCANS } from './Scans'
import { dayMonth, pct, price, timeOnly, tone } from '../format'
import { useLiveSince } from '../hooks'

const change = (l: Pick<IndexLevel, 'ltp' | 'prevClose'>) => (l.prevClose ? (l.ltp / l.prevClose - 1) * 100 : null)

/** How the market is, and what there is to find in it. */
export function MarketPage() {
  const status = useLive(s => s.marketStatus)
  const demo = !!useCurrentEntry()?.synthetic
  if (status === 'loading') return <div className="space-y-3" aria-busy><Skeleton className="h-16" /><Skeleton className="h-52" /><Skeleton className="h-80" /></div>
  if (status === 'error') return <NoData />
  return (
    <>
      <Indices />
      <MoodCard />
      <section className="mt-3" aria-label="Find">
        <Row leads name="Scans" second="Companies that fit a rule" onClick={() => go('market', SCANS)} />
        {/* Real prices only, so not beside demo ones. */}
        {!demo && <Row leads name="ETFs" second="Index, gold, sector and other funds you buy like a share" onClick={() => go('market', FUNDS)} />}
      </section>
      <WholeMarket />
      <Disclaimer />
    </>
  )
}

/** Yesterday, live now, or the time it was last live. Amber when the stocks beside it are from a later session. */
function IndexDate({ level }: { level: IndexLevel }) {
  const behind = isBehind(level, useMarket(s => s.publishedDate))
  const since = useLiveSince()
  if (level.live && !since) return <span className="text-quiet">{timeOnly(level.at)}</span>
  return <span className={level.live ? 'text-ink' : behind ? 'text-ink' : 'text-quiet'} title={behind ? 'Older than the stock prices. The index source has not published the latest close yet.' : undefined}>{level.live ? 'live' : dayMonth(level.at)}</span>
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
  const open = (id: string) => { setOrder('market', [main, ...others].flatMap(l => l?.id ?? [])); openIndex(id) }
  // One sentence about both only when both are from the same day.
  const together = !demo && nse && main && !main.live && (nse.date ?? pulse?.date) === istDate(main.at)
  const behind = useMarket(s => !!main && !demo && isBehind(main, s.publishedDate))
  const words = main && marketWords({ name: main.name, changePct: change(main), live: main.live, on: behind ? dayMonth(main.at) : null, breadth: together ? nse : null })
  const x = main ? change(main) : null
  const lateExchange = useMarket(s => s.behind)
  const stale = demo ? null : staleNote(pulse?.date) ?? lateExchange

  return (
    <section aria-label="Market">
      <h1 className="text-say font-semibold text-balance">{words ?? 'No index levels yet'}</h1>
      {stale && <p className="mt-3 notice">{stale}</p>}
      {!main ? <p className="mt-2 text-quiet">They appear here once the shared market data provides them.</p> : (
        <button className="mt-4 block w-full text-left" disabled={demo} onClick={() => open(main.id)}>
          <span className="flex flex-wrap items-baseline gap-x-2.5">
            <span className="text-small text-quiet">{main.name}</span>
            <span className="text-do font-semibold">{price(main.ltp)}</span>
            {x !== null && <span className={`font-semibold ${tone(x)}`}>{pct(x)}</span>}
            <span className="text-small"><IndexDate level={main} /></span>
          </span>
          <span className="-mx-5 block wide:mx-0"><AreaLine values={bars ? bars.slice(-60).map(c => c.c) : sparks[main.id] ?? []} /></span>
        </button>
      )}
      {shown.length > 0 && (
        <div className="mt-3 grid grid-cols-3 gap-2">
          {shown.map(l => {
            const c = change(l)
            return (
              <button key={l.id} onClick={() => open(l.id)} className="min-w-0 rounded-xl bg-soft px-3 py-2.5 text-left" title={`${l.name}, ${exchangeOf(l.id)}`}>
                <span className="block truncate text-small text-quiet">{l.name}</span>
                <span className="block truncate text-small font-semibold" title={price(l.ltp)}>{l.ltp >= 1000 ? Math.round(l.ltp).toLocaleString('en-IN') : price(l.ltp)}</span>
                <span className="flex flex-wrap justify-between gap-x-1.5 text-small">
                  {/* A rise in the volatility index is not good or bad news, so it has no colour. */}
                  <span className={`font-semibold ${c === null || isGauge(l.id) ? 'text-quiet' : tone(c)}`}>{c === null ? '–' : pct(c)}</span>
                  {main && (l.live !== main.live || istDate(l.at) !== istDate(main.at)) && <IndexDate level={l} />}
                </span>
              </button>
            )
          })}
        </div>
      )}
      {others.length > 3 && <button className="btn-text" onClick={() => setAll(!all)}>{all ? 'Fewer indices' : `All ${others.length + 1} indices`}</button>}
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
  if (!p) return demo ? null : <section className="card mt-3"><h2 className="card-title">The whole market</h2><p className="mt-1 text-quiet">This summary appears after the next daily update.</p></section>
  const where = demo ? 'Demo stocks' : `${ex}, ${p.date ?? pulse?.date ? dayMonth(Date.parse(`${p.date ?? pulse?.date}T12:00:00+05:30`)) : 'last session'}`
  return (
    <>
      {!demo && exs.length > 1 && <div className="mt-6"><Choice label="Exchange" value={ex} onPick={setPick} options={exs.map(e => ({ key: e, label: `Whole ${e}` }))} /></div>}
      <section className="card mt-3">
        <div className="flex items-baseline justify-between gap-3"><h2 className="card-title">{breadthWords(p.adv, p.total)}</h2><span className="shrink-0 text-small text-quiet">{where}</span></div>
        <div className="mt-3 mb-2 flex h-2.5 gap-[3px]" aria-hidden>
          <span className="bg-ahead-fill" style={{ flexGrow: p.adv }} />{p.unch > 0 && <span className="bg-line" style={{ flexGrow: p.unch }} />}<span className="bg-behind-fill" style={{ flexGrow: p.dec }} />
        </div>
        <p className="text-small text-quiet">{p.adv.toLocaleString('en-IN')} up, {p.dec.toLocaleString('en-IN')} down, {p.unch.toLocaleString('en-IN')} flat. {p.highs} at a high, {p.lows} at a low.</p>
      </section>
      <section className="card mt-3">
        <div className="flex items-baseline justify-between gap-3"><h2 className="card-title">Biggest moves</h2><span className="shrink-0 text-small text-quiet">{where}</span></div>
        <div className="mt-2 grid grid-cols-2 gap-7"><Movers list={p.gainers} none="Nothing rose." /><Movers list={p.losers} none="Nothing fell." /></div>
      </section>
    </>
  )
}

const FEW = 5
const Movers = ({ list, none }: { list: PulseMover[]; none: string }) => (list.length === 0 ? <p className="text-small text-quiet">{none}</p> : (
  <ul>
    {list.slice(0, FEW).map(m => (
      <li key={m.id}>
        <button className="flex min-h-12 w-full items-center justify-between gap-2 text-left text-small" onClick={() => { setOrder('market', list.slice(0, FEW).map(x => x.id)); openStock(m.id) }} title={m.name}>
          <span className="min-w-0"><span className="block truncate font-semibold">{m.sym}</span><span className="block text-small text-quiet">{price(m.c / 100)}{m.b && marks('', m.b)}</span></span>
          <span className={`font-semibold ${tone(m.chg)}`}>{pct(m.chg, 1)}</span>
        </button>
      </li>
    ))}
  </ul>
))
