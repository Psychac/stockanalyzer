import type { ArchiveConfig, MarketConfig } from '../../../src/config/schema.js'
import type { SourceReport } from '../job.js'
import type { ActionSource, IndexBars, IndexSource, OldPriceSource, PriceSource, Source } from '../source.js'
import { ActionList, doubtWords, type Listed } from './actions.js'
import { OLDER_INDEX, addDay, buildShards, emptyYear, matchStocks, shardOf, sightingsIn, type Matches, type OlderIndex, type Sighting, type YearFile } from './archive.js'
import { EXCHANGES, type Exchange } from './history.js'
import { SOURCES, fetchDay, type Deps, type IndexFile } from './ingest.js'
import type { Meta } from './meta.js'

/**
 * The older prices: walks each exchange's daily files, newest year first, and builds the archive from them (see archive.ts).
 * It stops when its time is up and goes on from there the next time. What it has read is only stored once a year is complete or
 * the time is up, because storage operations are limited: a first run takes roughly 500 of the 2,000 a month, building again 300.
 *
 * Its files are its own: the nightly job neither reads nor deletes them. The app finds them through OLDER_INDEX.
 */
export const STATE = 'older/state.json.gz'
/** Raise it when the rules that turn the year files into shards change: the shards are then built again. */
const RULES = 3
/** A day whose file cannot be used is left out. This many in a row is not the file's fault, so nothing more is asked for. */
const TROUBLE = 3
/** Days without a file, one after another, after which something must be wrong. The longest real closures are about a week. */
const SILENCE = 15
/** The shards are built in this many rounds, as all stocks at once may not fit in memory. */
const ROUNDS = 4
/** A round takes about 90 seconds on Vercel, which ends a call a minute after its time is up. One is only begun with this much left, or at the start of a call. */
const ROUND_MS = 120_000
/** Splits that disagree with the list, named one by one. */
const NAMED = 5
/** Seconds the app may use an index that has been replaced. */
const INDEX_AGE = 300

interface YearEntry { file: string | null; /** The first day with prices. */ first?: string; /** The last day asked for. */ at: string; days: number; /** Days whose file could not be used. */ bad: string[] }
interface Stats { stocks: number; unknown: number; gaps: string[]; doubts: number; examples: string[] }
export interface BuiltArchive extends Stats { from: string; to: string; count: number; rules: number; shards: (string | null)[]; listIssue?: string }
interface ExchangeState {
  /** The day this archive goes up to, or will when it is finished. */
  target: string
  /** Reading or building is not finished. What was built before stays in use until then. */
  open: boolean
  years: Record<string, YearEntry>
  /** The newest year without a single file: the exchange has none from before it either. */
  none?: string
  matches?: string
  building?: Stats & { round: number; rules?: number; shards: (string | null)[] }
  built?: BuiltArchive
  /** Counts the files written, so that none is ever overwritten. */
  rev: number
}
export interface ArchiveState {
  version: 1
  ex: Partial<Record<Exchange, ExchangeState>>
  /** NSE's list of splits, read from the newest year back to `back`. */
  list?: { file: string; back: number; rules?: number; issue?: string }
  /** The years of the indices, up to `to`. */
  indices?: { file: string; to: string }
}

export interface BackfillOptions { market: MarketConfig; archive: ArchiveConfig; budgetMs: number; rebuild?: boolean; onProgress?: (text: string) => void }
export interface ExchangeReport { ex: Exchange; open: boolean; target: string; /** The oldest day read so far. */ back?: string; bad: string[]; built?: BuiltArchive; error?: string }
export interface BackfillResult { state: 'done' | 'more' | 'failed'; /** False when there was nothing to do. */ worked: boolean; exchanges: ExchangeReport[]; sources: SourceReport[]; /** Why there are no older index levels. */ indexIssue?: string }

