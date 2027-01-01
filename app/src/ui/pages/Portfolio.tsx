import { useMemo, useState } from 'react'
import { listed } from '../../domain/bets'
import { eventWords } from '../../domain/events'
import { worth } from '../../domain/holdings'
import { accountsKept, holdingPeriods, stakes, tooMuch, totals, valueOf, weights, type Held, type Stake } from '../../domain/portfolio'
import { isFund } from '../../domain/isFund'
import { istDate } from '../../domain/time'
import { trendWords, type Trend } from '../../domain/weak'
import { company } from '../../domain/words'
import type { ProviderEntry } from '../../providers/entry'
import { PROVIDERS } from '../../providers/registry'
import { useConfig } from '../../stores/config'
import { useCurrentEntry } from '../../stores/connection'
import { confirmAccount, useHoldings } from '../../stores/holdings'
import { errText } from '../../stores/problems'
import { useMarket } from '../../stores/market'
import { go } from '../../stores/nav'
import { openMarketStock } from '../../stores/stocks'
import { Change, Disclaimer, Empty, Icon, Segmented } from '../components/bits'
import { EntrySheet } from '../components/EntrySheet'
import { missingWords, POOLS } from '../components/HoldingCard'
import { ImportSheet } from '../components/ImportSheet'
import { PasteSheet } from '../components/PasteSheet'
import { Locked } from '../components/Locked'
import { dateMs, dateOnly, dayLong, pct, price, rupees, timeOnly, tone } from '../format'
import { NO_SECTOR, useHeld, useLiveSince, useMetals, usePrices, useSplitsDue, useTrends, useWeakRules } from '../hooks'
import { metalsLine } from './Metals'

/** Weights shown before asking for the rest. */
const FEW = 4
type By = 'sector' | 'pool' | 'account'
type Filter = Partial<Record<By, string>>
const partOf: Record<By, (h: Held) => string> = { sector: h => h.sector, pool: h => POOLS.find(p => p.key === h.pool)!.label, account: h => h.position.account }
const LONG = POOLS[0].label
const shares = (n: number) => `${n.toLocaleString('en-IN')} share${n === 1 ? '' : 's'}`

