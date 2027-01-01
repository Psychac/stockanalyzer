import { createHash } from 'node:crypto'
import { gunzipSync } from 'node:zlib'
import { EXCHANGES, admissible, applyDay, cutFrom, emptyHistory, lastDate, mergeHistories, partOf, partsOf, sliceOf, updateActive, type DayRow, type Exchange, type History } from './history.js'
import { ActionList, markRows, revise, type StockDoubt } from './actions.js'
import { buildPulse, type Pulse } from './pulse.js'
import { afterClose, latestOf } from './refresh.js'
import { buildSearchIndex, enrichHistory, enrichRow, type Meta } from './meta.js'
import { buildSurveillance } from './surveillance.js'
import { emptyManifest, type FileRef, type Manifest, type Store } from './store.js'
import { isSme } from '../../../src/domain/board.js'
import { holidayOn, isTradingDay, isWeekend } from '../../../src/domain/calendar.js'
import { DEFAULT_CONFIG, type MarketConfig } from '../../../src/config/schema.js'
import { registry } from '../registry.js'
import type { SourceReport } from '../job.js'
import type { ActionSource, Bar, CompanySource, Fetched, IndexBars, IndexDaySource, IndexSource, Net, OldFile, OldPriceSource, PriceSource, Source, SurveillanceSource } from '../source.js'
import entries from '../sources/index.js'

/**
 * Daily ingest. One routine serves both the nightly cron (one new day) and the first-time backfill (about a year of days):
 * it advances the stored history day by day from wherever it stopped, so an interrupted run simply continues next time. Each
 * exchange has a history and dates of its own: when one fails, the other goes on, and the late one catches up in order. A day is
 * never filled in afterwards, because the days after it would by then be adjusted to the wrong previous close.
 *
 * Write budget on Vercel Hobby (2,000 uploads a month): a few new days are written as small delta files; a long catch-up, or a
 * week of deltas, is folded into one new snapshot. So a normal month costs roughly 40 uploads.
 */
/**
 * Bump this whenever a change to the ingest rules makes already-published data wrong or incomplete (what is included, how it is
 * adjusted, which fields exist). The next ingest then rebuilds the history from scratch by itself, so a deploy that changes the
 * data fixes the data without anyone running a special command. Never bump it for changes that only affect new days.
 */
export const DATA_VERSION = 4

export const SOURCES = registry<Source>('source', entries)
const PRICES = SOURCES.list.filter((s): s is PriceSource => s.kind === 'prices')
const INDEX_BARS = SOURCES.list.filter((s): s is IndexSource => s.kind === 'indices')
const INDEX_DAY = SOURCES.list.filter((s): s is Extract<Source, { kind: 'index-day' }> => s.kind === 'index-day') as IndexDaySource[]
const COMPANIES = SOURCES.list.filter((s): s is CompanySource => s.kind === 'companies')
const ACTIONS = SOURCES.list.filter((s): s is ActionSource => s.kind === 'actions')
const SURVEILLANCE = SOURCES.list.filter((s): s is SurveillanceSource => s.kind === 'surveillance')

export interface Deps extends Net {
  store: Store
  now: () => number
}

export interface Options {
  /** Which stocks and indices to publish. Built-in values when left out. */
  config?: MarketConfig
  /** Stop starting new days after this many ms (leave headroom under the function limit). */
  budgetMs?: number
  /** First session to fetch when starting from nothing. */
  startDate?: string
  maxDays?: number
  /** Re-fetch company metadata and rewrite the snapshots even when there is no new day. */
  refreshMeta?: boolean
  /** Throw away the published history and rebuild it from the start (one time, after the rules for what to include change). */
  rebuild?: boolean
  /** Read this day and every later one again, for when a day came out wrong. The published data is replaced once that has worked. */
  from?: string
  /** Called before each day's files are fetched. */
  onDay?: (date: string) => void
}

/** An exchange that could not be brought up to date. `waiting`: its file is not there yet, which is no fault. */
export interface Behind { ex: Exchange; latest: string; date: string; why: string; waiting: boolean }

