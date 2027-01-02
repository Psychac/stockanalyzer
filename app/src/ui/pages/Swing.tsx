import { useMemo, useRef, useState } from 'react'
import { REQUIRES_LABEL, blankScanner, duplicateScanner, isPreset } from '../../domain/presets'
import { marks } from '../../domain/board'
import { lockMark } from '../../domain/circuit'
import { watchMark } from '../../domain/surveillance'
import { sessionOpen } from '../../domain/time'
import { fmtNum, leftOutWords, ruleLabel, scannerSchema, type Group, type Node, type NodeResult, type ScanResult, type ScannerConfig } from '../../domain/scanner'
import { resultOf } from '../../domain/journal'
import { company } from '../../domain/words'
import { staleNote } from '../../market/freshness'
import { isSynthetic } from '../../providers/registry'
import { useConfig } from '../../stores/config'
import { useJournal } from '../../stores/journal'
import { useLive } from '../../stores/live'
import { useMarket } from '../../stores/market'
import { go } from '../../stores/nav'
import { allScanners, deleteScanner, runMarketScan, runWatchlistScan, saveScanner, useScanners } from '../../stores/scanners'
import { openChart } from '../../stores/stocks'
import { isIndex, useWatchlist } from '../../stores/watchlist'
import { Change, Disclaimer, Icon, PageTitle, Pass, Progress, Score, Segmented, StarButton } from '../components/bits'
import { MoodCard } from '../components/MoodCard'
import { ScannerBuilder } from '../components/ScannerBuilder'
import { dateTime, dayLong, price } from '../format'
import { usePrices, useTradeAlerts, useWide } from '../hooks'

type Universe = 'watchlist' | 'NSE' | 'BSE' | 'ALL'
const recall = (key: string) => { try { return localStorage.getItem(key) } catch { return null } }
const remember = (key: string, v: string) => { try { localStorage.setItem(key, v) } catch { /* lasts until the app is closed */ } }

/** The way to the trades you took, with how many are open. */
function JournalLink() {
  const trades = useJournal(s => s.trades)
  const open = trades.filter(t => resultOf(t).left > 0).length
  const stops = useTradeAlerts().filter(a => a.kind === 'stop').length
  usePrices()
  return (
    <button className="card mt-3 flex w-full items-center gap-3 text-left" onClick={() => go('swing', 'journal')}>
      <span className="min-w-0 flex-1"><span className="card-title block">Your trades</span><span className="note block">{trades.length ? `${open} open, ${trades.length - open} finished` : 'Keep a record of what you take, and see if it works'}</span>{stops > 0 && <span className="mt-0.5 block text-sm font-semibold text-warn">{stops} at or below {stops === 1 ? 'its stop' : 'their stops'}</span>}</span>
      <Icon name="next" className="size-5 text-mute" />
    </button>
  )
}

/** How many scanners show before "All scanners" is tapped. */
const FIRST = 4

