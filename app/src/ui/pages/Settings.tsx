import { lazy, useRef, useState, type ReactNode } from 'react'
import { db, exportData } from '../../db/db'
import { roundTrip } from '../../domain/charges'
import { istDate } from '../../domain/time'
import { useAuth } from '../../market/auth'
import { PROVIDERS } from '../../providers/registry'
import { importBackup, removeMarketData, setSource } from '../../stores/app'
import { saveSection, setSettings, useConfig, useSettings } from '../../stores/config'
import { useConnection } from '../../stores/connection'
import { useLive } from '../../stores/live'
import { loadMarketData, useMarket } from '../../stores/market'
import { back, go } from '../../stores/nav'
import { useProblems } from '../../stores/problems'
import { syncNow, useSync } from '../../stores/sync'
import { setTheme, useTheme, type Theme } from '../../stores/theme'
import { Disclaimer, PageTitle } from '../components/bits'
import { Icon, type IconName } from '../components/icon'
import { Choice, Skeleton } from '../components/parts'
import { CalendarCard } from '../components/CalendarCard'
import { DraftForm, NumField, useDraft } from '../components/form'
import { JobsCard } from '../components/JobsCard'
import { LazyPanel } from '../components/LazyPanel'
import { SignIn, SignOutButton } from '../components/SignIn'
import { SourcesCard } from '../components/SourcesCard'
import { save } from '../download'
import { dateMs, dateTime, dayLong, rupees } from '../format'
import { useWide } from '../hooks'

const TaxReport = lazy(() => import('../components/TaxReport'))
const SettingsPanel = lazy(() => import('../components/SettingsPanel'))
const SOURCES = [{ id: 'market', label: 'End of day' }, ...PROVIDERS.list.map(p => ({ id: p.id, label: p.label }))]
const THEMES: { key: Theme; label: string; says: string }[] = [
  { key: 'system', label: 'Automatic', says: 'Follows your phone' }, { key: 'light', label: 'Light', says: 'Always light' }, { key: 'dark', label: 'Dark', says: 'Always dark' },
]

interface Section { id: IconName; title: string; Status: () => ReactNode; Body: () => ReactNode }
const GROUPS: { title: string; sections: Section[] }[] = [
  { title: 'Your data', sections: [
    { id: 'devices', title: 'Your devices', Status: () => SYNC_SHORT[useSync(s => s.status)], Body: Devices },
    { id: 'tax', title: 'Tax report', Status: () => 'Gains by year, and about how much tax', Body: () => <LazyPanel loading={<Skeleton className="mt-3 h-96" />}><TaxReport /></LazyPanel> },
    { id: 'data', title: 'Data and jobs', Status: DataStatus, Body: () => <><MarketWide /><SourcesCard /><JobsCard /><CalendarCard /></> },
    { id: 'source', title: 'Price source', Status: () => { const id = useConnection(s => s.source); return SOURCES.find(s => s.id === id)?.label ?? id }, Body: PriceSource },
  ] },
  { title: 'Your rules', sections: [
    { id: 'sizing', title: 'Risk and sizing', Status: () => { const s = useSettings(); return `${rupees(s.capital)}, ${s.riskPct}% risk per trade` }, Body: SizingCard },
    { id: 'config', title: 'Scanners and market', Status: () => 'Defaults, indices, history', Body: SharedSettings },
  ] },
  { title: 'This app', sections: [
    { id: 'appearance', title: 'Appearance', Status: () => { const t = useTheme(s => s.theme); return THEMES.find(x => x.key === t)!.says }, Body: Appearance },
    { id: 'backup', title: 'Backup and restore', Status: () => 'Export or import a file', Body: Backup },
  ] },
]
const ALL = GROUPS.flatMap(g => g.sections)

/** The list, and one section at a time: over the list on a phone, beside it on a desktop. */
export function SettingsPage({ sub }: { sub: string | null }) {
  const wide = useWide()
  const section = ALL.find(s => s.id === sub) ?? (wide ? ALL[0] : undefined)
  if (!wide && section) {
    return (
      <>
        <button className="-ml-2.5 flex min-h-11 items-center gap-1 pr-3 text-small text-quiet" onClick={() => back('settings')}><Icon name="back" />Settings</button>
        <PageTitle title={section.title} />
        <section.Body />
      </>
    )
  }
  const list = GROUPS.map(g => (
    <section key={g.title} className="card mt-3 !py-3.5">
      <h2 className="text-small font-semibold text-quiet">{g.title}</h2>
      {g.sections.map(s => (
        <button key={s.id} className={`row gap-3.5 ${wide && s === section ? '-mx-3 !w-auto self-stretch rounded-xl bg-soft px-3' : ''}`} aria-current={wide && s === section ? 'page' : undefined} onClick={() => go('settings', s.id)}>
          <span className={`grid size-10 shrink-0 place-items-center rounded-xl ${'bg-soft'}`}><Icon name={s.id} className="size-5" /></span>
          <span className="min-w-0 flex-1"><span className="block text-read font-semibold">{s.title}</span><span className="block truncate text-small text-quiet"><s.Status /></span></span>
          <Icon name="next" className="size-5 text-quiet" />
        </button>
      ))}
    </section>
  ))
  if (!section) return <><button className="icon-btn -ml-2.5" aria-label="Back" onClick={() => back('mine')}><Icon name="back" /></button><PageTitle title="Settings" />{list}<Disclaimer /></>
  return (
    <div className="grid grid-cols-[340px_1fr] items-start gap-8">
      <div><PageTitle title="Settings" />{list}<Disclaimer /></div>
      <div className="min-w-0" key={section.id}><PageTitle title={section.title} /><section.Body /></div>
    </div>
  )
}