export interface Result {
  applied: string[]
  skipped: string[]
  /** Why it stopped early, if it did. */
  stopped: string | null
  /** True when this run threw the old data away and started over (asked for, or the data version was outdated). */
  rebuilt?: boolean
  /** The days from this one on are being read again, rather than everything. */
  refetch?: string
  /** True when reading days again failed, so it was dropped and the published data left as it was. */
  abandoned?: boolean
  /** How each source did. */
  sources: SourceReport[]
  /** The holiday that closes the market today, if there is one. */
  holiday?: string
  behind?: Behind[]
  /** The last session of each exchange. */
  latest?: Partial<Record<Exchange, string>>
  /** Days given up on for one exchange: the other has them, and the file did not come. Its stocks have no bar that day. */
  oneSided?: { date: string; missing: 'NSE' | 'BSE' }[]
  /** True when a rebuild is still catching up: its progress is saved, but the published data is unchanged. */
  staged?: boolean
  /** Set when metadata could not be refreshed; prices are unaffected. */
  metaError?: string
  /** Industry lists that could not be read. Companies on them keep the industry they had. */
  industryIssues?: string[]
  /** Indices that failed to load or end before the stocks do. They keep their last known bars, under their own date. */
  indexIssues?: string[]
  /** Why the splits of these days could not be compared with NSE's list. The next run does it. */
  actionsIssue?: string
  /** Splits and the like that someone should look at. */
  doubts?: StockDoubt[]
  /** Stocks whose earlier splits were put right. */
  revised?: string[]
  /** Why the surveillance list is older than it should be. The last one stays, under its own date. */
  surveillanceIssue?: string
  latestDate: string | null
  wrote: string[]
}

const DAY = 86_400_000
/** How far back the first run starts, in calendar days: enough for a year of sessions. */
export const HISTORY_DAYS = 380
/**
 * How long a replaced file stays downloadable. The manifest endpoint may serve a copy up to 65 minutes old (s-maxage plus
 * stale-while-revalidate in api/data/manifest.ts), and everything that copy points at must still exist.
 */
export const RETIRE_MS = 2 * 3600_000
const IST = 5.5 * 3600_000
export const istDay = (ms: number) => new Date(ms + IST).toISOString().slice(0, 10)
const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10)

export interface IndexFile { date: string; items: IndexBars[] }

type Outcome = { kind: 'rows'; rows: DayRow[] } | { kind: 'missing' } | { kind: 'error'; why: string }

/** One exchange's day, from its present or its older files. */
export async function fetchDay(deps: Net, source: PriceSource | OldPriceSource, date: string, config: MarketConfig): Promise<Outcome> {
  let r: Fetched | OldFile
  try { r = await source.fetch(deps, date, config) } catch (e) { return { kind: 'error', why: e instanceof Error ? e.message : String(e) } }
  if (r.status === 404) return { kind: 'missing' }
  if (r.status !== 200) return { kind: 'error', why: `${source.label}: HTTP ${r.status}` }
  // Each source gets back what it fetched.
  const p = source.parse(r as OldFile)
  // BSE answers a date with no file (a holiday or weekend) with a 200 and an HTML page rather than a 404.
  if (!p) return /^\s*</.test(r.text) ? { kind: 'missing' } : { kind: 'error', why: `${source.label}: unexpected columns` }
  // A file for another date (a redirect, or an exchange serving a stale file) must never be filed under this date.
  if (p.date !== date) return { kind: 'missing' }
  return { kind: 'rows', rows: p.rows }
}

const filesOf = (x: Manifest): string[] => [
  ...Object.values(x.snapshots).map(r => r?.file), ...x.deltas.map(d => d.file), x.search?.file, x.pulse?.file, x.indices?.file, x.surveillance?.file, x.meta?.file,
].filter((f): f is string => !!f)

type Histories = Record<Exchange, History>

/** Rebuild the histories from the latest snapshots plus deltas. */
async function load(store: Store, m: Manifest): Promise<Histories> {
  const one = async (ex: Exchange): Promise<History> => {
    const parts: History[] = []
    for (const part of partsOf(ex)) {
      const ref = m.snapshots[part]
      const p = ref ? await store.getJson<History>(ref.file) : null
      if (p) parts.push(p)
    }
    const out = parts.length ? mergeHistories(parts) : emptyHistory()
    const deltas = m.deltas.filter(d => partsOf(ex).includes(d.ex))
    for (const date of [...new Set(deltas.map(d => d.date))].sort()) {
      const rows: DayRow[] = []
      for (const d of deltas) if (d.date === date) rows.push(...((await store.getJson<DayRow[]>(d.file)) ?? []))
      applyDay(out, date, rows)
    }
    return out
  }
  return { NSE: await one('NSE'), BSE: await one('BSE') }
}

/** `old` fills in the industries of a list that failed this time. */
async function fetchMeta(deps: Deps, date: string, config: MarketConfig, old: Meta | null, report: (r: SourceReport) => void): Promise<{ meta: Meta; problems: string[] }> {
  const meta: Meta = { date, nse: {}, sector: {} }
  const problems: string[] = []
  for (const source of COMPANIES) {
    let got: ReturnType<CompanySource['parse']>
    try { got = source.parse(await source.fetch(deps, date, config)) } catch (e) { report({ id: source.id, error: e instanceof Error ? e.message : String(e) }); throw e }
    const { nse, sector, problems: missing = [] } = got
    report({ id: source.id, day: date, error: missing.join('; ') || undefined })
    problems.push(...missing)
    Object.assign(meta.nse, nse)
    Object.assign(meta.sector, sector)
  }
  if (problems.length) meta.sector = { ...old?.sector, ...meta.sector }
  return { meta, problems }
}

