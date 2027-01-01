import type { Config } from '../../../src/config/schema.js'
import { firstDay, report, signalsOf, summaryOf, trackOf, type Rules, type Signal, type Summary, type Track } from '../../../src/domain/backtest.js'
import { isListedFund } from '../../../src/domain/isFund.js'
import { sessionOpen } from '../../../src/domain/time.js'
import { STRATEGIES } from '../../../src/domain/trade.js'
import type { Candle, CandleSet } from '../../../src/domain/types.js'
import { OLDER_INDEX, type ArchiveStock, type OlderIndex, type Shard } from './archive.js'
import type { IndexFile } from './ingest.js'
import type { Bar } from '../source.js'
import type { Store } from './store.js'

/**
 * Tests the strategies on all the years of the archive, with every NSE company there was, also those that are gone. The app can only
 * test what it holds itself, about a year of the stocks of today.
 */
export interface LongTest {
  /** The last day of the prices used. */
  to: string
  stocks: number
  /** Those that had no price in the last month of it. */
  gone: number
  signals: number
  ranAt: number
  version: number | null
  /** By strategy id, and `all` for the strategies sharing one account. Null when there were too few days. */
  reports: Record<string, Summary | null>
}

export class NotReady extends Error {}

/** Files read at the same time while another is worked on. */
const AHEAD = 3
/** Milliseconds one strategy's runs may take, until it is known better. */
const RUNS_MS = 45_000

/** One company's bars at the prices of their time, in rupees. `times`: when each day of the shard opened. */
export function rawSet(id: string, s: ArchiveStock, times: number[]): CandleSet | null {
  const candles: Candle[] = []
  let gap = 0
  for (let i = 0; i < s.c.length; i++) {
    if (!(s.c[i] > 0)) { gap++; continue }
    const bar: Candle = { t: times[s.at + i], o: s.o[i] / 100, h: s.h[i] / 100, l: s.l[i] / 100, c: s.c[i] / 100, v: s.v[i], closed: true }
    // Days without a trade count in the average of what is traded.
    if (gap) bar.gap = gap
    candles.push(bar)
    gap = 0
  }
  if (!candles.length) return null
  return {
    instrument: { id, exchange: 'NSE', symbol: s.sym, name: s.name ?? s.sym, sector: '', kind: 'equity', ...(isListedFund(s) && { fund: true }) },
    timeframe: '1D', candles, source: 'market', asOf: candles[candles.length - 1].t,
    ...(s.f && { events: s.f.map(([date, num, den, what]) => ({ date, factor: num / den, what: what ?? null })) }),
  }
}

/** The index's years from the archive with the published ones after them. */
async function indexBars(store: Store, older: OlderIndex, id: string): Promise<Candle[]> {
  const manifest = await store.getManifest()
  const files = await Promise.all([older.indices, manifest?.indices?.file].map(f => (f ? store.getJson<IndexFile>(f) : null)))
  const byDay = new Map<string, Bar>()
  for (const f of files) for (const b of f?.items.find(i => i.id === id)?.bars ?? []) byDay.set(b[0], b)
  return [...byDay.values()].sort((a, b) => a[0].localeCompare(b[0])).map(([d, o, h, l, c]) => ({ t: sessionOpen(d), o, h, l, c, v: 0, closed: true }))
}

export async function longTest(store: Store, config: Config, version: number | null, o: { now: () => number; budgetMs: number; before?: LongTest | null; onProgress?: (text: string) => void }): Promise<{ test: LongTest; done: boolean }> {
  const until = o.now() + o.budgetMs
  const older = await store.getJson<OlderIndex>(OLDER_INDEX)
  const nse = older?.ex.NSE
  if (!older || !nse) throw new NotReady('There are no older prices of NSE yet. Run Older prices first.')
  const { sizing, charges, limits, regime, backtest, scanners } = config
  // The archive ends some time ago; the index goes on, but there is nothing to buy after that.
  const index = (await indexBars(store, older, regime.index)).filter(b => b.t <= sessionOpen(nse.to))
  const rules: Rules = { sizing, charges, limits, regimeRules: regime, backtest }
  const from = firstDay(index, rules)
  if (!from) throw new NotReady(`There are too few days of the index ${regime.index} to know the market mood. Run Older prices again.`)

  // What an earlier call finished counts only for the same prices and settings.
  const earlier = o.before?.to === nse.to && o.before.version === version ? o.before.reports : {}
  const wanted = ['all', ...STRATEGIES.map(x => x.id)].filter(id => !(id in earlier))
  const strategies = wanted.includes('all') ? STRATEGIES : STRATEGIES.filter(x => wanted.includes(x.id))

  const signals: Signal[] = [], tracks = new Map<string, Track>()
  const files = nse.files.filter(f => f !== null)
  const loading: Promise<Shard | null>[] = []
  let stocks = 0, gone = 0
  for (const [n, file] of files.entries()) {
    if (o.now() >= until - RUNS_MS) throw new Error(`The time ran out after ${n} of ${files.length} parts, so nothing is tested`)
    for (let k = n; k < Math.min(files.length, n + AHEAD); k++) if (!loading[k]) (loading[k] = store.getJson<Shard>(files[k])).catch(() => undefined)
    o.onProgress?.(`Finding signals, part ${n + 1} of ${files.length}`)
    const shard = await loading[n]
    delete loading[n]
    if (!shard) throw new Error(`The file ${file} is missing. Run Older prices again`)
    const times = shard.dates.map(sessionOpen), recent = shard.dates.length - 21
    for (const [id, s] of Object.entries(shard.stocks)) {
      const set = rawSet(id, s, times)
      if (!set || set.instrument.fund) continue
      stocks++
      if (s.at + s.c.length <= recent) gone++
      const found = signalsOf(set, strategies, [sizing.rr1, sizing.rr2], from, scanners, s.board ?? [])
      if (!found.length) continue
      for (const x of found) signals.push(x)
      tracks.set(id, trackOf(set))
    }
  }

  const reports: LongTest['reports'] = { ...earlier }
  let longest = 0, count = o.before?.signals ?? 0
  if (wanted.includes('all')) count = signals.length
  for (const id of wanted) {
    const began = o.now()
    // At least one a call, so it always gets further.
    if (longest && began + longest > until) break
    o.onProgress?.(id === 'all' ? 'Replaying all strategies together' : `Replaying ${STRATEGIES.find(x => x.id === id)!.name}`)
    const r = report(id === 'all' ? signals : signals.filter(x => x.strategy.id === id), x => tracks.get(x)!, index, rules)
    reports[id] = r && summaryOf(r)
    longest = Math.max(longest, o.now() - began)
  }
  return { done: wanted.every(id => id in reports), test: { to: nse.to, stocks, gone, signals: count, ranAt: o.now(), version, reports } }
}
