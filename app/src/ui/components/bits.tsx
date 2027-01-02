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
import { dateMs, dayLong, pct, timeOnly } from '../format'
import { useLiveSince, usePhase } from '../hooks'

const ICONS = {
  search: <><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4" /></>,
  back: <path d="m15 5-7 7 7 7" />,
  next: <path d="m9 5 7 7-7 7" />,
  close: <path d="M6 6l12 12M18 6 6 18" />,
  star: <path d="m12 3 2.700 5.800 6.300.7-4.700 4.300 1.300 6.200L12 16.900 6.400 20l1.300-6.200L3 9.500l6.300-.7z" />,
  markets: <path d="M4 19V9M10 19V5M16 19v-7M21 19H3" />,
  portfolio: <><path d="M4 8h16v11H4zM9 8V5h6v3M4 13h16" /></>,
  swing: <path d="m3 16 5-6 4 4 8-9M15 5h5v5" />,
  more: <path d="M4 7h16M4 12h16M4 17h16" />,
  pass: <path d="m5 12 5 5 9-10" />,
  fail: <path d="M7 7l10 10M17 7 7 17" />,
  devices: <path d="M4 11a8 8 0 0 1 14-4l2 2M20 4v5h-5M20 13a8 8 0 0 1-14 4l-2-2M4 20v-5h5" />,
  data: <><ellipse cx="12" cy="6" rx="7" ry="3" /><path d="M5 6v12c0 1.700 3 3 7 3s7-1.300 7-3V6M5 12c0 1.700 3 3 7 3s7-1.300 7-3" /></>,
  source: <path d="M10 14a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-1 1M14 10a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l1-1" />,
  sizing: <><circle cx="12" cy="12" r="8" /><path d="M12 7v5l3 2" /></>,
  config: <><path d="M5 7h8M17 7h2M5 17h2M11 17h8" /><circle cx="15" cy="7" r="2" /><circle cx="9" cy="17" r="2" /></>,
  tax: <path d="M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6" />,
  appearance: <><circle cx="12" cy="12" r="4" /><path d="M12 3v2M12 19v2M3 12h2M19 12h2M6 6l1 1M17 17l1 1M18 6l-1 1M7 17l-1 1" /></>,
  backup: <path d="M6 3h8l4 4v14H6zM14 3v4h4" />,
}
export type IconName = keyof typeof ICONS
export const Icon = ({ name, className = 'size-[22px]', fill = 'none' }: { name: IconName; className?: string; fill?: string }) => (
  <svg viewBox="0 0 24 24" fill={fill} stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden className={`shrink-0 ${className}`}>{ICONS[name]}</svg>
)

export function PageTitle({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="px-1">
      <h1 className="text-[28px] font-semibold leading-tight tracking-[-0.015em] text-balance">{title}</h1>
      {children && <p className="mt-1.5 text-mute">{children}</p>}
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
    <button className="flex min-h-11 shrink-0 items-center" aria-label={words} title={words} onClick={() => go('more', 'data')}>
      <span className={`rounded-full bg-soft px-2.5 py-0.5 text-[13px] font-semibold ${phase === 'open' ? 'text-up' : 'text-mute'}`}>{PHASES[phase]}</span>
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
    <span className={`flex min-w-0 items-center gap-2 text-sm ${warn ? 'text-warn' : 'text-mute'}`} title={feed.message ?? undefined}>
      <PhaseChip />
      {live && <span className="size-2 shrink-0 animate-pulse rounded-full bg-up" />}<span className="truncate">{text}</span>
    </span>
  )
}

/** Explains degraded states and load progress; renders nothing when everything is healthy. */
export function FeedBanner() {
  const feed = useLive(s => s.feed)
  const status = useLive(s => s.marketStatus)
  const onSource = useNav(s => s.route === 'more' && s.sub === 'source')
  const entry = useCurrentEntry()
  if (status === 'loading' && feed.progress) {
    const done = Math.round((feed.progress.done / feed.progress.total) * 100)
    return (
      <div className="card mb-3">
        <div className="flex justify-between gap-3 text-sm"><span>Loading {entry?.short} history, {feed.progress.done} of {feed.progress.total}. Requests are paced to stay inside the free plan&rsquo;s limits.</span><span className="text-mute">{done}%</span></div>
        <Progress value={done / 100} />
      </div>
    )
  }
  if (feed.mode === 'demo' || feed.mode === 'eod' || feed.mode === 'live' || (!feed.message && feed.mode !== 'none')) return null
  // A full-page empty state already explains a failed load; the banner would only repeat it.
  if (status === 'loading' || status === 'error') return null
  return (
    <div className="mb-3 flex flex-wrap items-center gap-x-4 rounded-[18px] bg-hint px-[18px] py-2 text-sm">
      <span className="min-w-52 flex-1 py-1">{feed.message ?? 'No market data.'}</span>
      {!onSource && <button className="btn-text" onClick={() => go('more', 'source')}>Price source</button>}
      <button className="btn-text" onClick={() => void loadMarket()}>Try again</button>
    </div>
  )
}

export const Progress = ({ value }: { value: number }) => (
  <div className="mt-2 h-2 overflow-hidden rounded-full bg-soft"><div className="h-full rounded-full bg-ink transition-[width]" style={{ width: `${Math.round(value * 100)}%` }} /></div>
)

