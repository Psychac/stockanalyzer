import { lazy, useState, useRef } from 'react'
import { exportData, db } from '../../db/db'
import type { Sizing } from '../../config/schema'
import { importBackup, removeMarketData, setSource } from '../../stores/app'
import { useConnection } from '../../stores/connection'
import { useLive } from '../../stores/live'
import { loadMarketData, useMarket } from '../../stores/market'
import { useProblems } from '../../stores/problems'
import { setSettings, useConfig, useSettings } from '../../stores/config'
import { JobsCard } from '../components/JobsCard'
import { LazyPanel } from '../components/LazyPanel'
import { syncNow, useSync } from '../../stores/sync'
import { Disclaimer, PageHeader, Skeleton } from '../components/bits'
import { PROVIDERS } from '../../providers/registry'
import { dateTime } from '../format'
import { useAuth } from '../../market/auth'
import { SignIn } from '../components/SignIn'

const NumField = ({ label, value, onChange, suffix, step = 1 }: { label: string; value: number; onChange: (n: number) => void; suffix?: string; step?: number }) => (
  <label className="block">
    <span className="label">{label}</span>
    <div className="relative mt-1">
      <input className="field num pr-9" type="number" step={step} min={0} value={value} onChange={e => onChange(Number(e.target.value))} />
      {suffix && <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-mute">{suffix}</span>}
    </div>
  </label>
)

/** Edited as a draft: each save is a config version, so not on every keystroke. */
function SizingCard({ saved }: { saved: Sizing }) {
  const [draft, setDraft] = useState(saved)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const patch = (p: Partial<Sizing>) => setDraft({ ...draft, ...p })
  const changed = JSON.stringify(draft) !== JSON.stringify(saved)
  async function save() {
    setBusy(true)
    setError(await setSettings(draft))
    setBusy(false)
  }
  return (
    <section className="card space-y-4 p-5">
      <div><h2 className="font-semibold">Risk &amp; sizing</h2><p className="text-xs text-mute">Used to size every trade plan: shares = floor(risk budget ÷ risk per share).</p></div>
      <div className="grid grid-cols-2 gap-3">
        <NumField label="Trading capital" value={draft.capital} onChange={n => patch({ capital: n })} suffix="₹" step={10000} />
        <NumField label="Risk per trade" value={draft.riskPct} onChange={n => patch({ riskPct: n })} suffix="%" step={0.25} />
        <NumField label="Max position size" value={draft.maxPositionPct} onChange={n => patch({ maxPositionPct: n })} suffix="%" step={5} />
        <NumField label="Round-trip costs" value={draft.roundTripCostPct} onChange={n => patch({ roundTripCostPct: n })} suffix="%" step={0.05} />
        <NumField label="Target 1" value={draft.rr1} onChange={n => patch({ rr1: n })} suffix="R" step={0.5} />
        <NumField label="Target 2" value={draft.rr2} onChange={n => patch({ rr2: n })} suffix="R" step={0.5} />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button className="btn btn-primary" disabled={!changed || busy} onClick={() => void save()}>{busy ? 'Saving…' : 'Save'}</button>
        {changed && !busy && <button className="btn" onClick={() => { setDraft(saved); setError(null) }}>Undo</button>}
        {error && <p className="text-xs text-down">Not saved: {error}</p>}
      </div>
      <p className="text-xs text-mute">Costs are an estimate (brokerage, STT, exchange fees, slippage). Check your broker's contract note.</p>
    </section>
  )
}

/** Whether this device shares its watchlist, scanners and config with your others. */
function SyncCard() {
  const auth = useAuth()
  const { status, message, at, pending } = useSync()
  const waiting = pending > 0 ? ` ${pending} change${pending === 1 ? '' : 's'} waiting to be sent.` : ''
  const text = {
    off: 'Not started yet.', syncing: 'Syncing…', ok: `Up to date${at ? ` as of ${dateTime(at)}` : ''}.`, signedOut: 'Not signed in, so changes stay on this device.',
    unavailable: `Not set up, so changes stay on this device. ${message ?? ''}`, offline: 'Offline. Changes are kept here and sent later.', failed: `The last sync failed: ${message ?? ''}`,
  }[status]
  return (
    <section className="card space-y-3 p-5">
      <div>
        <h2 className="font-semibold">Your devices</h2>
        <p className="text-xs text-mute">Your watchlist, scanners and config are the same wherever you sign in. Broker logins and downloaded prices stay on each device.</p>
      </div>
      <p className={`text-sm ${status === 'ok' ? 'text-up' : status === 'failed' ? 'text-down' : 'text-mute'}`} role="status">{text}{waiting}</p>
      {status === 'signedOut' && !auth.signedIn && <SignIn why="Sign in to share them." />}
      {(status === 'ok' || status === 'offline' || status === 'failed') && <button className="btn btn-sm" onClick={() => void syncNow()}>Sync now</button>}
    </section>
  )
}

const ConfigPanel = lazy(() => import('../components/ConfigPanel'))

export function SettingsPage() {
  const settings = useSettings()
  const shared = useConfig(s => s.shared)
  const fileRef = useRef<HTMLInputElement>(null)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)

  async function doExport() {
    const blob = new Blob([JSON.stringify(await exportData(settings), null, 2)], { type: 'application/json' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `stock-analyzer-backup-${new Date().toISOString().slice(0, 10)}.json`
    a.click()
    URL.revokeObjectURL(a.href)
    setMsg({ ok: true, text: 'Exported scanners, shortlist and settings. No credentials are included.' })
  }

  async function doImport(file: File) {
    try {
      const r = await importBackup(JSON.parse(await file.text()))
      setMsg({ ok: true, text: `Imported ${r.scanners} scanner(s) and ${r.shortlist} shortlist item(s).` })
    } catch (e) {
      setMsg({ ok: false, text: `Import failed: ${e instanceof Error ? e.message : String(e)}` })
    }
  }

  return (
    <>
      <PageHeader title="Settings" />
      <div className="grid gap-4 lg:grid-cols-2">
        <SizingCard key={JSON.stringify(settings)} saved={settings} />
        <SyncCard />

        <MarketDataCard />

        <MarketWideCard />

        <JobsCard />

        <section className="card space-y-3 p-5">
          <h2 className="font-semibold">Backup &amp; restore</h2>
          <p className="text-xs text-mute">Your scanners, shortlist and position sizing in a file you keep.</p>
          <div className="flex flex-wrap gap-2">
            <button className="btn" onClick={() => void doExport()}>Export JSON</button>
            <button className="btn" onClick={() => fileRef.current?.click()}>Import JSON</button>
            <input ref={fileRef} type="file" accept="application/json" hidden onChange={e => { const f = e.target.files?.[0]; if (f) void doImport(f); e.target.value = '' }} />
          </div>
          {msg && <p className={`text-xs ${msg.ok ? 'text-up' : 'text-down'}`}>{msg.text}</p>}
        </section>

        {shared && <LazyPanel loading={<Skeleton className="h-96 lg:col-span-2" />}><ConfigPanel /></LazyPanel>}

        <section className="card space-y-3 p-5">
          <h2 className="font-semibold">Local data</h2>
          <p className="text-xs text-mute">Clears everything this app keeps on this device, broker logins included. What you share between devices comes back when it next syncs; changes not sent yet are lost.</p>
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

      <LazyPanel loading={<Skeleton className="h-96" />}>
        {PANELS.map(({ id, Panel }) => id === source && <Panel key={id} />)}
      </LazyPanel>
      {entry?.about && (
        <div className={`rounded-xl border p-3 text-xs text-mute ${entry.synthetic ? 'border-warn/30 bg-warn/5' : 'border-accent/30 bg-accent/5'}`}>
          <span className={`font-medium ${entry.synthetic ? 'text-warn' : 'text-accent'}`}>{entry.about.title}</span> {entry.about.text}
        </div>
      )}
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
