import { createHash } from 'node:crypto'
import { gunzipSync } from 'node:zlib'
import { admissible, applyDay, emptyHistory, mergeHistories, prune, sliceOf, type DayRow, type History } from './history.js'
import { parseBse, parseNse, type Parsed } from './parse.js'
import { buildPulse } from './pulse.js'
import { afterClose } from './refresh.js'
import { buildSearchIndex, enrichHistory, enrichRow, INDUSTRY_LISTS, parseIndustryCsv, parseUpstoxNse, UPSTOX_NSE_MASTER, type Meta } from './meta.js'
import { emptyManifest, type FileRef, type Manifest, type Store } from './store.js'

/**
 * Daily ingest. One routine serves both the nightly cron (one new day) and the first-time backfill (about a year of days):
 * it advances the stored history day by day from wherever it stopped, so an interrupted run simply continues next time.
 *
 * Write budget on Vercel Hobby (2,000 uploads a month): a few new days are written as small delta files; a long catch-up, or a
 * week of deltas, is folded into one new snapshot. So a normal month costs roughly 40 uploads.
 */
/**
 * Bump this whenever a change to the ingest rules makes already-published data wrong or incomplete (what is included, how it is
 * adjusted, which fields exist). The next ingest then rebuilds the history from scratch by itself, so a deploy that changes the
 * data fixes the data without anyone running a special command. Never bump it for changes that only affect new days.
 */
export const DATA_VERSION = 2

export interface Fetched { status: number; text: string }
export interface Deps {
  store: Store
  fetchText: (url: string) => Promise<Fetched>
  fetchJson: (url: string) => Promise<{ status: number; json: unknown }>
  /** A gzipped JSON file served as plain bytes. */
  fetchGzJson: (url: string) => Promise<{ status: number; json: unknown }>
  now: () => number
}

export interface Options {
  /** Stop starting new days after this many ms (leave headroom under the function limit). */
  budgetMs?: number
  /** First session to fetch when starting from nothing. */
  startDate?: string
  maxDays?: number
  /** Re-fetch company metadata and rewrite the snapshots even when there is no new day. */
  refreshMeta?: boolean
  /** Throw away the published history and rebuild it from the start (one time, after the rules for what to include change). */
  rebuild?: boolean
}

export interface Result {
  applied: string[]
  skipped: string[]
  /** Why it stopped early, if it did. */
  stopped: string | null
  /** True when this run threw the old data away and started over (asked for, or the data version was outdated). */
  rebuilt?: boolean
  /** Days applied with one exchange's file missing (an older day, so not just late). Its stocks have no bar that day. */
  oneSided?: { date: string; missing: 'NSE' | 'BSE' }[]
  /** True when a rebuild is still catching up: its progress is saved, but the published data is unchanged. */
  staged?: boolean
  /** Set when metadata could not be refreshed; prices are unaffected. */
  metaError?: string
  /** Indices that failed to load or end before the stocks do. They keep their last known bars, under their own date. */
  indexIssues?: string[]
  latestDate: string | null
  wrote: string[]
}

const DAY = 86_400_000
/**
 * How long a replaced file stays downloadable. The manifest endpoint may serve a copy up to 65 minutes old (s-maxage plus
 * stale-while-revalidate in api/data/manifest.ts), and everything that copy points at must still exist.
 */
export const RETIRE_MS = 2 * 3600_000
const IST = 5.5 * 3600_000
export const istDay = (ms: number) => new Date(ms + IST).toISOString().slice(0, 10)
const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10)
const isWeekend = (d: string) => { const w = new Date(`${d}T00:00:00Z`).getUTCDay(); return w === 0 || w === 6 }
const ddmmyyyy = (d: string) => `${d.slice(8, 10)}${d.slice(5, 7)}${d.slice(0, 4)}`