export function Skeleton({ className = 'h-24' }: { className?: string }) {
  return <div className={`skeleton ${className}`} />
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="card py-8 text-center">
      <h2 className="card-title">{title}</h2>
      {children && <div className="mx-auto mt-2 max-w-md text-mute">{children}</div>}
    </div>
  )
}

/** Shown instead of a page's content when no market data could be loaded. */
export function NoData({ why }: { why?: string }) {
  const error = useLive(s => s.marketError)
  const entry = useCurrentEntry()
  return (
    <Empty title="No prices to show">
      {why ?? error ?? 'Nothing has been loaded yet.'}
      <div className="mt-4 flex flex-wrap justify-center gap-2">
        <button className="btn btn-primary" onClick={() => go('more', 'source')}>Choose a price source</button>
        {!entry?.synthetic && <button className="btn" onClick={() => void setSource('demo')}>Use demo data</button>}
      </div>
    </Empty>
  )
}

/** A change, always with its sign. The bigger the move the stronger the colour, up to 3%. */
export function Change({ value }: { value: number }) {
  const strength = value === 0 ? 0 : 10 + (Math.min(Math.abs(value), 3) / 3) * 28
  const color = value === 0 ? 'var(--color-soft)' : `color-mix(in srgb, var(${value > 0 ? '--color-up' : '--color-down'}) ${strength.toFixed(0)}%, var(--color-panel))`
  return <span className="inline-block rounded-[7px] px-[7px] py-px text-[13px] font-semibold" style={{ background: color }}>{pct(value)}</span>
}

export const Score = ({ value }: { value: number | null }) => (
  <span className="grid size-10 shrink-0 place-items-center rounded-full bg-soft text-[15px] font-bold" title="Setup score, out of 100. Not a probability of profit." aria-label={value === null ? 'No score' : `Score ${Math.round(value)} of 100`}>{value === null ? '–' : Math.round(value)}</span>
)

function path(values: number[], w: number, h: number, pad: number) {
  const min = Math.min(...values)
  const span = Math.max(...values) - min || 1
  return values.map((v, i) => `${i ? 'L' : 'M'}${((i / (values.length - 1)) * w).toFixed(1)} ${(h - pad - ((v - min) / span) * (h - 2 * pad)).toFixed(1)}`).join('')
}
const trend = (v: number[]) => (v[v.length - 1] >= v[0] ? 'text-up' : 'text-down')

/** `plain` leaves out the colour, where a rise is neither good nor bad news. */
export function Sparkline({ values, plain }: { values: number[]; plain?: boolean }) {
  if (values.length < 2) return null
  return <svg viewBox="0 0 56 28" className={`h-7 w-14 shrink-0 max-[359px]:hidden ${plain ? 'text-mute' : trend(values)}`} aria-hidden><path d={path(values, 56, 28, 2)} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" /></svg>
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

/** One of a few choices, side by side. */
export function Segmented<K extends string>({ options, value, onPick, label, disabled }: { options: { key: K; label: string; hint?: string }[]; value: K; onPick: (k: K) => void; label: string; disabled?: boolean }) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-0.5 rounded-2xl bg-soft p-[3px]">
      {options.map(o => (
        <button type="button" key={o.key} aria-pressed={o.key === value} disabled={disabled} onClick={() => { if (o.key !== value) onPick(o.key) }} className={`min-h-11 flex-1 rounded-[13px] px-2 text-sm font-semibold whitespace-nowrap transition-colors ${o.key === value ? 'bg-panel text-ink' : 'text-mute'}`}>
          {o.label}{o.hint && <span className="block text-xs font-normal text-mute">{o.hint}</span>}
        </button>
      ))}
    </div>
  )
}

export const Pass = ({ ok }: { ok: boolean | null }) => (
  <span className={ok === null ? 'text-warn' : ok ? 'text-up' : 'text-down'}>{ok === null ? <span className="grid size-5 place-items-center font-bold">?</span> : <Icon name={ok ? 'pass' : 'fail'} className="size-5" />}<span className="sr-only">{ok === null ? 'Not known' : ok ? 'Yes' : 'No'}</span></span>
)

/** Numbers with their names, two to a row. */
export const Facts = ({ items }: { items: (readonly [name: string, value: string, tone?: string] | null | false)[] }) => (
  <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-3">
    {items.map(i => i && <div key={i[0]}><dt className="label">{i[0]}</dt><dd className={`font-semibold ${i[2] ?? ''}`}>{i[1]}</dd></div>)}
  </dl>
)

/** `test`: on the page that shows a test on past data. */
export const Disclaimer = ({ test }: { test?: boolean }) => (
  <p className="px-1.5 pt-4 text-xs leading-relaxed text-mute">
    {test ? 'What worked on past data may not work again. This is not investment advice.' : `Suggestions from fixed rules, not investment advice. ${testedWords(STRATEGIES)}`} A stop does not guarantee the price you get out at. Charts by TradingView.
  </p>
)

/** The same company can trade at different prices on NSE and BSE. */
export const exchangeOf = (id: string): 'NSE' | 'BSE' => (id.startsWith('BSE:') ? 'BSE' : 'NSE')