export function SwingPage() {
  const user = useScanners(s => s.userScanners)
  const runs = useScanners(s => s.runs)
  const scan = useScanners(s => s.scan)
  const status = useLive(s => s.marketStatus)
  const instruments = useLive(s => s.instruments)
  const market = useMarket(s => s.market)
  const marketSectors = useMarket(s => s.marketSectors)
  const watchCount = useWatchlist(s => s.shortlist.filter(x => !isIndex(x.instrumentId)).length)
  const defaults = useConfig(s => s.values.scanners)
  const scanners = useMemo(() => allScanners(user, defaults), [user, defaults])
  const wide = useWide()

  const [selId, setSelId] = useState(() => recall('scanner') ?? scanners[0].id)
  const [all, setAll] = useState(false)
  const [editing, setEditing] = useState<{ cfg: ScannerConfig; isNew: boolean } | null>(null)
  const [showAll, setShowAll] = useState(false)
  const [universe, setUniverse] = useState<Universe>(() => { const v = recall('scanUniverse'); return v === 'BSE' || v === 'ALL' || v === 'watchlist' ? v : 'NSE' })
  const [limit, setLimit] = useState(20)
  const [listedOnce, setListedOnce] = useState(() => recall('listedOnce') !== '0')
  const [note, setNote] = useState<string | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const resultsRef = useRef<HTMLElement>(null)

  const sel = scanners.find(s => s.id === selId) ?? scanners[0]
  const run = runs[sel.id]
  const matches = run?.results.filter(r => r.matched) ?? []
  const shown = run?.matchesOnly || !showAll ? matches : run?.results ?? []
  const blocked = sel.requires ? REQUIRES_LABEL[sel.requires] : null
  const marketScan = universe !== 'watchlist'
  const scanning = !!scan || market.status === 'loading'
  // Live and demo stocks name sectors differently from the market list; both are offered, and a stock matches on its own name.
  const sectors = useMemo(() => [...new Set([...instruments.map(i => i.sector), ...marketSectors])].sort(), [instruments, marketSectors])
  // The first few, and always the chosen one.
  const tiles = all || wide ? scanners : [...new Set([...(scanners.indexOf(sel) >= FIRST ? [sel] : []), ...scanners])].slice(0, FIRST)

  const pick = (id: string) => { setSelId(id); remember('scanner', id); setLimit(20); setShowAll(false); setNote(null) }
  const start = () => {
    setLimit(20)
    if (marketScan) void runMarketScan(sel, universe, { listedOnce })
    else void runWatchlistScan(sel)
  }
  const edit = () => setEditing(isPreset(sel.id) ? { cfg: duplicateScanner(sel, `${sel.name} (mine)`), isNew: true } : { cfg: sel, isNew: false })
  const onSave = async (cfg: ScannerConfig) => { await saveScanner(cfg); setEditing(null); pick(cfg.id) }

  const exportOne = () => {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([JSON.stringify(sel, null, 2)], { type: 'application/json' }))
    a.download = `scanner-${sel.name.toLowerCase().replace(/\W+/g, '-')}.json`
    a.click()
    URL.revokeObjectURL(a.href)
  }
  const importOne = async (f: File) => {
    try {
      const parsed = scannerSchema.parse(JSON.parse(await f.text())) as ScannerConfig
      const copy = duplicateScanner(parsed, parsed.name)
      await saveScanner(copy)
      pick(copy.id)
      setNote(`Imported "${copy.name}".`)
    } catch (e) { setNote(`Not imported: ${e instanceof Error ? e.message.slice(0, 120) : 'the file is not a scanner'}`) }
  }

  const title = !run ? 'Find a swing trade' : matches.length === 0 ? `Nothing matches ${sel.name}` : `${matches.length} ${matches.length === 1 ? 'stock matches' : 'stocks match'} ${sel.name}`
  return (
    <>
      <PageTitle title={title}>{run ? sel.description : 'Pick a scanner and run it to see which stocks fit.'}</PageTitle>
      <MoodCard />
      <JournalLink />
      <button className="card mt-3 flex w-full items-center gap-3 text-left" onClick={() => go('swing', 'test')}>
        <span className="min-w-0 flex-1"><span className="card-title block">Test the strategies</span><span className="note block">Would these plans have made money?</span></span>
        <Icon name="next" className="size-5 text-mute" />
      </button>
      <div className="wide:grid wide:grid-cols-[340px_1fr] wide:items-start wide:gap-4">
        <div>
          <div role="group" aria-label="Scanners" className="mt-4 grid grid-cols-2 gap-2.5">
            {tiles.map(s => {
              const on = s.id === sel.id
              const n = runs[s.id]?.results.filter(r => r.matched).length
              return (
                <button key={s.id} aria-pressed={on} onClick={() => pick(s.id)} className={`flex min-w-0 flex-col gap-0.5 rounded-[18px] p-3.5 text-left transition-colors ${on ? 'bg-ink text-on-ink' : 'bg-panel'}`}>
                  {n === undefined ? <span className={`text-[13px] leading-[32px] ${on ? '' : 'text-mute'}`}>Not run yet</span> : <span className="text-[26px] leading-[32px] font-bold">{n}</span>}
                  <span className="text-[15px] font-semibold leading-snug">{s.name}</span>
                  <span className={`line-clamp-3 text-[13px] leading-snug ${on ? '' : 'text-mute'}`}>{s.requires ? REQUIRES_LABEL[s.requires] : isPreset(s.id) ? s.description : s.description || 'Yours'}</span>
                </button>
              )
            })}
          </div>
          <div className="flex flex-wrap justify-between gap-x-5 px-1">
            {!wide && scanners.length > FIRST && <button className="btn-text" onClick={() => setAll(!all)}>{all ? 'Fewer scanners' : `All ${scanners.length} scanners`}</button>}
            <button className="btn-text" onClick={() => setEditing({ cfg: blankScanner(), isNew: true })}>Make your own</button>
            <button className="btn-text" onClick={() => fileRef.current?.click()}>Import</button>
          </div>
          {note && <p className="note px-1" role="status">{note}</p>}
        </div>

        <section ref={resultsRef} className="card mt-3 wide:mt-4">
          <div className="flex items-baseline justify-between gap-3"><h2 className="card-title">{sel.name}</h2>{run && <span className="shrink-0 text-[13px] text-mute">{matches.length} of {run.universeSize.toLocaleString('en-IN')}</span>}</div>
          <div className="mt-3">
            <Segmented label="Where to look" value={universe} onPick={u => { setUniverse(u); remember('scanUniverse', u) }}
              options={[{ key: 'watchlist', label: 'My stocks' }, { key: 'NSE', label: 'NSE' }, { key: 'BSE', label: 'BSE' }, { key: 'ALL', label: 'Both' }]} />
          </div>
          {universe === 'ALL' && (
            <label className="mt-1 flex min-h-11 items-center gap-2.5 text-sm">
              <input type="checkbox" className="size-5 accent-ink" checked={listedOnce} onChange={e => { setListedOnce(e.target.checked); remember('listedOnce', e.target.checked ? '1' : '0') }} />
              Show a company listed on both only once
            </label>
          )}
          {blocked ? <p className="mt-3 rounded-xl bg-hint p-3 text-sm">{blocked}, which the app does not have yet.</p> : scanning ? <ScanProgress /> : (
            <button className={`btn mt-3 w-full ${run ? '' : 'btn-primary'}`} disabled={!marketScan && (status !== 'ready' || watchCount === 0)} onClick={start}>{run ? 'Run again' : 'Run'}</button>
          )}
          {!marketScan && watchCount === 0 && <p className="note mt-2">You follow no stocks yet. Choose NSE or BSE instead.</p>}
          {marketScan && staleNote(market.date) && <p className="mt-2 rounded-xl bg-hint p-3 text-sm">{staleNote(market.date)}</p>}
          {marketScan && market.message && <p className={`mt-2 text-sm ${market.status === 'error' ? 'text-down' : 'text-warn'}`}>{market.message}</p>}

          {run && (
            <>
              <p className="note mt-3">
                {run.universe ?? 'All stocks'}{run.results[0] ? `, on the prices of ${dayLong(Math.max(...run.results.map(r => r.asOf)))}` : ''}{isSynthetic(run.source) ? ' (demo)' : ''}. Ran {dateTime(run.ranAt)}. {leftOutWords(run.leftOut)}{run.surveillance && ` Surveillance list of ${dayLong(sessionOpen(run.surveillance))}.`}
                {run.surveillance === null && <span className="text-warn"> The surveillance list could not be read, so stocks an exchange is watching may be among these.</span>}
                {run.scannerVersion !== sel.version && <span className="text-warn"> The scanner has changed since. Run it again.</span>}
              </p>
              {shown.length === 0 && <p className="mt-4 mb-1 text-mute">Nothing fits right now. Try another scanner{marketScan ? '' : ', or look across NSE or BSE'}.</p>}
              <ul className="mt-1">{shown.slice(0, limit).map(r => <Result key={r.instrumentId} r={r} source={sel.name} />)}</ul>
              <div className="flex flex-wrap justify-center gap-x-6">
                {shown.length > limit && <button className="btn-text" onClick={() => setLimit(limit + 100)}>{shown.length - limit <= 100 ? `Show all ${shown.length}` : 'Show 100 more'}</button>}
                {!run.matchesOnly && run.results.length > matches.length && <button className="btn-text" onClick={() => setShowAll(!showAll)}>{showAll ? 'Only matches' : 'Show what did not match'}</button>}
              </div>
            </>
          )}

          <details className="mt-1">
            <summary className="btn-text list-none">About this scanner</summary>
            <p className="text-sm">{sel.description}</p>
            <ul className="mt-2"><Rules n={sel.root as Group} /></ul>
            <p className="note mt-2">
              Looks at {sel.universe.sectors.length ? sel.universe.sectors.join(', ') : 'all sectors'}{sel.universe.minPrice !== null && `, from ₹${sel.universe.minPrice}`}{sel.universe.maxPrice !== null && `, up to ₹${sel.universe.maxPrice}`}{sel.universe.minAvgTradedValueCr !== null && `, trading at least ₹${sel.universe.minAvgTradedValueCr} crore a day`}{(sel.universe.includeSme || defaults.includeSme) && ', SME stocks included'}{(sel.universe.skipT2t || defaults.skipT2t) && ', without trade-for-trade stocks'}{(sel.universe.skipLocked || defaults.skipLocked) && ', without stocks at a price limit'}{(sel.universe.includeWatched || defaults.includeWatched) && ', stocks under surveillance included'}{(sel.universe.includeUnchecked || defaults.includeUnchecked) && ', stocks with unknown surveillance status included'}. Version {sel.version}.
            </p>
            {marketScan && <Coverage />}
            <div className="mt-2 flex flex-wrap gap-2">
              <button className="btn" onClick={edit}>{isPreset(sel.id) ? 'Change a copy' : 'Edit'}</button>
              {!isPreset(sel.id) && <button className="btn" onClick={() => void saveScanner(duplicateScanner(sel)).then(() => setNote('Copied.'))}>Copy</button>}
              <button className="btn" onClick={exportOne}>Export</button>
              {!isPreset(sel.id) && <button className="btn text-down" onClick={() => { if (confirm(`Delete "${sel.name}"?`)) { void deleteScanner(sel.id); pick(scanners[0].id) } }}>Delete</button>}
            </div>
          </details>
        </section>
      </div>
      <input ref={fileRef} type="file" accept="application/json" hidden onChange={e => { const f = e.target.files?.[0]; if (f) void importOne(f); e.target.value = '' }} />
      <Disclaimer />
      {editing && <ScannerBuilder initial={editing.cfg} isNew={editing.isNew} sectors={sectors} onSave={cfg => void onSave(cfg)} onCancel={() => setEditing(null)} />}
    </>
  )
}