const SYNC_SHORT = { off: 'Not started yet', syncing: 'Syncing…', ok: 'Up to date', signedOut: 'Not signed in', unavailable: 'Not set up', offline: 'Offline', failed: 'The last sync failed' }

/** Whether this device shares its watchlist, scanners and settings with your others. */
function Devices() {
  const auth = useAuth()
  const { status, message, at, pending } = useSync()
  const text = {
    off: 'Not started yet.', syncing: 'Syncing…', ok: `Up to date${at ? `, ${dateTime(at)}` : ''}.`, signedOut: 'Not signed in, so changes stay on this device.',
    unavailable: `Not set up, so changes stay on this device. ${message ?? ''}`, offline: 'Offline. Changes are kept here and sent later.', failed: `The last sync failed: ${message ?? ''}`,
  }[status]
  return (
    <section className="card mt-3 space-y-3">
      <p className="font-semibold" role="status">{text}{pending > 0 && ` ${pending} change${pending === 1 ? '' : 's'} waiting to be sent.`}</p>
      <p className="note">Your stocks, holdings, trades, scanners, chart layouts and settings are the same wherever you sign in. Broker logins and downloaded prices stay on each device. Signing out takes your holdings and trades off this one.</p>
      {!auth.signedIn && status !== 'ok' && <SignIn why="Sign in to share them." />}
      <div className="flex flex-wrap gap-2">
        {(status === 'ok' || status === 'offline' || status === 'failed') && <button className="btn btn-primary" onClick={() => void syncNow()}>Sync now</button>}
        {auth.signedIn && <SignOutButton />}
      </div>
    </section>
  )
}

function DataStatus() {
  const date = useMarket(s => s.publishedDate)
  const problems = useProblems(s => Object.keys(s.problems).length)
  if (problems) return <span className="text-ink">Some data could not be loaded</span>
  return date ? `Prices up to ${dayLong(dateMs(date))}` : 'No shared prices yet'
}

/** The market-wide end-of-day data downloaded from this project's own backend. */
function MarketWide() {
  const meta = useMarket(s => s.marketMeta)
  const market = useMarket(s => s.market)
  const problems = Object.entries(useProblems(s => s.problems))
  const busy = market.status === 'loading'
  return (
    <section className="card mt-3 space-y-3">
      <div><h2 className="card-title">Prices on this device</h2><p className="note mt-1">The last closes of the more traded NSE and BSE stocks, updated once a day. Scanners and stock pages use them.</p></div>
      <div className="grid gap-2 sm:grid-cols-2">
        {(['NSE', 'BSE'] as const).map(ex => {
          const m = meta[ex]
          return (
            <div key={ex} className="inset">
              <h3 className="font-semibold">{ex}{m && `, ${m.stocks.toLocaleString('en-IN')} stocks`}</h3>
              <p className="note mt-0.5">{m ? `Up to ${dayLong(dateMs(m.date))}. Saved ${dateTime(m.at)}.` : 'Not on this device. About 6 MB the first time, then small daily updates.'}</p>
              <button className="btn-text" disabled={busy} onClick={() => void loadMarketData([ex])}>{busy ? 'Working…' : m ? 'Check for new prices' : `Download ${ex}`}</button>
            </div>
          )
        })}
      </div>
      {market.message && <p className={`text-small ${market.status === 'error' ? 'font-semibold text-ink' : 'text-ink'}`}>{market.message}</p>}
      {problems.length > 0 && (
        <div className="notice">
          <p className="font-semibold">Some data could not be loaded</p>
          <ul className="mt-1 space-y-1">{problems.map(([what, why]) => <li key={what}>{what}: {why}</li>)}</ul>
        </div>
      )}
      {(meta.NSE || meta.BSE) && <button className="btn" disabled={busy} onClick={() => { if (confirm('Remove the downloaded prices from this device? You can download them again.')) void removeMarketData() }}>Remove from this device</button>}
    </section>
  )
}