/** An event can count long after its day: from the next one on which the stock trades. */
const ACTION_DAYS = 30
/** NSE's list of splits and bonuses, or null when it could not be read. */
async function fetchActions(deps: Deps, from: string, to: string, config: MarketConfig, report: (r: SourceReport) => void): Promise<{ list: ActionList | null; issue?: string }> {
  const all = []
  for (const source of ACTIONS) {
    try { all.push(...source.parse(await source.fetch(deps, to, config, from))); report({ id: source.id, day: to }) } catch (e) {
      const issue = e instanceof Error ? e.message : String(e)
      report({ id: source.id, error: issue })
      return { list: null, issue }
    }
  }
  return { list: new ActionList(all) }
}

const lastDay = (i: IndexFile['items'][number] | undefined) => i?.bars[i.bars.length - 1]?.[0] ?? ''

/** One day of index levels. A file that is not there, or is for another day, gives nothing: Upstox may have the day. */
async function readIndexDay(deps: Deps, source: IndexDaySource, date: string, config: MarketConfig, report: (r: SourceReport) => void): Promise<Record<string, Bar>> {
  try {
    const r = await source.fetch(deps, date, config) as Fetched
    if (r.status === 404 || (r.status === 200 && /^\s*</.test(r.text))) return {}
    if (r.status !== 200) throw new Error(`HTTP ${r.status}`)
    const p = source.parse(r)
    if (!p) throw new Error('unexpected columns')
    if (p.date !== date) return {}
    report({ id: source.id, day: date })
    return p.bars
  } catch (e) {
    report({ id: source.id, error: `${date}: ${e instanceof Error ? e.message : String(e)}` })
    return {}
  }
}

/** How far back index bars go, in calendar days. */
const INDEX_DAYS = 400

/**
 * Index bars up to `target`. NSE's own daily file adds the sessions since the bars that are published. Upstox is asked for the
 * rest: the BSE indices, an index without past bars, and days NSE's file does not have. Either can lag the stock prices by hours,
 * so whatever there is is used, and an index nobody has news of keeps its published bars. Every bar carries its date, which is
 * what the app shows. No file when nothing changed. `fresh` reads the past bars again too.
 */
async function refreshIndices(deps: Deps, target: string, stocksDate: string, traded: string[], fresh: boolean, previous: Manifest, config: MarketConfig, report: (r: SourceReport) => void) {
  const old = previous.indices ? await deps.store.getJson<IndexFile>(previous.indices.file) : null
  const keptOf = (id: string) => old?.items.find(i => i.id === id)
  const issues: string[] = []
  const sessions = [...new Set([...traded, ...(isTradingDay(target) ? [target] : [])])].filter(d => d <= target).sort()

  const asked = new Map<string, Promise<Record<string, Bar>>>()
  const barsOn = (source: IndexDaySource, date: string) => {
    const key = `${source.id} ${date}`
    if (!asked.has(key)) asked.set(key, readIndexDay(deps, source, date, config, report))
    return asked.get(key)!
  }
  /** Add the sessions after the last bar, in order. It stops at the first one missing, because a gap would never be filled later. */
  const extend = async (item: IndexBars): Promise<{ item: IndexBars; complete: boolean }> => {
    const source = INDEX_DAY.find(s => item.id.startsWith(`${s.exchange}:`))
    const todo = sessions.filter(d => d > lastDay(item))
    if (!todo.length) return { item, complete: true }
    if (!source || !item.bars.length || todo.length > config.waitDays) return { item, complete: false }
    const bars = [...item.bars]
    for (const date of todo) {
      const bar = (await barsOn(source, date))[item.id]
      if (!bar) break
      bars.push(bar)
    }
    const start = addDays(target, -INDEX_DAYS)
    return { item: { ...item, bars: bars.filter(x => x[0] >= start) }, complete: lastDay({ ...item, bars }) === todo.at(-1) }
  }

  const done = new Map<string, IndexBars>()
  let loaded = 0
  if (!fresh) {
    for (const { id, name } of config.indices) {
      const kept = keptOf(id)
      if (!kept || !INDEX_DAY.some(s => id.startsWith(`${s.exchange}:`))) continue
      const got = await extend({ ...kept, name })
      if (got.complete) { done.set(id, got.item); loaded++ }
    }
  }
  const rest = config.indices.filter(i => !done.has(i.id))
  for (const source of rest.length ? INDEX_BARS : []) {
    const problems: string[] = []
    let day = ''
    for (const got of source.parse(await source.fetch(deps, target, { ...config, indices: rest }))) {
      const kept = keptOf(got.id)
      let item = kept
      if ('problem' in got) problems.push(`${got.name}: ${got.problem}`)
      else {
        loaded++
        if (lastDay(got) > day) day = lastDay(got)
        if (lastDay(got) >= lastDay(kept)) item = got
      }
      if (item) {
        const longer = (await extend(item)).item
        if (longer.bars.length > item.bars.length || lastDay(longer) > lastDay(item)) loaded++
        done.set(got.id, longer)
        if (!('problem' in got) && lastDay(longer) < stocksDate) issues.push(`${got.name}: ends ${lastDay(longer)}`)
      }
    }
    issues.push(...problems)
    report({ id: source.id, day: day || undefined, error: problems.join('; ') || undefined })
  }
  const items = config.indices.flatMap(i => done.get(i.id) ?? [])
  if (!loaded) return { issues, file: null }
  const date = items.map(lastDay).sort()[0]
  // Named by content: files are cached for a year, so different bars must never share a name.
  const file = `indices-${date}-${createHash('sha256').update(JSON.stringify(items)).digest('hex').slice(0, 8)}.json.gz`
  if (file === previous.indices?.file) return { issues, file: null }
  const url = await deps.store.putJson(file, { date, items } satisfies IndexFile)
  return { issues, file: { file, date } satisfies FileRef, url }
}