/** What speaks most for a match: its heaviest strong factor. */
const reason = (r: ScanResult) => [...r.factors].filter(f => f.score !== null && f.weight > 0).sort((a, b) => b.score! * b.weight - a.score! * a.weight)[0]?.note

function Result({ r, source }: { r: ScanResult; source: string }) {
  const [open, setOpen] = useState(false)
  return (
    <li className={r.matched ? '' : 'text-mute'}>
      <div className="flex items-center gap-1">
        <button className="row min-w-0 flex-1 py-2" onClick={() => openChart(r.instrumentId)}>
          <Score value={r.matched ? r.score : null} />
          <span className="min-w-0 flex-1"><span className="line-clamp-2 text-base font-semibold leading-snug">{company(r.name || r.symbol)}</span><span className="note block">{r.excludedBy ? `Left out: ${r.excludedBy}` : reason(r) ?? r.sector}{marks(r.instrumentId, r.board)}{watchMark(r.watch)}{lockMark(r.lock)}</span></span>
          <span className="w-[72px] shrink-0 text-right"><span className="block font-semibold">{price(r.close)}</span><Change value={r.changePct} /></span>
        </button>
        <button className="icon-btn -mr-3" aria-expanded={open} aria-label={`Why ${r.symbol}`} onClick={() => setOpen(!open)}><Icon name="next" className={`size-5 transition-transform ${open ? '-rotate-90' : 'rotate-90'}`} /></button>
      </div>
      {open && (
        <div className="inset mb-2 grid gap-4 text-ink sm:grid-cols-2">
          <div>
            <h3 className="font-semibold">Rules</h3>
            {r.tree ? <ul><Tree n={r.tree} /></ul> : <p className="note">Not checked: {r.excludedBy}</p>}
          </div>
          <div>
            <h3 className="font-semibold">Score</h3>
            {r.factors.length === 0 ? <p className="note">No score for a stock that was left out.</p> : r.factors.map(f => (
              <div key={f.key} className="mt-2"><div className="flex justify-between text-sm"><span>{f.label}, weight {f.weight}</span><span className="font-semibold">{f.score === null ? '–' : Math.round(f.score)}</span></div><p className="note">{f.note}</p></div>
            ))}
            {r.warnings.map(w => <p key={w} className="mt-2 text-sm text-warn">{w}</p>)}
            <div className="mt-1 flex items-center gap-2"><StarButton instrumentId={r.instrumentId} source={source} /><button className="btn-text" onClick={() => openChart(r.instrumentId)}>Chart and plan</button></div>
          </div>
        </div>
      )}
    </li>
  )
}

