import { Suspense, lazy, useEffect, useState, useRef } from 'react'
import { exportData, importData, db } from '../../db/db'
import { reloadUserData, removeMarketData, setSource } from '../../stores/app'
import { useConnection } from '../../stores/connection'
import { useLive } from '../../stores/live'
import { loadMarketData, useMarket } from '../../stores/market'
import { useProblems } from '../../stores/problems'
import { setSettings, useSettings } from '../../stores/settings'
import { Disclaimer, PageHeader, Skeleton } from '../components/bits'
import { PROVIDERS } from '../../providers/registry'
import { dateTime } from '../format'
import { useAuth } from '../../market/auth'
import { SignIn, SignOutButton } from '../components/SignIn'
import { IngestLimited, adoptServerCooldown, cooldownLeft, markIngestSuccess, runIngest, type IngestMode, waitText } from '../../market/admin'

const NumField = ({ label, value, onChange, suffix, step = 1 }: { label: string; value: number; onChange: (n: number) => void; suffix?: string; step?: number }) => (
  <label className="block">
    <span className="label">{label}</span>
    <div className="relative mt-1">
      <input className="field num pr-9" type="number" step={step} min={0} value={value} onChange={e => onChange(Number(e.target.value))} />
      {suffix && <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-mute">{suffix}</span>}
    </div>
  </label>
)

export function SettingsPage() {
  const settings = useSettings()
  const fileRef = useRef<HTMLInputElement>(null)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const patch = (p: Partial<typeof settings>) => void setSettings({ ...settings, ...p })

  async function doExport() {
    const blob = new Blob([JSON.stringify(await exportData(), null, 2)], { type: 'application/json' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `stock-analyzer-backup-${new Date().toISOString().slice(0, 10)}.json`
    a.click()
    URL.revokeObjectURL(a.href)
    setMsg({ ok: true, text: 'Exported scanners, shortlist and settings. No credentials are included.' })
  }

  async function doImport(file: File) {
    try {
      const r = await importData(JSON.parse(await file.text()))
      await reloadUserData()
      setMsg({ ok: true, text: `Imported ${r.scanners} scanner(s) and ${r.shortlist} shortlist item(s).` })
    } catch (e) {
      setMsg({ ok: false, text: `Import failed: ${e instanceof Error ? e.message : String(e)}` })
    }
  }

  return (
    <>
      <PageHeader title="Settings" subtitle="Everything here is stored on this device only." />
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="card space-y-4 p-5">
          <div><h2 className="font-semibold">Risk &amp; sizing</h2><p className="text-xs text-mute">Used to size every trade plan: shares = floor(risk budget ÷ risk per share).</p></div>
          <div className="grid grid-cols-2 gap-3">
            <NumField label="Trading capital" value={settings.capital} onChange={n => patch({ capital: n })} suffix="₹" step={10000} />
            <NumField label="Risk per trade" value={settings.riskPct} onChange={n => patch({ riskPct: n })} suffix="%" step={0.25} />
            <NumField label="Max position size" value={settings.maxPositionPct} onChange={n => patch({ maxPositionPct: n })} suffix="%" step={5} />
            <NumField label="Round-trip costs" value={settings.roundTripCostPct} onChange={n => patch({ roundTripCostPct: n })} suffix="%" step={0.05} />
            <NumField label="Target 1" value={settings.rr1} onChange={n => patch({ rr1: n })} suffix="R" step={0.5} />
            <NumField label="Target 2" value={settings.rr2} onChange={n => patch({ rr2: n })} suffix="R" step={0.5} />
          </div>
          <p className="text-xs text-mute">Costs are an estimate (brokerage, STT, exchange fees, slippage). Check your broker's contract note.</p>
        </section>

        <MarketDataCard />

        <MarketWideCard />

        <IngestCard />

        <section className="card space-y-3 p-5">
          <h2 className="font-semibold">Backup &amp; restore</h2>
          <p className="text-xs text-mute">Move scanners, shortlist and settings between devices. No sync service involved.</p>
          <div className="flex flex-wrap gap-2">
            <button className="btn" onClick={() => void doExport()}>Export JSON</button>
            <button className="btn" onClick={() => fileRef.current?.click()}>Import JSON</button>
            <input ref={fileRef} type="file" accept="application/json" hidden onChange={e => { const f = e.target.files?.[0]; if (f) void doImport(f); e.target.value = '' }} />
          </div>
          {msg && <p className={`text-xs ${msg.ok ? 'text-up' : 'text-down'}`}>{msg.text}</p>}
        </section>

        <section className="card space-y-3 p-5">
          <h2 className="font-semibold">Local data</h2>
          <p className="text-xs text-mute">Clears your scanners, shortlist, cached scan results and settings from this device. Built-in presets are unaffected.</p>
          <button className="btn text-down" onClick={async () => { if (confirm('Delete all local data on this device?')) { await db.delete(); location.reload() } }}>Erase local data</button>
        </section>
      </div>
      <div className="mt-6"><Disclaimer /></div>
    </>
  )
}

const SOURCES = [{ id: 'market', label: 'End-of-day' }, ...PROVIDERS.list]
/** Each provider's own login form, loaded the first time it is shown. */
const PANELS = PROVIDERS.list.flatMap(p => (p.panel ? [{ id: p.id, Panel: lazy(p.panel) }] : []))

function MarketDataCard() {
  const source = useConnection(s => s.source)
  const loading = useLive(s => s.marketStatus === 'loading')
  const entry = PROVIDERS.get(source)

  return (
    <section className="card space-y-4 p-5 lg:col-span-2">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><h2 className="font-semibold">Price source</h2><p className="text-xs text-mute">Where prices for your watchlist come from. End-of-day uses the shared market data and needs no account. A broker adds live NSE prices for the stocks you star. Remembered on this device.</p></div>
        <div className="flex flex-wrap rounded-xl bg-bg/60 p-1 text-sm">
          {SOURCES.map(({ id, label }) => (
            <button key={id} disabled={loading} onClick={() => source !== id && void setSource(id)} className={`rounded-lg px-3 py-1.5 transition disabled:opacity-50 ${source === id ? 'bg-panel2 text-ink' : 'text-mute hover:text-ink'}`}>{label}</button>
          ))}
        </div>
      </div>

      {source === 'market' && (
        <div className="rounded-xl border border-accent/30 bg-accent/5 p-3 text-xs text-mute">
          <span className="font-medium text-accent">End-of-day data, no broker needed.</span> Prices come from the daily NSE and BSE files published by your shared backend, so every listed stock is available and nothing is pre-selected. Prices update once a day after the close. Connect a broker above for live NSE prices on your watchlist.
        </div>
      )}

      <Suspense fallback={<Skeleton className="h-96" />}>
        {PANELS.map(({ id, Panel }) => id === source && <Panel key={id} />)}
      </Suspense>
      {entry?.about && (
        <div className={`rounded-xl border p-3 text-xs text-mute ${entry.synthetic ? 'border-warn/30 bg-warn/5' : 'border-accent/30 bg-accent/5'}`}>
          <span className={`font-medium ${entry.synthetic ? 'text-warn' : 'text-accent'}`}>{entry.about.title}</span> {entry.about.text}
        </div>
      )}
    </section>
  )
}

/** Runs the backend ingest on demand, so nothing needs curl. You need to be signed in. */
function IngestCard() {
  const auth = useAuth()
  const [progress, setProgress] = useState<number | null>(null)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [now, setNow] = useState(Date.now)
  const busy = progress !== null
  const left = (m: IngestMode) => cooldownLeft(m, now)
  const waiting = (['update', 'refreshMeta', 'rebuild'] as const).some(m => left(m) > 0)

  // Tick only while a cooldown is running, so the countdown and the re-enabled button stay accurate.
  useEffect(() => {
    if (!waiting) return
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [waiting])

  async function run(mode: IngestMode) {
    if (left(mode) > 0) return
    if (mode === 'rebuild' && !confirm('Throw away the published market history and rebuild it? This takes several minutes.')) return
    setMsg(null)
    try {
      const r = await runIngest(mode, undefined, setProgress)
      if (r.status !== 'partial') markIngestSuccess(mode)
      setNow(Date.now())
      const days = r.days.length ? `Added ${r.days.length} day(s)` : 'Nothing new to add'
      const head = r.status === 'updated' ? `Done. ${days}${r.rebuilt ? ' (rebuilt)' : ''}.` : r.status === 'current' ? 'Already up to date.' : `Stopped early. ${days}.`
      setMsg({ ok: r.status !== 'partial', text: `${head} Latest data: ${r.latestDate ?? 'none'}.${r.note ? ` ${r.note}` : ''}${r.status === 'partial' ? ' You can try again.' : ' Reload the app to see it.'}` })
    } catch (e) {
      // The server's own limit: pause the button for as long as the server says, and explain why nothing ran.
      if (e instanceof IngestLimited) { adoptServerCooldown(mode, e.retryAfterMs); setNow(Date.now()) }
      setMsg({ ok: false, text: e instanceof Error ? e.message : String(e) })
    } finally {
      setProgress(null)
    }
  }

  const label = (m: IngestMode, text: string) => (left(m) > 0 ? `${text} (${waitText(left(m))})` : text)

  return (
    <section className="card space-y-3 p-5">
      <div>
        <h2 className="font-semibold">Update published data</h2>
        <p className="text-xs text-mute">Runs the daily ingest on your backend now, instead of waiting for the scheduled run. It repeats automatically until it has caught up. After a fully successful run the button pauses, so the backend is not hit repeatedly.</p>
      </div>
      {auth.signedIn ? (
        <>
          <div className="flex flex-wrap gap-2">
            <button className="btn btn-primary" disabled={busy || left('update') > 0} onClick={() => void run('update')}>{busy ? `Working… (run ${progress})` : label('update', 'Update now')}</button>
            <button className="btn" disabled={busy || left('refreshMeta') > 0} onClick={() => void run('refreshMeta')}>{label('refreshMeta', 'Refresh company info')}</button>
            <button className="btn text-down" disabled={busy || left('rebuild') > 0} onClick={() => void run('rebuild')}>{label('rebuild', 'Rebuild all')}</button>
            <SignOutButton />
          </div>
          <p className="text-xs text-mute">Rebuild is only for after a change to how data is processed. Use Update now day to day.</p>
        </>
      ) : (
        <SignIn why="Sign in to run an update." />
      )}
      {msg && <p className={`text-xs ${msg.ok ? 'text-up' : 'text-down'}`}>{msg.text}</p>}
    </section>
  )
}

/** The market-wide end-of-day data downloaded from this project's own backend. */
function MarketWideCard() {
  const meta = useMarket(s => s.marketMeta)
  const market = useMarket(s => s.market)
  const problems = Object.entries(useProblems(s => s.problems))
  const busy = market.status === 'loading'
  const total = (meta.NSE?.stocks ?? 0) + (meta.BSE?.stocks ?? 0)
  return (
    <section className="card space-y-3 p-5 lg:col-span-2">
      <div>
        <h2 className="font-semibold">Market-wide data <span className="text-xs font-normal text-mute">end-of-day</span></h2>
        <p className="text-xs text-mute">Liquid NSE and BSE stocks, published daily by your shared backend and screened on this device. It powers the All NSE and All BSE scans and search. It is public market data, so it is not part of backups.</p>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        {(['NSE', 'BSE'] as const).map(ex => {
          const m = meta[ex]
          return (
            <div key={ex} className="rounded-xl border border-line/80 p-3">
              <div className="flex items-center justify-between gap-2">
                <span className={`chip !py-0 text-[11px] ${ex === 'BSE' ? 'text-warn' : 'text-accent'}`}>{ex}</span>
                <span className="text-xs text-mute">{m ? `${m.stocks.toLocaleString('en-IN')} stocks` : 'Not downloaded'}</span>
              </div>
              <p className="mt-1.5 text-xs text-mute">{m ? `As of ${m.date}. Saved ${dateTime(m.at)}.` : 'Downloads about 6 MB the first time, then only small daily updates.'}</p>
              <button className="btn btn-sm mt-2" disabled={busy} onClick={() => void loadMarketData([ex])}>{busy ? 'Working…' : m ? 'Check for updates' : `Download ${ex}`}</button>
            </div>
          )
        })}
      </div>
      {market.message && <p className={`text-xs ${market.status === 'error' ? 'text-down' : 'text-warn'}`}>{market.message}</p>}
      {problems.length > 0 && (
        <div className="rounded-xl border border-warn/40 bg-warn/5 p-3 text-xs text-warn">
          <p className="font-medium">Some data could not be loaded</p>
          <ul className="mt-1 list-disc pl-4">{problems.map(([what, why]) => <li key={what}>{what}: {why}</li>)}</ul>
        </div>
      )}
      {total > 0 && (
        <button className="btn btn-sm text-down" disabled={busy} onClick={() => { if (confirm('Remove the downloaded market-wide data from this device? You can download it again.')) void removeMarketData() }}>Remove downloaded data</button>
      )}
    </section>
  )
}