/**
 * The surveillance list of the newest session that has one. It can come out after the prices, so a day without it is not a fault
 * until the day is over, and an earlier session's list is better than the one published before it.
 */
async function refreshSurveillance(deps: Deps, sessions: string[], meta: Meta | null, previous: Manifest, config: MarketConfig, report: (r: SourceReport) => void): Promise<{ issue?: string; file?: FileRef; url?: string }> {
  const had = previous.surveillance?.date ?? ''
  const days = sessions.filter(d => d > had).slice(-config.waitDays).reverse()
  let issue: string | undefined
  for (const source of SURVEILLANCE) {
    for (const date of days) {
      let nse: ReturnType<SurveillanceSource['parse']>
      try {
        const r = await source.fetch(deps, date, config)
        if (r.status === 404 || (r.status === 200 && /^\s*</.test(r.text))) {
          if (date < istDay(deps.now())) issue ??= `there is none for ${date}`
          continue
        }
        if (r.status !== 200) throw new Error(`HTTP ${r.status}`)
        nse = source.parse(r)
        if (!nse) throw new Error('unexpected columns')
      } catch (e) {
        issue = `${date}: ${e instanceof Error ? e.message : String(e)}`
        report({ id: source.id, error: issue })
        return { issue }
      }
      report({ id: source.id, day: date })
      const list = buildSurveillance(date, nse, meta)
      const file = `surveillance-${date}-${createHash('sha256').update(JSON.stringify(list)).digest('hex').slice(0, 8)}.json.gz`
      return { issue, file: { file, date }, url: await deps.store.putJson(file, list) }
    }
  }
  return { issue }
}

/** Publish `manifest`, then delete what was retired long enough ago. Files in `drop` are retired now. */
async function publish(deps: Deps, manifest: Manifest, drop: string[]) {
  const now = deps.now()
  const used = new Set([...filesOf(manifest), ...(manifest.staging ? filesOf(manifest.staging) : [])])
  const waiting = new Map((manifest.retired ?? []).map(r => [r.file, r.at]))
  for (const f of drop) if (!waiting.has(f)) waiting.set(f, now)
  const retired = [...waiting].filter(([f]) => !used.has(f)).map(([file, at]) => ({ file, at }))
  const due = retired.filter(r => now - r.at >= RETIRE_MS).map(r => r.file)
  // The manifest goes out first: clients only ever see a complete set of files.
  await deps.store.putManifest({ ...manifest, retired: retired.filter(r => !due.includes(r.file)) })
  await deps.store.remove(due)
}