export const nseUrl = (d: string) => `https://nsearchives.nseindia.com/products/content/sec_bhavdata_full_${ddmmyyyy(d)}.csv`
export const bseUrl = (d: string) => `https://www.bseindia.com/download/BhavCopy/Equity/BhavCopy_BSE_CM_0_0_0_${d.replaceAll('-', '')}_F_0000.CSV`

export const INDICES = [
  { id: 'NSE:NIFTY50', name: 'Nifty 50', key: 'NSE_INDEX|Nifty 50' },
  { id: 'NSE:NIFTYBANK', name: 'Bank Nifty', key: 'NSE_INDEX|Nifty Bank' },
  { id: 'NSE:NIFTYIT', name: 'Nifty IT', key: 'NSE_INDEX|Nifty IT' },
  { id: 'NSE:NIFTYFIN', name: 'Fin Services', key: 'NSE_INDEX|Nifty Fin Service' },
  { id: 'NSE:NIFTYMID', name: 'Midcap Select', key: 'NSE_INDEX|NIFTY MID SELECT' },
  { id: 'NSE:NIFTY500', name: 'Nifty 500', key: 'NSE_INDEX|Nifty 500' },
  { id: 'NSE:INDIAVIX', name: 'India VIX', key: 'NSE_INDEX|India VIX' },
  { id: 'BSE:SENSEX', name: 'Sensex', key: 'BSE_INDEX|SENSEX' },
  { id: 'BSE:BSE500', name: 'BSE 500', key: 'BSE_INDEX|BSE500' },
  { id: 'BSE:BANKEX', name: 'Bankex', key: 'BSE_INDEX|BANKEX' },
] as const

export interface IndexFile { date: string; items: { id: string; name: string; bars: [string, number, number, number, number][] }[] }

type Outcome = { kind: 'rows'; rows: DayRow[] } | { kind: 'missing' } | { kind: 'error'; why: string }

async function fetchDay(deps: Deps, url: string, parse: (t: string) => Parsed | null, date: string): Promise<Outcome> {
  let r: Fetched
  try { r = await deps.fetchText(url) } catch (e) { return { kind: 'error', why: e instanceof Error ? e.message : String(e) } }
  if (r.status === 404) return { kind: 'missing' }
  if (r.status !== 200) return { kind: 'error', why: `HTTP ${r.status} for ${url}` }
  const p = parse(r.text)
  // BSE answers a date with no file (a holiday or weekend) with a 200 and an HTML page rather than a 404.
  if (!p) return /^\s*</.test(r.text) ? { kind: 'missing' } : { kind: 'error', why: `unexpected columns in ${url}` }
  // A file for another date (a redirect, or an exchange serving a stale file) must never be filed under this date.
  if (p.date !== date) return { kind: 'missing' }
  return { kind: 'rows', rows: p.rows }
}

const filesOf = (x: Manifest): string[] => [
  ...Object.values(x.snapshots).map(r => r?.file), ...x.deltas.map(d => d.file), x.search?.file, x.pulse?.file, x.indices?.file, x.meta?.file,
].filter((f): f is string => !!f)

/** Rebuild history from the latest snapshot plus deltas. */
async function load(store: Store, m: Manifest): Promise<History> {
  const parts: History[] = []
  for (const ex of ['NSE', 'BSE'] as const) {
    const ref = m.snapshots[ex]
    const p = ref ? await store.getJson<History>(ref.file) : null
    if (p) parts.push(p)
  }
  const out = parts.length ? mergeHistories(parts) : emptyHistory()
  const dates = [...new Set(m.deltas.map(d => d.date))].sort()
  for (const date of dates) {
    const rows: DayRow[] = []
    for (const d of m.deltas) if (d.date === date) rows.push(...((await store.getJson<DayRow[]>(d.file)) ?? []))
    applyDay(out, date, rows)
  }
  return out
}