/** Each provider's own login form, loaded the first time it is shown. */
const PANELS = PROVIDERS.list.flatMap(p => (p.panel ? [{ id: p.id, Panel: lazy(p.panel) }] : []))

function PriceSource() {
  const source = useConnection(s => s.source)
  const loading = useLive(s => s.marketStatus === 'loading')
  const about = PROVIDERS.get(source)?.about ?? (source === 'market' ? { title: 'End-of-day prices, no broker needed.', text: 'They come from the daily NSE and BSE files and update once a day after the close.' } : null)
  return (
    <section className="card mt-3 space-y-4">
      <p className="note">Where prices for your stocks come from. A broker adds live NSE prices for the stocks you follow. Remembered on this device.</p>
      <Choice label="Price source" disabled={loading} value={source} onPick={id => void setSource(id)} options={SOURCES.map(s => ({ key: s.id, label: s.label }))} />
      {about && <p className="text-small"><span className="font-semibold">{about.title}</span> {about.text}</p>}
      <LazyPanel loading={<Skeleton className="h-96" />}>{PANELS.map(({ id, Panel }) => id === source && <Panel key={id} />)}</LazyPanel>
    </section>
  )
}

function SizingCard() {
  const form = useDraft(useSettings(), setSettings)
  const { draft, patch } = form
  return (
    <section className="card mt-3 space-y-4">
      <p className="note">Every trade plan buys only as many shares as keep the loss at your stop within this risk. A plan is refused when its second target earns less than your least reward after charges.</p>
      <DraftForm form={form}>
        <div className="grid grid-cols-2 items-end gap-3">
          <NumField name="capital" value={draft.capital} onChange={n => patch({ capital: n })} suffix="₹" />
          <NumField name="riskPct" value={draft.riskPct} onChange={n => patch({ riskPct: n })} suffix="%" max={100} />
          <NumField name="maxPositionPct" value={draft.maxPositionPct} onChange={n => patch({ maxPositionPct: n })} suffix="%" max={100} />
          <NumField name="rr1" value={draft.rr1} onChange={n => patch({ rr1: n })} suffix="×" />
          <NumField name="rr2" value={draft.rr2} onChange={n => patch({ rr2: n })} suffix="×" />
          <NumField name="minNetReward" value={draft.minNetReward} onChange={n => patch({ minNetReward: n })} suffix="×" max={20} />
        </div>
      </DraftForm>
      <Limits />
      <Weights />
      <Charges />
    </section>
  )
}

/** When the portfolio warns that too much is in one place. */
function Weights() {
  const form = useDraft(useConfig(s => s.values.portfolio), next => saveSection('portfolio', next))
  const { draft, patch } = form
  return (
    <div>
      <h2 className="font-semibold">Limits for your holdings</h2>
      <p className="note mt-1 mb-3">The portfolio warns above these. The percentages are of your long-term holdings. A fund does not count as one company. It also warns about a company that has been weak for long: below its {draft.weakAverage}-day average for this many sessions in a row, and this far under its high. And it asks whether an account you keep by hand is still right.</p>
      <DraftForm form={form}>
        <div className="grid grid-cols-2 items-end gap-3">
          <NumField name="maxStockPct" value={draft.maxStockPct} onChange={n => patch({ maxStockPct: n })} suffix="%" max={100} />
          <NumField name="maxSectorPct" value={draft.maxSectorPct} onChange={n => patch({ maxSectorPct: n })} suffix="%" max={100} />
          <NumField name="weakSessions" value={draft.weakSessions} onChange={n => patch({ weakSessions: n })} suffix="" max={250} />
          <NumField name="weakFallPct" value={draft.weakFallPct} onChange={n => patch({ weakFallPct: n })} suffix="%" max={100} />
          <NumField name="staleDays" value={draft.staleDays} onChange={n => patch({ staleDays: n })} suffix="" max={365} />
        </div>
      </DraftForm>
    </div>
  )
}