export async function advance(deps: Deps, opts: Options = {}): Promise<Result> {
  const config = opts.config ?? DEFAULT_CONFIG.market
  const t0 = deps.now()
  const budget = opts.budgetMs ?? 200_000
  const today = istDay(t0)
  const previous = (await deps.store.getManifest()) ?? emptyManifest()
  // Rebuild when asked, or when the published data predates the current rules. A first-ever run has nothing to rebuild.
  const outdated = !!previous.latestDate && previous.dataVersion !== DATA_VERSION
  // A rebuild is built off to the side (`previous.staging`) and only replaces the published data once it has caught up, so a run
  // cut short by the time budget leaves what clients see untouched. Staging from older rules is thrown away.
  // So is one that only reads some days again, when a full rebuild is asked for.
  const staging = previous.staging?.dataVersion === DATA_VERSION && !(opts.rebuild && previous.staging.refetch) ? previous.staging : undefined
  const discarded = previous.staging && !staging ? previous.staging : undefined
  const fromScratch = !staging && (!!opts.rebuild || outdated)
  const h = await load(deps.store, staging ?? (fromScratch ? emptyManifest() : previous))
  // Earlier bars were adjusted for splits on the days cut off here. Applying those days again undoes that and adjusts them anew,
  // because the first day's previous close tells the difference.
  const cut = opts.from ? EXCHANGES.map(ex => cutFrom(h[ex], opts.from!)).some(Boolean) : false
  const rebuild = !!staging || fromScratch || cut
  // A full rebuild in progress stays one, whichever days are cut from it.
  const refetch = staging ? staging.refetch && [staging.refetch, opts.from ?? staging.refetch].sort()[0] : cut && !fromScratch ? opts.from : undefined
  // The carried-over meta file is not rewritten, so its URL has to be carried over too.
  const metaUrl = previous.meta ? previous.urls[previous.meta.file] : undefined
  const m: Manifest = staging ?? (rebuild ? { ...emptyManifest(), rev: previous.rev ?? 0, meta: previous.meta, urls: previous.meta && metaUrl ? { [previous.meta.file]: metaUrl } : {} } : previous)
  const reports = new Map<string, SourceReport>()
  const report = (r: SourceReport) => { reports.set(r.id, r) }
  let meta: Meta | null = m.meta ? await deps.store.getJson<Meta>(m.meta.file) : null
  let metaFresh = false
  const metaAgeDays = meta ? (t0 - Date.parse(`${meta.date}T00:00:00Z`)) / DAY : Infinity
  const metaError: { v?: string } = {}
  let industryIssues: string[] = []
  if (opts.refreshMeta || metaAgeDays > 7) {
    try { ({ meta, problems: industryIssues } = await fetchMeta(deps, today, config, meta, report)); metaFresh = true } catch (e) { metaError.v = e instanceof Error ? e.message : String(e) }
  }
  const res: Result = { applied: [], skipped: [], stopped: null, latestDate: m.latestDate, wrote: [], sources: [], ...(rebuild ? { rebuilt: true } : {}), ...(refetch ? { refetch } : {}) }
  const finish = () => { res.sources = [...reports.values()]; return res }
  if (metaError.v) res.metaError = metaError.v
  if (industryIssues.length) res.industryIssues = industryIssues
  const newDays: { date: string; ex: Exchange; rows: DayRow[] }[] = []
  const daysIn = (list: { date: string }[]) => new Set(list.map(x => x.date)).size

  const first = opts.startDate ?? addDays(today, -HISTORY_DAYS)
  const from: Record<Exchange, string> = { NSE: first, BSE: first }
  for (const ex of EXCHANGES) if (lastDate(h[ex])) from[ex] = addDays(lastDate(h[ex]), 1)
  /** Exchanges that go no further in this run, and why. `notOut`: nobody has published today yet. */
  const held: Partial<Record<Exchange, { date: string; why: string; kind: 'error' | 'waiting' | 'notOut' }>> = {}

  // Asked for once there is a day to add, so that a run with nothing to do asks for nothing.
  let actions: Awaited<ReturnType<typeof fetchActions>> | undefined
  let unchecked = m.unchecked
  let revised = false
  const doubts: StockDoubt[] = []
  const readActions = async (d: string) => {
    const start = [unchecked ?? d, d].sort()[0]
    const since = addDays(start, -ACTION_DAYS)
    actions = await fetchActions(deps, since, today, config, report)
    if (!actions.list) { unchecked = start; res.actionsIssue = actions.issue; return }
    unchecked = undefined
    const seen = EXCHANGES.map(ex => revise(h[ex], actions!.list!, since))
    doubts.push(...seen.flatMap(x => x.doubts))
    const changed = seen.flatMap(x => x.changed)
    if (changed.length) { revised = true; res.revised = changed }
  }

  for (let d = EXCHANGES.map(ex => from[ex]).sort()[0]; d <= today; d = addDays(d, 1)) {
    if (PRICES.every(s => held[s.exchange])) break
    // Special sessions can fall on a weekend. A past holiday is still asked for: the exchanges sometimes move one, and a day
    // left out here could not be added later.
    if (isWeekend(d) && !isTradingDay(d)) continue
    const holiday = d === today ? holidayOn(d) : null
    if (holiday) { res.holiday = holiday; break }
    const pending = PRICES.filter(s => !held[s.exchange] && from[s.exchange] <= d)
    if (!pending.length) continue
    if (deps.now() - t0 > budget || daysIn(newDays) >= (opts.maxDays ?? 400)) { res.stopped = 'time budget reached; run again to continue'; break }
    opts.onDay?.(d)
    const files = await Promise.all(pending.map(async source => ({ id: source.id, ex: source.exchange, day: await fetchDay(deps, source, d, config) })))
    if (!actions && files.some(f => f.day.kind === 'rows')) await readActions(d)
    // NSE first, so that BSE rows find their company there. NSE's list has main-board companies only.
    const onNse = new Set(files.flatMap(f => (f.ex === 'NSE' && f.day.kind === 'rows' ? f.day.rows.flatMap(r => enrichRow(r, meta).isin?.slice(0, 9) ?? []) : [])))
    for (const { id, ex, day } of files) {
      if (day.kind === 'error') {
        held[ex] = { date: d, why: day.why, kind: 'error' }
        report({ id, day: reports.get(id)?.day, error: `${d}: ${day.why}` })
      }
      if (day.kind !== 'rows') continue
      report({ id, day: d })
      let kept = admissible(h[ex], day.rows.map(r => enrichRow(r, meta)), config.admitTurnover)
      if (actions?.list) {
        const marked = markRows(h[ex], d, kept, actions.list, r => !(r.b && isSme(r.b)) && (ex === 'NSE' || (!!r.isin && onNse.has(r.isin.slice(0, 9)))))
        kept = marked.rows
        doubts.push(...marked.doubts)
      }
      applyDay(h[ex], d, kept)
      newDays.push({ date: d, ex, rows: kept })
      if (!res.applied.includes(d)) res.applied.push(d)
    }
    const recent = d >= addDays(today, -config.waitDays)
    for (const { ex, day } of files) {
      if (day.kind !== 'missing') continue
      const others = EXCHANGES.filter(x => x !== ex)
      if (others.some(x => h[x].dates.includes(d))) {
        // The other exchange has this day, so there was a session. Wait for the file; an old one that never came is given up on,
        // and reported, or it would stall this exchange for good.
        if (recent) held[ex] = { date: d, why: 'its file is not out yet', kind: 'waiting' }
        else (res.oneSided ??= []).push({ date: d, missing: ex })
      } else if (d === today) held[ex] = { date: d, why: 'not published yet', kind: 'notOut' }
      // The other exchange cannot tell whether this was a holiday, so the calendar decides.
      else if (recent && isTradingDay(d) && others.some(x => held[x])) held[ex] = { date: d, why: 'its file is not out yet', kind: 'waiting' }
      else if (!res.skipped.includes(d)) res.skipped.push(d)
    }
  }
  if (doubts.length) res.doubts = doubts
  const traded = EXCHANGES.flatMap(ex => h[ex].dates)
  const latest: Partial<Record<Exchange, string>> = {}
  for (const ex of EXCHANGES) if (lastDate(h[ex])) latest[ex] = lastDate(h[ex])
  res.latest = latest
  res.latestDate = EXCHANGES.map(ex => lastDate(h[ex])).sort().at(-1) || null
  const holds = EXCHANGES.flatMap(ex => (held[ex] ? [{ ex, ...held[ex] }] : []))
  const failed = holds.filter(x => x.kind === 'error')
  if (failed.length === PRICES.length) res.stopped ??= `${failed[0].date}: ${failed[0].why}`
  else {
    if (holds.some(x => x.kind === 'notOut')) res.stopped ??= 'today is not published yet'
    const behind = holds.filter(x => x.kind !== 'notOut').map(({ ex, date, why, kind }): Behind => ({ ex, latest: lastDate(h[ex]), date, why, waiting: kind === 'waiting' }))
    if (behind.length) res.behind = behind
  }

  // Published data is only replaced once the rebuild has reached the sessions the old data already had.
  const publishing = !rebuild || EXCHANGES.every(ex => lastDate(h[ex]) >= latestOf(previous, ex))
  // Reading days again is a repair of data that is usable as it is. When a file cannot be had, forget it: waiting for the file
  // would keep new days from being published.
  if (refetch && !publishing && !res.stopped?.includes('time budget')) {
    res.abandoned = true
    if (staging) await publish(deps, { ...previous, staging: undefined }, filesOf(staging))
    return finish()
  }

  if (!newDays.length && !metaFresh) {
    // Indices are fetched again here when they are behind, so they catch up without waiting for the exchange files: the stocks
    // are only known once NSE and BSE publish, but an index bar for today exists as soon as the session is over.
    const late: ['indices' | 'surveillance', FileRef, string][] = []
    const ixDate = previous.indices?.date ?? ''
    const target = afterClose(t0) && today > (previous.latestDate ?? '') ? today : previous.latestDate
    if (!rebuild && previous.latestDate && target && ixDate < target) {
      const ix = await refreshIndices(deps, target, previous.latestDate, traded, false, previous, config, report)
      if (ix.issues.length) res.indexIssues = ix.issues
      if (ix.file) late.push(['indices', ix.file, ix.url])
    }
    // The surveillance list too, which can come out after the prices.
    if (!rebuild) {
      const sv = await refreshSurveillance(deps, h.NSE.dates, meta, previous, config, report)
      if (sv.issue) res.surveillanceIssue = sv.issue
      if (sv.file) late.push(['surveillance', sv.file, sv.url!])
    }
    if (late.length) {
      const urls = { ...previous.urls }
      const fresh: Manifest = { ...previous, urls, updatedAt: new Date(deps.now()).toISOString() }
      const old: string[] = []
      for (const [part, ref, url] of late) {
        const was = previous[part]
        if (was) { old.push(was.file); delete urls[was.file] }
        urls[ref.file] = url
        fresh[part] = ref
        res.wrote.push(ref.file)
      }
      res.wrote.push('manifest.json')
      await publish(deps, fresh, old)
    }
    return finish()
  }
  if (!publishing) res.staged = true
  if (metaFresh && meta) for (const ex of EXCHANGES) enrichHistory(h[ex], meta)

  const urls = { ...m.urls }
  // Manifests written before revisions existed have no `rev`; treat that as 0 rather than producing NaN.
  const rev = (m.rev ?? 0) + 1
  const next: Manifest = { ...m, dataVersion: DATA_VERSION, latestDate: res.latestDate, latest, updatedAt: new Date(deps.now()).toISOString(), urls, unchecked, refetch: publishing ? undefined : refetch }
  const stale: string[] = []
  // Earlier days are in files that cannot be changed, so a split put right there needs new snapshots.
  const foldIntoSnapshot = rebuild || metaFresh || revised || EXCHANGES.some(ex => latest[ex] && !m.snapshots[ex]) || daysIn(newDays) > 3 || daysIn(m.deltas) + daysIn(newDays) > 7
  if (foldIntoSnapshot) {
    next.snapshots = {}
    for (const ex of EXCHANGES) {
      const date = latest[ex]
      if (!date) continue
      updateActive(h[ex], config)
      for (const part of partsOf(ex)) {
        const slice = sliceOf(h[ex], part)
        if (part !== ex && !Object.keys(slice.stocks).length) continue
        const file = `snapshot-${part}-${date}-r${rev}.json.gz`
        urls[file] = await deps.store.putJson(file, slice)
        res.wrote.push(file)
        next.snapshots[part] = { file, date, rev }
      }
    }
    const searchFile = `search-${res.latestDate}-r${rev}.json.gz`
    urls[searchFile] = await deps.store.putJson(searchFile, buildSearchIndex({ version: 1, dates: [res.latestDate!], stocks: { ...h.NSE.stocks, ...h.BSE.stocks } }))
    res.wrote.push(searchFile)
    if (m.search) stale.push(m.search.file)
    next.search = { file: searchFile, date: res.latestDate!, rev }
    next.rev = rev
    if (metaFresh && meta) {
      const metaFile = `meta-${meta.date}-r${rev}.json.gz`
      urls[metaFile] = await deps.store.putJson(metaFile, meta)
      res.wrote.push(metaFile)
      if (m.meta) stale.push(m.meta.file)
      next.meta = { file: metaFile, date: meta.date, rev }
    }
    for (const r of Object.values(m.snapshots)) if (r) stale.push(r.file)
    stale.push(...m.deltas.map(x => x.file))
    // The old published set is replaced wholesale, but only once the rebuild is what clients get.
    if (publishing) stale.push(...filesOf(previous))
    next.deltas = []
  } else {
    next.deltas = [...m.deltas]
    for (const day of newDays) {
      for (const ex of partsOf(day.ex)) {
        const rows = day.rows.filter(r => partOf(h[day.ex].stocks[r.id] ?? r) === ex)
        if (!rows.length) continue
        const file = `delta-${ex}-${day.date}.json.gz`
        urls[file] = await deps.store.putJson(file, rows)
        res.wrote.push(file)
        next.deltas.push({ file, date: day.date, ex })
      }
    }
  }

  if (newDays.length || metaFresh) {
    // Files are cached for a year, so one made while an exchange is behind is named after that too.
    const late = EXCHANGES.filter(ex => latest[ex] !== res.latestDate).map(ex => `-${ex}-${latest[ex] ?? 'none'}`).join('')
    const pulseFile = `pulse-${res.latestDate}${late}-r${next.rev ?? rev}.json.gz`
    const pulse: Pulse = { ...buildPulse(h.NSE), ...buildPulse(h.BSE), date: res.latestDate! }
    urls[pulseFile] = await deps.store.putJson(pulseFile, pulse)
    res.wrote.push(pulseFile)
    if (m.pulse && m.pulse.file !== pulseFile) stale.push(m.pulse.file)
    next.pulse = { file: pulseFile, date: res.latestDate!, rev: next.rev }
  }

  if (publishing) {
    const ix = await refreshIndices(deps, res.latestDate!, res.latestDate!, traded, rebuild, previous, config, report)
    if (ix.issues.length) res.indexIssues = ix.issues
    if (ix.file) {
      urls[ix.file.file] = ix.url
      res.wrote.push(ix.file.file)
      if (previous.indices) stale.push(previous.indices.file)
      next.indices = ix.file
    } else if (previous.indices) {
      // Nothing newer: keep what is published (a rebuild starts from an empty manifest, so it has to be carried over).
      next.indices = previous.indices
      urls[previous.indices.file] = previous.urls[previous.indices.file]
    }
    const sv = await refreshSurveillance(deps, h.NSE.dates, meta, previous, config, report)
    if (sv.issue) res.surveillanceIssue = sv.issue
    if (sv.file) {
      urls[sv.file.file] = sv.url!
      res.wrote.push(sv.file.file)
      if (previous.surveillance) stale.push(previous.surveillance.file)
      next.surveillance = sv.file
    } else if (previous.surveillance) {
      next.surveillance = previous.surveillance
      urls[previous.surveillance.file] = previous.urls[previous.surveillance.file]
    }
  }

  if (discarded) stale.push(...filesOf(discarded))
  // Never drop a file the manifest being published still points at, nor, while staging, anything clients are using now.
  const keep = new Set([...filesOf(next), ...(publishing ? [] : filesOf(previous))])
  const doomed = [...new Set(stale)].filter(f => !keep.has(f))
  for (const f of doomed) delete urls[f]
  await publish(deps, publishing ? { ...next, retired: previous.retired } : { ...previous, staging: next }, doomed)
  res.wrote.push('manifest.json')
  return finish()
}

