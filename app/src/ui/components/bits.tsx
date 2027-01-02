import type { ReactNode } from 'react'
import { isMarketOpen, nextOpen, type Phase } from '../../domain/time'
import { STRATEGIES } from '../../domain/trade'
import { testedWords } from '../../domain/words'
import { setSource, star, unstar } from '../../stores/app'
import { useCurrentEntry } from '../../stores/connection'
import { loadMarket, useLive } from '../../stores/live'
import { useMarket } from '../../stores/market'
import { go, useNav } from '../../stores/nav'
import { useWatchlist } from '../../stores/watchlist'
import { dateMs, dayLong, pct, timeOnly, tone } from '../format'
import { useLiveSince, usePhase } from '../hooks'
import { Icon } from './icon'
import { Empty } from './parts'

export function PageTitle({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div>
      <h1 className="text-do font-semibold text-balance">{title}</h1>
      {children && <p className="mt-1.5 text-quiet">{children}</p>}
    </div>
  )
}

const PHASES: Record<Phase, string> = { 'pre-open': 'Pre-open', open: 'Open', closing: 'Closing', closed: 'Closed', holiday: 'Holiday' }

/** What the market is doing. Leads to the list of holidays. */
function PhaseChip() {
  const phase = usePhase()
  const now = Date.now()
  const more = phase === 'closing' ? 'Closing auction, until about 15:40' : phase === 'open' ? null : `Opens ${dayLong(nextOpen(now))}, 09:15`
  const words = `Market: ${PHASES[phase]}${more ? `. ${more}` : ''}`
  return (
    <button className="flex min-h-11 shrink-0 items-center" aria-label={words} title={words} onClick={() => go('settings', 'data')}>
      <span className={`rounded-xl bg-soft px-2.5 py-0.5 text-small font-semibold ${phase === 'open' ? 'text-ink' : 'text-quiet'}`}>{PHASES[phase]}</span>
    </button>
  )
}

/** Always visible: whether the market is open, what the prices on screen are, and from when. */
export function DataLine() {
  const feed = useLive(s => s.feed)
  const loading = useLive(s => s.marketStatus === 'loading')
  const benchmark = useLive(s => s.benchmark)
  const published = useMarket(s => s.publishedDate)
  const entry = useCurrentEntry()
  const live = useLiveSince()
  const waiting = feed.mode === 'live' && !live && isMarketOpen(Date.now())
  const day = benchmark && feed.mode !== 'demo' ? `${dayLong(benchmark.asOf)}, last close` : published ? `${dayLong(dateMs(published))}, after the close` : 'End-of-day prices'
  const text = loading ? 'Loading prices…' : {
    demo: 'Demo prices, not real', eod: published ? `${dayLong(dateMs(published))}, after the close` : 'End-of-day prices',
    live: live ? `Live from ${entry?.short}, ${timeOnly(live)}` : waiting ? `Connecting to ${entry?.short}…` : day,
    cached: `Saved prices, ${entry?.short ?? 'broker'} not connected`, stale: feed.updatedAt ? `Stale, last price at ${timeOnly(feed.updatedAt)}` : 'Some prices could not be updated', none: 'No prices loaded',
  }[feed.mode]
  const warn = !loading && ['demo', 'cached', 'stale', 'none'].includes(feed.mode)
  return (
    <span className={`flex min-w-0 items-center gap-2 text-small ${warn ? 'text-ink' : 'text-quiet'}`} title={feed.message ?? undefined}>
      <PhaseChip />
      <span className="truncate">{text}</span>
    </span>
  )
}

/** Explains degraded states and load progress; renders nothing when everything is healthy. */
export function FeedBanner() {
  const feed = useLive(s => s.feed)
  const status = useLive(s => s.marketStatus)
  const onSource = useNav(s => s.route === 'settings' && s.sub === 'source')
  const entry = useCurrentEntry()
  if (status === 'loading' && feed.progress) {
    const done = Math.round((feed.progress.done / feed.progress.total) * 100)
    return (
      <div className="card mb-3">
        <div className="flex justify-between gap-3 text-small"><span>Loading {entry?.short} history, {feed.progress.done} of {feed.progress.total}. Requests are paced to stay inside the free plan&rsquo;s limits.</span><span className="text-quiet">{done}%</span></div>
        <Progress value={done / 100} />
      </div>
    )
  }
  if (feed.mode === 'demo' || feed.mode === 'eod' || feed.mode === 'live' || (!feed.message && feed.mode !== 'none')) return null
  // A full-page empty state already explains a failed load; the banner would only repeat it.
  if (status === 'loading' || status === 'error') return null
  return (
    <div className="mb-3 flex flex-wrap items-center gap-x-4 notice text-small">
      <span className="min-w-52 flex-1 py-1">{feed.message ?? 'No market data.'}</span>
      {!onSource && <button className="btn-text" onClick={() => go('settings', 'source')}>Price source</button>}
      <button className="btn-text" onClick={() => void loadMarket()}>Try again</button>
    </div>
  )
}