/** When a new trade is refused because of the ones you already took. */
function Limits() {
  const form = useDraft(useConfig(s => s.values.limits), next => saveSection('limits', next))
  const { draft, patch } = form
  return (
    <div>
      <h2 className="font-semibold">Limits on all trades together</h2>
      <p className="note mt-1 mb-3">New trades are refused beyond these. They count the real-money trades you keep under Mine, Your trades. The percentages are of your capital, except the most in swing trades: that is of your long-term holdings and this capital together.</p>
      <DraftForm form={form}>
        <div className="grid grid-cols-2 items-end gap-3">
          <NumField name="maxOpen" value={draft.maxOpen} onChange={n => patch({ maxOpen: n })} suffix="" max={100} />
          <NumField name="maxOpenRiskPct" value={draft.maxOpenRiskPct} onChange={n => patch({ maxOpenRiskPct: n })} suffix="%" max={100} />
          <NumField name="maxMonthLossPct" value={draft.maxMonthLossPct} onChange={n => patch({ maxMonthLossPct: n })} suffix="%" max={100} />
          <NumField name="maxFallPct" value={draft.maxFallPct} onChange={n => patch({ maxFallPct: n })} suffix="%" max={100} />
          <NumField name="maxSwingPct" value={draft.maxSwingPct} onChange={n => patch({ maxSwingPct: n })} suffix="%" max={100} />
        </div>
      </DraftForm>
    </div>
  )
}

/** Whose charges trade plans use, with an example to compare with a contract note. */
function Charges() {
  const cfg = useConfig(s => s.values.charges)
  const brokers = [...new Map(cfg.brokers.map(b => [b.id, b.name]))]
  const [error, setError] = useState<string | null>(null)
  const day = istDate(Date.now())
  const example = (n: number) => rupees(roundTrip(n * 100, n * 100, 'NSE', day, cfg) / 100)
  return (
    <div>
      <h2 className="font-semibold">Charges</h2>
      {brokers.length > 1 && <div className="mt-2"><Choice label="Broker for charges" value={cfg.broker} onPick={broker => void saveSection('charges', { broker }).then(setError)} options={brokers.map(([key, label]) => ({ key, label }))} /></div>}
      <p className="note mt-1">Trade plans count {cfg.brokers.find(b => b.id === cfg.broker)?.name}&rsquo;s delivery charges, taxes and exchange fees. Buying and selling {rupees(10_000)} of a stock costs about {example(10_000)}, {rupees(50_000)} about {example(50_000)} and {rupees(100_000)} about {example(100_000)}. Check it with your broker&rsquo;s contract note.</p>
      {error && <p role="status" className="mt-1 text-small font-semibold text-ink">Not saved: {error}</p>}
    </div>
  )
}

function SharedSettings() {
  const shared = useConfig(s => s.shared)
  if (!shared) return <section className="card mt-3"><p className="text-quiet">The app is using its built-in values. Once you sign in under Your devices, you can change these settings here.</p></section>
  return <LazyPanel loading={<Skeleton className="mt-3 h-96" />}><SettingsPanel /></LazyPanel>
}

function Appearance() {
  const theme = useTheme(s => s.theme)
  return (
    <section className="card mt-3 space-y-3">
      <Choice label="Appearance" value={theme} onPick={setTheme} options={THEMES} />
      <p className="note">{THEMES.find(t => t.key === theme)!.says}. Remembered on this device.</p>
    </section>
  )
}

function Backup() {
  const settings = useSettings()
  const fileRef = useRef<HTMLInputElement>(null)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)

  async function doExport() {
    save(`advofin-backup-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(await exportData(settings), null, 2), 'application/json')
    setMsg({ ok: true, text: 'Saved to a file. It has no passwords or logins in it.' })
  }
  async function doImport(file: File) {
    try {
      const r = await importBackup(JSON.parse(await file.text()))
      setMsg({ ok: true, text: `Imported ${r.scanners} scanner${r.scanners === 1 ? '' : 's'}, ${r.shortlist} stock${r.shortlist === 1 ? '' : 's'} and ${r.layouts} chart layout${r.layouts === 1 ? '' : 's'}.` })
    } catch (e) {
      setMsg({ ok: false, text: `Not imported: ${e instanceof Error ? e.message : String(e)}` })
    }
  }
  return (
    <>
      <section className="card mt-3 space-y-3">
        <p className="note">Your stocks with their notes, your scanners and chart layouts, and your risk and sizing, in a file you keep.</p>
        <div className="flex flex-wrap gap-2">
          <button className="btn btn-primary" onClick={() => void doExport()}>Export</button>
          <button className="btn" onClick={() => fileRef.current?.click()}>Import</button>
          <input ref={fileRef} type="file" accept="application/json" hidden onChange={e => { const f = e.target.files?.[0]; if (f) void doImport(f); e.target.value = '' }} />
        </div>
        {msg && <p role="status" className={`text-small ${msg.ok ? 'text-ink' : 'font-semibold text-ink'}`}>{msg.text}</p>}
      </section>
      <section className="card mt-3 space-y-3">
        <h2 className="card-title">Clear this device</h2>
        <p className="note">Removes everything the app keeps here, broker logins included. What you share between devices comes back when it next syncs; changes not sent yet are lost.</p>
        <button className="btn" onClick={async () => { if (confirm('Delete everything the app keeps on this device?')) { await db.delete(); location.reload() } }}>Clear this device</button>
      </section>
    </>
  )
}