export const realDeps = (store: Store): Deps => ({ ...realNet, store, now: () => Date.now() })

/** The exchange archives are slow or flaky at times; a couple of quick retries on timeouts and 5xx saves a whole restart. */
async function patiently<T>(url: string, read: (r: Response) => Promise<T>, none: T): Promise<{ status: number; body: T }> {
  let last: unknown
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const r = await fetch(url, { headers: { 'user-agent': 'Mozilla/5.0 (compatible; stock-analyzer-ingest)', accept: '*/*' }, signal: AbortSignal.timeout(15_000) })
      if (r.status >= 500) { await r.body?.cancel(); last = new Error(`HTTP ${r.status}`); await new Promise(res => setTimeout(res, 800 * (attempt + 1))); continue }
      return { status: r.status, body: r.status === 200 ? await read(r) : (await r.body?.cancel(), none) }
    } catch (e) {
      last = e
      await new Promise(res => setTimeout(res, 800 * (attempt + 1)))
    }
  }
  throw last instanceof Error ? last : new Error(String(last))
}

export const realNet: Net = {
  fetchText: async url => {
    const { status, body } = await patiently(url, r => r.text(), '')
    return { status, text: body }
  },
  fetchBytes: async url => {
    const { status, body } = await patiently(url, async r => new Uint8Array(await r.arrayBuffer()), new Uint8Array())
    return { status, bytes: body }
  },
  fetchGzJson: async url => {
    const r = await fetch(url, { headers: { 'user-agent': 'Mozilla/5.0 (compatible; stock-analyzer-ingest)' }, signal: AbortSignal.timeout(60_000) })
    if (r.status !== 200) { await r.body?.cancel(); return { status: r.status, json: null } }
    const buf = Buffer.from(await r.arrayBuffer())
    const raw = buf[0] === 0x1f && buf[1] === 0x8b ? gunzipSync(buf) : buf
    return { status: 200, json: JSON.parse(raw.toString('utf8')) }
  },
  fetchJson: async url => {
    const r = await fetch(url, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(20_000) })
    return { status: r.status, json: await r.json().catch(() => null) }
  },
}