export function PortfolioPage() {
  const open = useHoldings(s => s.open)
  /** The account to add to, or true for any. */
  const [adding, setAdding] = useState<string | true | null>(null)
  const [from, setFrom] = useState<ProviderEntry | null>(null)
  const [pasting, setPasting] = useState(false)
  const [filter, setFilter] = useState<Filter>({})
  const demo = !!useCurrentEntry()?.synthetic
  const since = useLiveSince()
  const loading = useMarket(s => s.market.status === 'loading')
  const { held, live } = useHeld()
  usePrices()

  if (!open && !held.length) return <Locked known={open === false} what="holdings" />
  const add = (
    <div className="mt-4 flex flex-wrap justify-center gap-2 wide:justify-start">
      <button className="btn btn-primary" onClick={() => setAdding(true)}>Add a stock you own</button>
      <button className="btn" onClick={() => setPasting(true)}>Paste a list</button>
      {PROVIDERS.list.filter(p => p.holdings).map(p => <button key={p.id} className="btn" onClick={() => setFrom(p)}>Import from {p.holdings!.account}</button>)}
    </div>
  )
  const sheet = adding ? <EntrySheet account={adding === true ? undefined : adding} onClose={() => setAdding(null)} /> : pasting ? <PasteSheet onClose={() => setPasting(false)} /> : from && <ImportSheet from={from} onClose={() => setFrom(null)} />
  if (!held.length) return <><Empty title="Add your first holding">Enter what you own by hand or import it, and see here what it is worth. Only you can see it.{add}</Empty>{sheet}</>

  const t = totals(held)
  const all = worth(t.valuePaise, t.costPaise)
  const priced = held.filter(h => valueOf(h) !== null).length
  const newest = t.day ? dateMs(t.day) : null
  const today = t.day === istDate(Date.now())
  const when = newest && (since && live ? (live === priced ? `Live, ${timeOnly(since)}` : `${live} of ${priced} live at ${timeOnly(since)}, the others at their last close`) : `Prices of ${dayLong(newest)}`)

  // A filter whose last stock is gone no longer counts.
  const matches = (h: Held) => (Object.keys(filter) as By[]).every(k => !filter[k] || partOf[k](h) === filter[k])
  const picked = held.some(matches) ? filter : {}
  const chosen = [picked.sector, picked.pool, picked.account].filter(Boolean)
  const shown = chosen.length ? held.filter(matches) : held
  const list = stakes(shown)
  return (
    <>
      <section aria-label="Total" className="px-1">
        <h1 className="text-sm text-mute">Your holdings</h1>
        {t.day ? (
          <>
            <p className="text-[40px] font-semibold leading-tight tracking-[-0.02em]">{rupees(t.valuePaise / 100)}</p>
            <p className={`font-semibold ${tone(t.dayPaise)}`}>{today ? 'Today' : `On ${dayLong(newest!)}`} {t.dayPaise > 0 ? '+' : t.dayPaise < 0 ? '−' : ''}{rupees(Math.abs(t.dayPaise) / 100)}{t.dayPct !== null && `, ${pct(t.dayPct)}`}</p>
            <p>In all {all.gainPaise < 0 ? 'down' : 'up'} <span className={`font-semibold ${tone(all.gainPaise)}`}>{rupees(Math.abs(all.gainPaise) / 100)}{all.gainPct !== null && `, ${pct(all.gainPct)}`}</span></p>
            <p className="text-[13px] text-mute">{when}. You paid {rupees(t.costPaise / 100)}, without charges.{demo && ' Real prices, also while the rest of the app shows demo ones.'}</p>
          </>
        ) : <p className="mt-1 text-mute">{loading ? 'Loading prices…' : 'No prices for these stocks yet.'}</p>}
        {t.without > 0 && !loading && t.day && <p className="mt-2 rounded-xl bg-hint p-3 text-sm">{t.without === 1 ? 'One holding has' : `${t.without} holdings have`} no price in the market data, so the total leaves {t.without === 1 ? 'it' : 'them'} out.</p>}
      </section>
      <SplitsDue />
      <LeftAlone onAdd={setAdding} />
      {t.day && <TooMuch held={held} onSector={sector => setFilter({ sector, pool: LONG })} />}
      {t.day && <Weak newest={t.day} />}
      <MetalsLink />
      {t.day && <Weights held={held} filter={picked} onFilter={setFilter} />}
      <section className="card mt-3">
        <div className="flex items-center justify-between gap-3">
          <h2 className="card-title min-w-0">{chosen.length ? chosen.join(', ') : `${list.length} stock${list.length === 1 ? '' : 's'}`}</h2>
          {chosen.length > 0 && <button className="btn-text shrink-0" onClick={() => setFilter({})}>Show all</button>}
        </div>
        {chosen.length > 0 && <p className="note">{list.length} stock{list.length === 1 ? '' : 's'}, {rupees(list.reduce((n, s) => n + (s.valuePaise ?? 0), 0) / 100)}</p>}
        <ul>{list.map(s => <li key={s.instrumentId}><StakeRow s={s} total={t.valuePaise} newest={t.day} loading={loading} /></li>)}</ul>
      </section>
      <Periods />
      {add}
      {sheet}
      <Disclaimer />
    </>
  )
}

const imports = (source: string) => PROVIDERS.list.some(p => p.holdings && p.id === source)
function useKept() {
  const { positions, checks } = useHoldings()
  const today = istDate(Date.now())
  return useMemo(() => accountsKept(positions, checks, today, imports), [positions, checks, today])
}

/** Only there when a stock you own was split and your numbers do not follow yet. */
function SplitsDue() {
  const due = useSplitsDue()
  if (!due.length) return null
  return (
    <section aria-label="Splits and bonuses" className="mt-3 rounded-[18px] bg-hint px-[18px] py-3.5">
      <h2 className="font-semibold">The number of shares may have changed</h2>
      <ul>{due.map(d => <li key={d.id}><button className="block min-h-11 w-full py-1.5 text-left text-sm" onClick={() => void openMarketStock(d.id)}><span className="font-semibold">{company(d.name)}</span>: {eventWords(d.due.event, dateOnly(dateMs(d.due.event.date)))}</button></li>)}</ul>
      <p className="note mt-1">Tap one to put it right. Until then its value and gain are wrong.</p>
    </section>
  )
}

/** Only there when an account you keep by hand has not been updated for some time. */
function LeftAlone({ onAdd }: { onAdd: (account: string) => void }) {
  const after = useConfig(s => s.values.portfolio.staleDays)
  const [error, setError] = useState<string | null>(null)
  const old = useKept().filter(k => k.byHand && k.days >= after)
  if (!old.length) return null
  return (
    <section aria-label="Still right?" className="mt-3 rounded-[18px] bg-hint px-[18px] py-3.5">
      <h2 className="font-semibold">{old.length === 1 ? `Is ${old[0].account} still right?` : 'Are these still right?'}</h2>
      <ul>
        {old.map(k => (
          <li key={k.account} className="mt-1.5 text-sm">
            <p>You last updated {old.length === 1 ? 'it' : <span className="font-semibold">{k.account}</span>} {k.days} day{k.days === 1 ? '' : 's'} ago, on {dateOnly(k.at)}. Did you buy or sell anything there since?</p>
            <div className="mt-2 flex flex-wrap gap-2">
              <button className="btn" aria-label={`Nothing changed in ${k.account}`} onClick={() => void confirmAccount(k.account).then(() => setError(null), x => setError(errText(x)))}>Nothing changed</button>
              <button className="btn" aria-label={`Add changes in ${k.account}`} onClick={() => onAdd(k.account)}>Add changes</button>
            </div>
          </li>
        ))}
      </ul>
      {error && <p role="status" className="mt-1.5 text-sm text-down">Not saved: {error}</p>}
    </section>
  )
}