export const Progress = ({ value }: { value: number }) => (
  <div className="mt-2 h-2 bg-line"><div className="h-full bg-ink" style={{ width: `${Math.round(value * 100)}%` }} /></div>
)

/** Shown instead of a page's content when no market data could be loaded. */
export function NoData({ why }: { why?: string }) {
  const error = useLive(s => s.marketError)
  const entry = useCurrentEntry()
  return (
    <Empty title="No prices to show">
      {why ?? error ?? 'Nothing has been loaded yet.'}
      <div className="mt-4 flex flex-wrap gap-2">
        <button className="btn btn-primary" onClick={() => go('settings', 'source')}>Choose a price source</button>
        {!entry?.synthetic && <button className="btn" onClick={() => void setSource('demo')}>Use demo data</button>}
      </div>
    </Empty>
  )
}

/** A change over a day, always with its sign. */
export const Change = ({ value }: { value: number }) => <span className={`text-small font-semibold tabular-nums ${tone(value)}`}>{pct(value)}</span>

export const Score = ({ value }: { value: number | null }) => (
  <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-soft text-small font-semibold" title="Setup score, out of 100. Not a probability of profit." aria-label={value === null ? 'No score' : `Score ${Math.round(value)} of 100`}>{value === null ? '–' : Math.round(value)}</span>
)

function path(values: number[], w: number, h: number, pad: number) {
  const min = Math.min(...values)
  const span = Math.max(...values) - min || 1
  return values.map((v, i) => `${i ? 'L' : 'M'}${((i / (values.length - 1)) * w).toFixed(1)} ${(h - pad - ((v - min) / span) * (h - 2 * pad)).toFixed(1)}`).join('')
}
const trend = (v: number[]) => (v[v.length - 1] >= v[0] ? 'text-ahead' : 'text-behind')

/** `plain` leaves out the colour, where a rise is neither good nor bad news. */
export function Sparkline({ values, plain }: { values: number[]; plain?: boolean }) {
  if (values.length < 2) return null
  return <svg viewBox="0 0 56 28" className={`h-7 w-14 shrink-0 max-[359px]:hidden ${plain ? 'text-quiet' : trend(values)}`} aria-hidden><path d={path(values, 56, 28, 2)} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" /></svg>
}
/** The same, as wide as its space and filled. */
export function AreaLine({ values }: { values: number[] }) {
  if (values.length < 2) return null
  const d = path(values, 390, 120, 5)
  return (
    <svg viewBox="0 0 390 120" preserveAspectRatio="none" className={`block h-28 w-full ${trend(values)}`} aria-hidden>
      <path d={`${d}V120H0Z`} fill="currentColor" opacity=".12" /><path d={d} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
    </svg>
  )
}

export function StarButton({ instrumentId, source }: { instrumentId: string; source: string }) {
  const on = useWatchlist(s => s.shortlist.some(x => x.instrumentId === instrumentId))
  return (
    <button className="icon-btn" aria-label={on ? 'Remove from your stocks' : 'Add to your stocks'} aria-pressed={on} onClick={() => void (on ? unstar(instrumentId) : star(instrumentId, source))}>
      <Icon name="star" fill={on ? 'currentColor' : 'none'} />
    </button>
  )
}

/** Numbers with their names, two to a row. */
export const Facts = ({ items }: { items: (readonly [name: string, value: string, tone?: string] | null | false)[] }) => (
  <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-3">
    {items.map(i => i && <div key={i[0]}><dt className="label">{i[0]}</dt><dd className={`font-semibold ${i[2] ?? ''}`}>{i[1]}</dd></div>)}
  </dl>
)

/** `test`: on the page that shows a test on past data. */
export const Disclaimer = ({ test }: { test?: boolean }) => (
  <p className="pt-4 text-small text-quiet">
    {test ? 'What worked on past data may not work again. This is not investment advice.' : `Suggestions from fixed rules, not investment advice. ${testedWords(STRATEGIES)}`} A stop does not guarantee the price you get out at. Charts by TradingView.
  </p>
)

/** The same company can trade at different prices on NSE and BSE. */
export const exchangeOf = (id: string): 'NSE' | 'BSE' => (id.startsWith('BSE:') ? 'BSE' : 'NSE')