const ALL_ANY = { ALL: 'All of', ANY: 'Any of' }
function Tree({ n }: { n: NodeResult }) {
  if (n.type === 'rule') return <li className="flex gap-2 py-1 text-sm"><Pass ok={n.missing ? null : n.pass} /><span>{n.label}<span className="note block">{n.missing ? 'Not enough history' : `${fmtNum(n.left)} against ${fmtNum(n.right)}`}</span></span></li>
  return <li className="py-1"><span className="text-[13px] text-mute">{ALL_ANY[n.mode]}</span><ul className="pl-2">{n.children.map(c => <Tree key={c.id} n={c} />)}</ul></li>
}
function Rules({ n, depth = 0 }: { n: Node; depth?: number }) {
  if (!n.enabled) return null
  if (n.type === 'rule') return <li className="py-0.5 text-sm text-mute">{ruleLabel(n)}</li>
  return (
    <li className="py-0.5">
      {(depth > 0 || n.children.length > 1) && <span className="text-[13px] font-semibold">{ALL_ANY[n.mode]}</span>}
      <ul className={depth > 0 ? 'pl-4' : ''}>{n.children.map(c => <Rules key={c.id} n={c} depth={depth + 1} />)}</ul>
    </li>
  )
}

/** What a market-wide scan uses, and what it costs the first time. */
function Coverage() {
  const index = useMarket(s => s.searchIndex)
  const known = index?.filter(i => i[4]).length ?? 0
  return (
    <p className="note mt-2">
      Uses the last close of the more traded stocks, checked on this device. The first scan downloads about 6 MB per exchange, later ones only the new days.
      {index && ` The industry is known for ${known.toLocaleString('en-IN')} of ${index.length.toLocaleString('en-IN')} stocks; choosing a sector leaves out the rest.`}
    </p>
  )
}

function ScanProgress() {
  const market = useMarket(s => s.market)
  const scan = useScanners(s => s.scan)
  const downloading = market.status === 'loading' && !scan
  const { loaded, total } = market.progress ?? { loaded: 0, total: 0 }
  const mb = (n: number) => (n / 1048576).toFixed(1)
  const value = downloading ? (total ? loaded / total : 0) : scan ? scan.done / Math.max(1, scan.total) : 0
  return (
    <div className="mt-3 text-sm" aria-live="polite">
      {downloading ? (total ? `Downloading prices, ${mb(loaded)} of ${mb(total)} MB` : loaded ? `Downloading prices, ${mb(loaded)} MB so far` : 'Checking for new prices…') : scan ? `Checked ${scan.done.toLocaleString('en-IN')} of ${scan.total.toLocaleString('en-IN')} stocks` : 'Working…'}
      <Progress value={value} />
    </div>
  )
}