function MetalsLink() {
  const plans = useMetals()
  return plans && (
    <button className="card mt-3 flex w-full items-center gap-3 text-left" onClick={() => go('portfolio', 'metals')}>
      <span className="min-w-0 flex-1"><span className="card-title block">Gold and silver</span><span className="note block">{metalsLine(plans)}</span></span>
      <Icon name="next" className="size-5 text-mute" />
    </button>
  )
}

/** Only there when a company or sector has grown too large. */
function TooMuch({ held, onSector }: { held: Held[]; onSector: (sector: string) => void }) {
  const most = useConfig(s => s.values.portfolio)
  const found = tooMuch(held, most, h => isFund({ name: h.position.name, isin: h.position.entries.find(e => e.isin)?.isin }), NO_SECTOR)
  if (!found.length) return null
  const whole = held.some(h => h.pool !== 'long') ? 'long-term holdings' : 'holdings'
  return (
    <section aria-label="Too much in one place" className="mt-3 rounded-[18px] bg-hint px-[18px] py-3.5">
      <h2 className="font-semibold">Too much in one place</h2>
      <ul>
        {found.map(f => (
          <li key={f.kind + f.id}><button className="block min-h-11 w-full py-1.5 text-left text-sm" onClick={() => (f.kind === 'stock' ? void openMarketStock(f.id) : onSector(f.id))}>
            <span className="font-semibold">{f.kind === 'stock' ? company(f.name) : f.name}</span> is {f.pct.toFixed(1)}% of your {whole}. Your most is {f.most}%, so it is about {rupees(f.overPaise / 100)} over.
          </button></li>
        ))}
      </ul>
      <p className="note mt-1">One bad surprise there would hurt more than you planned. Buying other stocks brings it down too. Selling may cost tax: see how long you have held it.</p>
    </section>
  )
}

/** Only there when a long-term holding has been weak for long, or could not be checked. */
function Weak({ newest }: { newest: string }) {
  const trends = useTrends()
  const rules = useWeakRules()
  const weak = trends.flatMap(t => (t.trend.state === 'weak' ? [{ ...t, trend: t.trend as Trend }] : [])).sort((a, b) => b.trend.fallPct - a.trend.fallPct)
  const names = (state: 'short' | 'jump') => listed(trends.filter(t => t.trend.state === state).map(t => company(t.name)))
  const short = names('short'), jump = names('jump')
  const skipped = (short || jump) && <p className="note mt-2">{short && `Not checked for a long fall, as there are too few days of prices: ${short}.`}{short && jump && ' '}{jump && `Not checked, as the price jumped in one day, which may be a split or bonus and not a real move: ${jump}.`}</p>
  if (!weak.length) return skipped ? <div className="px-1">{skipped}</div> : null
  return (
    <section aria-label="Weak for a long time" className="mt-3 rounded-[18px] bg-hint px-[18px] py-3.5">
      <h2 className="font-semibold">Weak for a long time</h2>
      <ul>
        {weak.map(w => (
          <li key={w.id}><button className="block min-h-11 w-full py-1.5 text-left text-sm" onClick={() => void openMarketStock(w.id)}>
            <span className="font-semibold">{company(w.name)}</span> {trendWords(w.trend, rules)}.{w.trend.asOf < newest && ` Its last price is of ${dayLong(dateMs(w.trend.asOf))}.`}
          </button></li>
        ))}
      </ul>
      <p className="note mt-1">This looks at the price only. Find out whether the business has become worse before you buy more or keep it out of habit. A recent bonus issue can also look like a fall.</p>
      {skipped}
    </section>
  )
}