const shift = (d: string, days: number) => new Date(Date.parse(`${d}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10)
const min = (a: string, b: string) => (a < b ? a : b)
const text = (e: unknown) => (e instanceof Error ? e.message : String(e))

/** The older files up to the day they are used for, the present ones after it. */
export function sourceFor(sources: readonly Source[], ex: Exchange, date: string): PriceSource | OldPriceSource | undefined {
  return sources.find((s): s is OldPriceSource => s.kind === 'old-prices' && s.exchange === ex && date <= s.until)
    ?? sources.find((s): s is PriceSource => s.kind === 'prices' && s.exchange === ex)
}

const endOf = (year: number | string, s: ExchangeState) => min(`${year}-12-31`, s.target)
/** The newest year with days left to read. */
function nextYear(s: ExchangeState, fromYear: number): string | null {
  for (let y = Number(s.target.slice(0, 4)); y >= fromYear && String(y) !== s.none; y--) {
    if (!s.years[y] || s.years[y].at < endOf(y, s)) return String(y)
  }
  return null
}
/** Years with prices, oldest first. */
const yearsOf = (s: ExchangeState) => Object.keys(s.years).filter(y => s.years[y].file).sort()

export async function backfill(deps: Deps, o: BackfillOptions, sources: readonly Source[] = SOURCES.list): Promise<BackfillResult> {
  const { store } = deps
  const until = deps.now() + o.budgetMs
  const timeUp = () => deps.now() >= until
  /** Whether a long step fits. With most of the time still there it is begun anyway, so that every call gets further. */
  const fits = (ms: number) => until - deps.now() >= Math.min(ms, o.budgetMs * 0.75)
  const [found, manifest] = await Promise.all([store.getJson<ArchiveState>(STATE), store.getManifest()])
  const state: ArchiveState = found ?? { version: 1, ex: {} }
  const problems = new Map<Exchange, string>()
  const reports = new Map<string, SourceReport>()

  // One at a time, so an older state never lands on a newer one. Files are deleted once nothing points at them any more.
  let indexIssue: string | undefined, readIndex = false
  let saving = Promise.resolve()
  const save = (gone: (string | null | undefined)[] = []) => saving = saving.then(async () => {
    await store.putJson(STATE, state)
    await store.remove(gone.filter((f): f is string => !!f))
  })
  const nameFor = (ex: Exchange, s: ExchangeState, what: string) => `older/${ex}-${what}-${++s.rev}.json.gz`

  const active: [Exchange, ExchangeState][] = []
  const dropped: (string | null | undefined)[] = []
  // What was begun under other rules is not gone on with, or the archive would be a mix of both.
  if (state.list && state.list.rules !== RULES && Object.values(state.ex).some(s => s.open)) { dropped.push(state.list.file); state.list = undefined }
  for (const s of Object.values(state.ex)) if (s.building && s.building.rules !== RULES) { dropped.push(...s.building.shards); s.building = undefined }
  for (const ex of EXCHANGES) {
    const latest = manifest?.latest?.[ex] ?? manifest?.latestDate
    if (!latest) continue
    const s = state.ex[ex] ??= { target: latest, open: true, years: {}, rev: 0 }
    const { built } = s
    if (!s.open && built) {
      const due = shift(built.to, o.archive.renewDays) <= latest || built.rules !== RULES || built.count !== o.archive.shards || nextYear(s, o.archive.fromYear) !== null
      if (!o.rebuild && !due) continue
      dropped.push(state.list?.file)
      state.list = undefined
      s.target = latest
      s.open = true
      // Years with a day that could not be used, or seems to be missing, get another chance.
      if (o.rebuild) for (const [y, e] of Object.entries(s.years)) if (e.bad.length || built.gaps.some(g => g.startsWith(y))) { dropped.push(e.file); delete s.years[y] }
    }
    active.push([ex, s])
  }

  const at = new Map<Exchange, string>()
  const say = (ex: Exchange, what: string) => { at.set(ex, `${ex} ${what}`); o.onProgress?.([...at.values()].join(', ')) }

  async function readYear(ex: Exchange, s: ExchangeState, year: string) {
    const had = s.years[year] as YearEntry | undefined
    let file = had?.file ? await store.getJson<YearFile>(had.file) : null
    // A file that is gone means reading its year again.
    const e: YearEntry = had && (file || !had.file) ? { ...had, bad: [...had.bad] } : { file: null, at: shift(`${year}-01-01`, -1), days: 0, bad: [] }
    file ??= emptyYear()
    const end = endOf(year, s), start = shift(`${year}-01-01`, -1)
    let trouble: string[] = []
    while (e.at < end && !timeUp() && !problems.has(ex)) {
      const days: string[] = []
      // Weekends too: there have been sessions on them, and the calendar does not know the older years.
      for (let d = shift(e.at, 1); d <= end && days.length < o.archive.atOnce; d = shift(d, 1)) days.push(d)
      say(ex, days[0])
      const got = await Promise.all(days.map(async date => {
        const source = sourceFor(sources, ex, date)
        return { date, source, day: source ? await fetchDay(deps, source, date, o.market) : { kind: 'missing' as const } }
      }))
      for (const { date, source, day } of got) {
        e.at = date
        if (day.kind === 'error') {
          e.bad.push(date)
          trouble.push(date)
          if (source?.kind === 'old-prices') reports.set(source.id, { ...reports.get(source.id), id: source.id, error: day.why })
          if (trouble.length < TROUBLE) continue
          problems.set(ex, `${day.why} (${date})`)
          // Ask for these again the next time.
          e.at = shift(trouble[0], -1)
          e.bad = e.bad.filter(d => !trouble.includes(d))
          break
        }
        trouble = []
        if (day.kind !== 'rows' || !day.rows.length) continue
        addDay(file, date, day.rows)
        e.first ??= date
        e.days++
        if (source?.kind === 'old-prices') {
          const r = reports.get(source.id)
          if (!r?.day || r.day < date) reports.set(source.id, { ...r, id: source.id, day: date })
        }
      }
      // An exchange that stops answering can look like one without files: BSE sends a web page either way. The very first files
      // may be missing from the start of a year, but not once there are some, nor in the newest year.
      const since = file.dates.at(-1) ?? (yearsOf(s).length ? null : start)
      if (!problems.has(ex) && !e.bad.length && since && shift(since, SILENCE) <= e.at) {
        problems.set(ex, `no file for any day after ${since}`)
        e.at = since
      }
    }
    if (had && e.at === had.at && file.dates.length === had.days) return
    if (e.at >= end && !e.days && !e.bad.length) {
      // The exchange has nothing older, if it still gives a day it gave before.
      const good = s.years[Number(year) + 1]?.first
      const source = good && sourceFor(sources, ex, good)
      if (source && (await fetchDay(deps, source, good, o.market)).kind !== 'rows') { problems.set(ex, `no file for any day of ${year}, nor for ${good}, which it had before`); return }
      if (good) s.none = year
    }
    if (e.days) {
      e.file = nameFor(ex, s, year)
      await store.putJson(e.file, file)
    }
    s.years[year] = e
    await save([had?.file])
  }

  async function readAll([ex, s]: [Exchange, ExchangeState]) {
    for (let year = nextYear(s, o.archive.fromYear); year && !timeUp() && !problems.has(ex); year = nextYear(s, o.archive.fromYear)) await readYear(ex, s, year)
  }

  async function publishIndex() {
    const index: OlderIndex = { version: 1, ex: {}, ...(state.indices && { indices: state.indices.file }) }
    for (const x of EXCHANGES) { const a = state.ex[x]?.built; if (a) index.ex[x] = { from: a.from, to: a.to, files: a.shards } }
    await store.putJson(OLDER_INDEX, index, INDEX_AGE)
  }

  /** The indices' levels since the oldest year, for the market mood in a long test. A few requests. */
  async function readIndices(to: string) {
    const source = sources.find((s): s is IndexSource => s.kind === 'indices')
    if (!source) return
    o.onProgress?.('Older index levels')
    const byId = new Map<string, IndexBars>()
    let why = 'nothing was returned'
    try {
      for (const x of source.parse(await source.fetch(deps, to, o.market, `${o.archive.fromYear}-01-01`))) {
        if ('problem' in x) { why = x.problem; continue }
        byId.set(x.id, { id: x.id, name: x.name, bars: [...byId.get(x.id)?.bars ?? [], ...x.bars] })
      }
    } catch (e) { why = text(e) }
    if (!byId.size) { indexIssue = why; return }
    const items = [...byId.values()].map(x => ({ ...x, bars: x.bars.sort((a, b) => a[0].localeCompare(b[0])) }))
    const old = state.indices?.file
    state.indices = { file: `older/indices-${to}-${deps.now()}.json.gz`, to }
    await store.putJson(state.indices.file, { date: to, items } satisfies IndexFile)
    await publishIndex()
    await save([old])
  }

  /** The splits of all years. When it cannot be read, what there is of it is used. */
  async function readList(newest: number, oldest: number): Promise<Listed[] | null> {
    let listed = state.list ? await store.getJson<Listed[]>(state.list.file) : null
    let l = listed && state.list ? { ...state.list } : { file: '', back: newest + 1, rules: RULES }
    listed ??= []
    const source = sources.find((s): s is ActionSource => s.kind === 'actions')
    if (l.issue || l.back <= oldest) return listed
    const before = l.back
    while (l.back > oldest && !timeUp() && !l.issue) {
      const year = l.back - 1
      o.onProgress?.(`Splits and bonuses of ${year}`)
      try {
        if (!source) throw new Error('there is no source for it')
        const from = `${year}-01-01`, to = active.reduce((a, [, s]) => (s.target > a ? s.target : a), from)
        const got = source.parse(await source.fetch(deps, min(`${year}-12-31`, to), o.market, from))
        // Only of that year, so an answer for other days than asked for never counts an event twice.
        listed.push(...got.map(x => ({ ...x, actions: x.actions.filter(a => a.exDate.startsWith(`${year}`)) })).filter(x => x.actions.length))
        l.back = year
      } catch (e) { l = { ...l, issue: `${text(e)}, for ${year}` } }
    }
    if (l.back === before && !l.issue) return null
    const old = state.list?.file
    l.file = `older/splits-${newest}-${l.back}-${deps.now()}.json.gz`
    await store.putJson(l.file, listed)
    state.list = l
    await save([old])
    return l.issue || l.back <= oldest ? listed : null
  }

  async function build(ex: Exchange, s: ExchangeState, listed: Listed[]) {
    const years = yearsOf(s)
    const load = async (year: string) => {
      const y = await store.getJson<YearFile>(s.years[year].file!)
      if (y) return y
      delete s.years[year]
      await save()
      throw new Error(`the prices of ${year} are gone and have to be read again`)
    }
    let matches = s.matches ? await store.getJson<Matches>(s.matches) : null
    if (!matches) {
      if (!fits(ROUND_MS)) return
      say(ex, 'matching companies')
      const seen: Sighting[] = []
      for (const y of years) seen.push(...sightingsIn(y, await load(y)))
      const meta = manifest?.meta ? await store.getJson<Meta>(manifest.meta.file) : null
      const known = ex === 'NSE' ? Object.fromEntries(Object.entries(meta?.nse ?? {}).map(([sym, [isin]]) => [`NSE:${sym}`, isin])) : {}
      matches = matchStocks(seen, known, o.archive.matchDays)
      s.matches = nameFor(ex, s, 'companies')
      s.building = undefined
      await store.putJson(s.matches, matches)
      await save()
    }
    const m = matches
    const list = new ActionList(listed)
    while (fits(ROUND_MS)) {
      const b = s.building ?? { round: 0, shards: [], stocks: 0, unknown: m.unknown, gaps: [], doubts: 0, examples: [] }
      say(ex, `part ${b.round + 1} of ${ROUNDS}`)
      const count = o.archive.shards
      const wanted = (n: number) => n % ROUNDS === b.round
      const loaded: { year: string; file: YearFile }[] = []
      for (const year of years) {
        const { dates, stocks } = await load(year)
        const mine = Object.entries(stocks).filter(([id]) => wanted(shardOf(m.ids[year]?.[id] ?? id, count)))
        loaded.push({ year, file: { version: 1, dates, stocks: Object.fromEntries(mine) } })
      }
      const done = buildShards(ex, loaded, m, list, count, wanted)
      const shards = Array.from({ length: count }, (_, i) => b.shards[i] ?? null)
      for (const [n, shard] of done.shards) {
        const file = nameFor(ex, s, `part${n}`)
        await store.putJson(file, shard)
        shards[n] = file
      }
      s.building = {
        round: b.round + 1, rules: RULES, shards, unknown: b.unknown, stocks: b.stocks + [...done.shards.values()].reduce((a, x) => a + Object.keys(x.stocks).length, 0),
        gaps: [...new Set([...b.gaps, ...done.gaps])].sort(), doubts: b.doubts + done.doubts.length,
        examples: [...b.examples, ...done.doubts.map(doubtWords)].slice(0, NAMED),
      }
      if (s.building.round < ROUNDS) { await save(); continue }
      const { round: _, rules: _rules, ...stats } = s.building
      const old = [s.matches, ...(s.built?.shards ?? [])]
      s.built = { ...stats, from: loaded[0].file.dates[0], to: s.target, count, rules: RULES, ...(state.list?.issue && { listIssue: state.list.issue }) }
      s.open = false
      s.building = s.matches = undefined
      await publishIndex()
      await save(old)
      return
    }
  }

  if (dropped.length) await save(dropped)
  const newestDay = Object.values(state.ex).reduce((a, s) => (s.target > a ? s.target : a), '')
  if (newestDay && !timeUp() && (state.indices?.to ?? '') < newestDay) { readIndex = true; await readIndices(newestDay) }
  if (active.length && !timeUp()) {
    // The exchanges are asked side by side, as they are different sites.
    await Promise.all(active.map(readAll))
    const ready = active.filter(([ex, s]) => !problems.has(ex) && !nextYear(s, o.archive.fromYear) && yearsOf(s).length)
    // The list is read once, for both, so it waits until both are ready or the other one cannot go on.
    if (ready.length && !timeUp() && ready.length + problems.size === active.length) {
      const newest = Math.max(...active.map(([, s]) => Number(s.target.slice(0, 4))))
      const listed = await readList(newest, Math.min(...ready.map(([, s]) => Number(yearsOf(s)[0]))))
      if (listed) for (const [ex, s] of ready) {
        if (timeUp()) break
        try { await build(ex, s, listed) } catch (e) { problems.set(ex, text(e)) }
      }
    }
  }
  await saving

  const exchanges = EXCHANGES.flatMap((ex): ExchangeReport[] => {
    const s = state.ex[ex]
    if (!s) return []
    const oldest = yearsOf(s)[0]
    return [{ ex, open: s.open, target: s.target, back: oldest, bad: Object.values(s.years).flatMap(y => y.bad).sort(), built: s.built, error: problems.get(ex) }]
  })
  return { state: problems.size ? 'failed' : active.some(([, s]) => s.open) ? 'more' : 'done', worked: active.length > 0 || readIndex, exchanges, sources: [...reports.values()], ...(indexIssue && { indexIssue }) }
}