async function fetchMeta(deps: Deps, date: string): Promise<Meta> {
  const nseRes = await deps.fetchGzJson(UPSTOX_NSE_MASTER)
  if (nseRes.status !== 200) throw new Error(`Upstox instrument master: HTTP ${nseRes.status}`)
  const nse = parseUpstoxNse(nseRes.json)
  if (!Object.keys(nse).length) throw new Error('Upstox instrument master had no NSE equities')
  const sector: Meta['sector'] = {}
  for (const url of INDUSTRY_LISTS) {
    try {
      const r = await deps.fetchText(url)
      const parsed = r.status === 200 ? parseIndustryCsv(r.text) : null
      if (parsed) Object.assign(sector, parsed)
    } catch { /* industries are optional */ }
  }
  return { date, nse, sector }
}

const lastDay = (i: IndexFile['items'][number] | undefined) => i?.bars[i.bars.length - 1]?.[0] ?? ''

/**
 * Index bars up to `target`. The source can lag the exchange files by hours, and has nothing new on a holiday, so whatever it has
 * is used and an index it fails on keeps its published bars. Every bar carries its date, which is what the app shows. Null when
 * nothing changed.
 */
async function refreshIndices(deps: Deps, target: string, stocksDate: string, previous: Manifest) {
  const from = addDays(target, -400)
  const old = previous.indices ? await deps.store.getJson<IndexFile>(previous.indices.file) : null
  const items: IndexFile['items'] = []
  const issues: string[] = []
  let loaded = 0
  for (const ix of INDICES) {
    const kept = old?.items.find(i => i.id === ix.id)
    let item = kept
    try {
      const r = await deps.fetchJson(`https://api.upstox.com/v3/historical-candle/${encodeURIComponent(ix.key)}/days/1/${target}/${from}`)
      const candles = ((r.json as { data?: { candles?: unknown[][] } })?.data?.candles ?? []) as [string, number, number, number, number][]
      if (r.status !== 200 || !candles.length) throw new Error(r.status !== 200 ? `HTTP ${r.status}` : 'no bars returned')
      const fresh = { id: ix.id, name: ix.name, bars: candles.map(c => [String(c[0]).slice(0, 10), c[1], c[2], c[3], c[4]] as [string, number, number, number, number]).reverse() }
      loaded++
      if (lastDay(fresh) >= lastDay(kept)) item = fresh
      if (lastDay(item) < stocksDate) issues.push(`${ix.name}: ends ${lastDay(item)}`)
    } catch (e) {
      issues.push(`${ix.name}: ${e instanceof Error ? e.message : String(e)}`)
    }
    if (item) items.push(item)
  }
  if (!loaded) return { issues, file: null }
  const date = items.map(lastDay).sort()[0]
  // Named by content: files are cached for a year, so different bars must never share a name.
  const file = `indices-${date}-${createHash('sha256').update(JSON.stringify(items)).digest('hex').slice(0, 8)}.json.gz`
  if (file === previous.indices?.file) return { issues, file: null }
  const url = await deps.store.putJson(file, { date, items } satisfies IndexFile)
  return { issues, file: { file, date } satisfies FileRef, url }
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
  const t0 = deps.now()
  const budget = opts.budgetMs ?? 200_000
  const today = istDay(t0)
  const previous = (await deps.store.getManifest()) ?? emptyManifest()
  // Rebuild when asked, or when the published data predates the current rules. A first-ever run has nothing to rebuild.
  const outdated = !!previous.latestDate && previous.dataVersion !== DATA_VERSION
  // A rebuild is built off to the side (`previous.staging`) and only replaces the published data once it has caught up, so a run
  // cut short by the time budget leaves what clients see untouched. Staging from older rules is thrown away.
  const staging = previous.staging?.dataVersion === DATA_VERSION ? previous.staging : undefined
  const discarded = previous.staging && !staging ? previous.staging : undefined
  const rebuild = !!staging || !!opts.rebuild || outdated
  // The carried-over meta file is not rewritten, so its URL has to be carried over too.
  const metaUrl = previous.meta ? previous.urls[previous.meta.file] : undefined
  const m: Manifest = staging ?? (rebuild ? { ...emptyManifest(), rev: previous.rev ?? 0, meta: previous.meta, urls: previous.meta && metaUrl ? { [previous.meta.file]: metaUrl } : {} } : previous)
  const h = await load(deps.store, m)
  let meta: Meta | null = m.meta ? await deps.store.getJson<Meta>(m.meta.file) : null
  let metaFresh = false
  const metaAgeDays = meta ? (t0 - Date.parse(`${meta.date}T00:00:00Z`)) / DAY : Infinity
  const metaError: { v?: string } = {}
  if (opts.refreshMeta || metaAgeDays > 7) {
    try { meta = await fetchMeta(deps, today); metaFresh = true } catch (e) { metaError.v = e instanceof Error ? e.message : String(e) }
  }
  const res: Result = { applied: [], skipped: [], stopped: null, latestDate: m.latestDate, wrote: [], ...(rebuild ? { rebuilt: true } : {}) }
  if (metaError.v) res.metaError = metaError.v
  const newDays: { date: string; rows: DayRow[] }[] = []

  let d = m.latestDate ? addDays(m.latestDate, 1) : opts.startDate ?? addDays(today, -380)
  for (; d <= today; d = addDays(d, 1)) {
    if (isWeekend(d)) continue
    if (deps.now() - t0 > budget || newDays.length >= (opts.maxDays ?? 400)) { res.stopped = 'time budget reached; run again to continue'; break }
    const [nse, bse] = await Promise.all([fetchDay(deps, nseUrl(d), parseNse, d), fetchDay(deps, bseUrl(d), parseBse, d)])
    const err = nse.kind === 'error' ? nse : bse.kind === 'error' ? bse : null
    if (err && err.kind === 'error') { res.stopped = `${d}: ${err.why}`; break }
    const rows = [...(nse.kind === 'rows' ? nse.rows : []), ...(bse.kind === 'rows' ? bse.rows : [])].map(r => enrichRow(r, meta))
    const recent = d >= addDays(today, -1)
    if (!rows.length) {
      // Both missing: a holiday if it is past, or simply not published yet if it is today.
      if (d === today) { res.stopped = 'today is not published yet'; break }
      res.skipped.push(d)
      continue
    }
    if ((nse.kind !== 'rows' || bse.kind !== 'rows') && recent) { res.stopped = `${d}: only one exchange has published so far`; break }
    // An older day with only one file is either a one-exchange holiday (rare, real) or a bad download. Blocking on it would stall
    // every later day, so it is applied but reported, never silent.
    if (nse.kind !== 'rows' || bse.kind !== 'rows') (res.oneSided ??= []).push({ date: d, missing: nse.kind !== 'rows' ? 'NSE' : 'BSE' })
    const kept = admissible(h, rows)
    applyDay(h, d, kept)
    newDays.push({ date: d, rows: kept })
    res.applied.push(d)
    res.latestDate = d
  }

  if (!newDays.length && !metaFresh) {
    // Indices are fetched again here when they are behind, so they catch up without waiting for the exchange files: the stocks
    // are only known once NSE and BSE publish, but an index bar for today exists as soon as the session is over.
    const ixDate = previous.indices?.date ?? ''
    const target = afterClose(t0) && today > (previous.latestDate ?? '') ? today : previous.latestDate
    if (!rebuild && previous.latestDate && target && ixDate < target) {
      const ix = await refreshIndices(deps, target, previous.latestDate, previous)
      if (ix.issues.length) res.indexIssues = ix.issues
      if (ix.file) {
        const urls = { ...previous.urls, [ix.file.file]: ix.url }
        const old = previous.indices ? [previous.indices.file] : []
        for (const f of old) delete urls[f]
        res.wrote.push(ix.file.file, 'manifest.json')
        await publish(deps, { ...previous, indices: ix.file, urls, updatedAt: new Date(deps.now()).toISOString() }, old)
      }
    }
    return res
  }
  // Published data is only replaced once the rebuild has reached the session the old data already had.
  const publishing = !rebuild || (res.latestDate ?? '') >= (previous.latestDate ?? '')
  if (!publishing) res.staged = true
  if (metaFresh && meta) enrichHistory(h, meta)

  const urls = { ...m.urls }
  // Manifests written before revisions existed have no `rev`; treat that as 0 rather than producing NaN.
  const rev = (m.rev ?? 0) + 1
  const next: Manifest = { ...m, dataVersion: DATA_VERSION, latestDate: res.latestDate, updatedAt: new Date(deps.now()).toISOString(), urls }
  const stale: string[] = []
  const foldIntoSnapshot = rebuild || metaFresh || !m.snapshots.NSE || newDays.length > 3 || new Set(m.deltas.map(x => x.date)).size + newDays.length > 7
  if (foldIntoSnapshot) {
    prune(h)
    next.snapshots = {}
    for (const ex of ['NSE', 'BSE'] as const) {
      const file = `snapshot-${ex}-${res.latestDate}-r${rev}.json.gz`
      urls[file] = await deps.store.putJson(file, sliceOf(h, ex))
      res.wrote.push(file)
      next.snapshots[ex] = { file, date: res.latestDate!, rev }
    }
    const searchFile = `search-${res.latestDate}-r${rev}.json.gz`
    urls[searchFile] = await deps.store.putJson(searchFile, buildSearchIndex(h))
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
      for (const ex of ['NSE', 'BSE'] as const) {
        const rows = day.rows.filter(r => r.ex === ex)
        if (!rows.length) continue
        const file = `delta-${ex}-${day.date}.json.gz`
        urls[file] = await deps.store.putJson(file, rows)
        res.wrote.push(file)
        next.deltas.push({ file, date: day.date, ex })
      }
    }
  }

  if (newDays.length || metaFresh) {
    const pulseFile = `pulse-${res.latestDate}-r${next.rev ?? rev}.json.gz`
    urls[pulseFile] = await deps.store.putJson(pulseFile, buildPulse(h))
    res.wrote.push(pulseFile)
    if (m.pulse && m.pulse.file !== pulseFile) stale.push(m.pulse.file)
    next.pulse = { file: pulseFile, date: res.latestDate!, rev: next.rev }
  }

  if (publishing) {
    const ix = await refreshIndices(deps, res.latestDate!, res.latestDate!, previous)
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
  }

  if (discarded) stale.push(...filesOf(discarded))
  // Never drop a file the manifest being published still points at, nor, while staging, anything clients are using now.
  const keep = new Set([...filesOf(next), ...(publishing ? [] : filesOf(previous))])
  const doomed = [...new Set(stale)].filter(f => !keep.has(f))
  for (const f of doomed) delete urls[f]
  await publish(deps, publishing ? { ...next, retired: previous.retired } : { ...previous, staging: next }, doomed)
  res.wrote.push('manifest.json')
  return res
}

export const realDeps = (store: Store): Deps => ({
  store,
  now: () => Date.now(),
  fetchText: async url => {
    // The exchange archives are slow or flaky at times; a couple of quick retries on timeouts and 5xx saves a whole restart.
    let last: unknown
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const r = await fetch(url, { headers: { 'user-agent': 'Mozilla/5.0 (compatible; stock-analyzer-ingest)', accept: '*/*' }, signal: AbortSignal.timeout(15_000) })
        if (r.status >= 500) { await r.body?.cancel(); last = new Error(`HTTP ${r.status}`); await new Promise(res => setTimeout(res, 800 * (attempt + 1))); continue }
        return { status: r.status, text: r.status === 200 ? await r.text() : (await r.body?.cancel(), '') }
      } catch (e) {
        last = e
        await new Promise(res => setTimeout(res, 800 * (attempt + 1)))
      }
    }
    throw last instanceof Error ? last : new Error(String(last))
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
})