/** How the money is divided. Tapping a part shows only its stocks. */
function Weights({ held, filter, onFilter }: { held: Held[]; filter: Filter; onFilter: (f: Filter) => void }) {
  const [by, setBy] = useState<By>('sector')
  const [every, setEvery] = useState(false)
  const parts = weights(held, partOf[by])
  const kept = useKept()
  const updated = (name: string) => { const k = kept.find(x => x.account === name); return k && `Last updated ${dateOnly(k.at)}${k.byHand ? ', by hand' : ''}` }
  return (
    <section className="card mt-3" aria-label="How it is divided">
      <Segmented label="Divide by" value={by} onPick={setBy} options={[{ key: 'sector', label: 'Sectors' }, { key: 'pool', label: 'Groups' }, { key: 'account', label: 'Accounts' }]} />
      <ul className="mt-2">
        {parts.slice(0, every ? undefined : FEW).map(w => (
          <li key={w.name}>
            <button className="block min-h-12 w-full py-2 text-left" aria-pressed={filter[by] === w.name} onClick={() => onFilter({ ...filter, [by]: filter[by] === w.name ? undefined : w.name })}>
              <span className="flex items-baseline justify-between gap-3"><span className={`min-w-0 truncate ${filter[by] === w.name ? 'font-semibold' : ''}`}>{w.name}</span><span className="shrink-0"><span className="text-[13px] text-mute">{rupees(w.valuePaise / 100)}</span> <span className="font-semibold">{w.pct.toFixed(1)}%</span></span></span>
              <span className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-soft"><span className={`block h-full rounded-full ${!filter[by] || filter[by] === w.name ? 'bg-ink' : 'bg-mute'}`} style={{ width: `${w.pct}%` }} /></span>
              {by === 'account' && <span className="note mt-1 block">{updated(w.name)}</span>}
            </button>
          </li>
        ))}
      </ul>
      {by === 'pool' && <p className="note mt-1">Every holding is long-term until you mark it as swing on the stock’s page.</p>}
      {parts.length > FEW && <button className="btn-text" onClick={() => setEvery(!every)}>{every ? 'Show fewer' : `Show all ${parts.length}`}</button>}
    </section>
  )
}

function StakeRow({ s, total, newest, loading }: { s: Stake; total: number; newest: string | null; loading: boolean }) {
  const w = s.valuePaise !== null && worth(s.valuePaise, s.costPaise)
  const old = s.last && newest && s.last.date < newest
  return (
    <button className="row" onClick={() => void openMarketStock(s.instrumentId)}>
      <span className="min-w-0 flex-1 py-2">
        <span className="line-clamp-2 text-base font-semibold leading-snug">{company(s.name)}</span>
        <span className="note block">{s.short > 0 ? missingWords(s.short) : `${s.quantity.toLocaleString('en-IN')} at ${price(s.costPaise / 100 / s.quantity)}`}{w && total > 0 && `, ${((s.valuePaise! / total) * 100).toFixed(1)}% of all`}{old && `, price of ${dayLong(dateMs(s.last!.date))}`}</span>
      </span>
      {w ? <span className="shrink-0 text-right"><span className="block text-base font-semibold">{rupees(w.valuePaise / 100)}</span>{w.gainPct !== null && <Change value={w.gainPct} />}</span>
        : s.quantity > 0 && <span className="shrink-0 text-[13px] text-mute">{loading ? 'Loading…' : 'No price'}</span>}
    </button>
  )
}

/** Which shares are held long enough to count as long-term for tax, and which come next. */
function Periods() {
  const positions = useHoldings(s => s.positions)
  const months = useConfig(s => s.values.tax.longTermMonths)
  const { long, short, unknown, next } = holdingPeriods(positions, istDate(Date.now()), months)
  if (!long && !short && !unknown.length) return null
  return (
    <section className="card mt-3">
      <h2 className="card-title">Held over {months} months</h2>
      {(long > 0 || short > 0) && <p className="mt-1.5 text-mute">{long ? shares(long) : 'None yet'}{short > 0 && `, ${short.toLocaleString('en-IN')} not yet`}. After {months} months, a sale counts as long-term for tax.</p>}
      {next.length > 0 && (
        <ul className="mt-1">
          {next.slice(0, FEW).map(u => (
            <li key={`${u.instrumentId}${u.from}`}><button className="block min-h-11 w-full py-1.5 text-left text-sm" onClick={() => void openMarketStock(u.instrumentId)}>{shares(u.quantity)} of {company(u.name)}<span className="block text-[13px] text-mute">{u.daysLeft === 1 ? 'Tomorrow' : `In ${u.daysLeft} days`}, {dateOnly(dateMs(u.from))}</span></button></li>
          ))}
        </ul>
      )}
      {unknown.length > 0 && (
        <div className="mt-2 rounded-xl bg-hint p-3 text-sm">
          <p>Shares without a purchase date are not counted. Open the stock to add it:</p>
          <p className="flex flex-wrap gap-x-4">{unknown.map(u => <button key={u.instrumentId} className="btn-text max-w-full" onClick={() => void openMarketStock(u.instrumentId)}><span className="truncate">{company(u.name)}</span></button>)}</p>
        </div>
      )}
    </section>
  )
}
