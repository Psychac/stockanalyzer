import { useCallback, useEffect, useId, useState } from 'react'
import type { ConfigVersion } from '../../../api/_lib/private/config'
import { NAMES, RANKING } from '../../config/names'
import { DEFAULT_CONFIG, type IndexConfig } from '../../config/schema'
import { BENCHMARK_FOR } from '../../market/client'
import { fetchConfig } from '../../market/private'
import { BENCHMARK } from '../../providers/universe'
import { saveConfig, saveSection, useConfig } from '../../stores/config'
import { errText } from '../../stores/problems'
import { dateTime } from '../format'
import { DraftForm, NumField, useDraft } from './form'

const LAKH = 100_000
/** Stocks are compared with these, so they stay in the list. */
const NEEDED = new Set([BENCHMARK.id, ...Object.values(BENCHMARK_FOR)])

/** The settings shared by all your devices, a card for each group. Every save is a version that can be restored. */
export default function SettingsPanel() {
  return <><Scanners /><Stocks /><Indices /><History /></>
}

function Scanners() {
  const form = useDraft(useConfig(s => s.values.scanners), v => saveSection('scanners', v))
  const { draft, patch } = form
  return (
    <section className="card mt-3 space-y-4">
      <div><h2 className="card-title">Scanners</h2><p className="note mt-1">What the built-in scanners start from, unless one sets its own. Your own scanners keep their values.</p></div>
      <DraftForm form={form}>
        <div className="grid grid-cols-2 items-end gap-3">
          <NumField name="minPrice" value={draft.minPrice ?? 0} onChange={n => patch({ minPrice: n })} suffix="₹" />
          <NumField name="minAvgTradedValueCr" value={draft.minAvgTradedValueCr ?? 0} onChange={n => patch({ minAvgTradedValueCr: n })} suffix="₹ crore" />
        </div>
        <div>
          <h3 className="font-semibold">Which stocks</h3>
          <p className="note mt-0.5">For every scan, your own scanners included. SME stocks trade in fixed lots, often with few buyers. Trade-for-trade stocks cannot be sold on the day you buy them. A stock that closed at its price limit may have nobody on the other side. Stocks under surveillance (ASM, GSM or ESM) are ones an exchange warns about. The list is NSE&rsquo;s, so for a stock only on BSE the status is not known.</p>
          {(['includeSme', 'includeWatched', 'includeUnchecked', 'skipT2t', 'skipLocked'] as const).map(k => (
            <label key={k} className="flex min-h-11 items-center gap-2.5 text-small">
              <input type="checkbox" className="size-5 accent-ink" checked={draft[k]} onChange={e => patch({ [k]: e.target.checked })} />
              {NAMES[k]}
            </label>
          ))}
        </div>
        <div>
          <h3 className="font-semibold">Ranking weights</h3>
          <p className="note mt-0.5 mb-2">How much each part counts in the score. 0 turns it off.</p>
          <div className="grid gap-x-4 sm:grid-cols-2">
            {RANKING.map(k => (
              <label key={k} className="block">
                <span className="flex justify-between text-small"><span>{NAMES[k]}</span><span>{draft.ranking[k]}</span></span>
                <input type="range" min={0} max={5} step={1} value={draft.ranking[k]} className="h-11 w-full accent-ink" onChange={e => patch({ ranking: { ...draft.ranking, [k]: Number(e.target.value) } })} />
              </label>
            ))}
          </div>
        </div>
      </DraftForm>
    </section>
  )
}

function Stocks() {
  const market = useConfig(s => s.values.market)
  const form = useDraft({ admitTurnover: market.admitTurnover, keepTurnover: market.keepTurnover, recentSessions: market.recentSessions, waitDays: market.waitDays }, v => saveSection('market', v))
  const { draft, patch } = form
  return (
    <section className="card mt-3 space-y-4">
      <div><h2 className="card-title">Stocks in the app</h2><p className="note mt-1">A stock is added on a day this much of it is traded, and dropped when its average falls below the second value. Days without a trade count as zero. It comes back once its average over the recent sessions reaches the first value. If one exchange's file for a day does not come, the app waits for it this long. Used from the next update of the market data.</p></div>
      <DraftForm form={form}>
        <div className="grid grid-cols-2 items-end gap-3">
          <NumField name="admitTurnover" value={draft.admitTurnover / LAKH} onChange={n => patch({ admitTurnover: Math.round(n * LAKH) })} suffix="₹ lakh" />
          <NumField name="keepTurnover" value={draft.keepTurnover / LAKH} onChange={n => patch({ keepTurnover: Math.round(n * LAKH) })} suffix="₹ lakh" max={draft.admitTurnover / LAKH} />
          <NumField name="recentSessions" value={draft.recentSessions} onChange={n => patch({ recentSessions: n })} suffix="sessions" max={260} />
          <NumField name="waitDays" value={draft.waitDays} onChange={n => patch({ waitDays: n })} suffix="days" max={30} />
        </div>
      </DraftForm>
    </section>
  )
}

function Indices() {
  const saved = useConfig(s => s.values.market.indices)
  const form = useDraft({ indices: saved }, v => saveSection('market', v))
  const { indices } = form.draft
  const set = (next: IndexConfig[]) => form.patch({ indices: next })
  const missing = DEFAULT_CONFIG.market.indices.filter(d => !indices.some(i => i.id === d.id))
  const swap = (i: number) => set(indices.map((x, n) => (n === i ? indices[i - 1] : n === i - 1 ? indices[i] : x)))
  return (
    <section className="card mt-3 space-y-4">
      <div><h2 className="card-title">Indices</h2><p className="note mt-1">Shown under Market in this order. A new one appears after the next update of the market data.</p></div>
      <DraftForm form={form}>
        <ul>
          {indices.map((ix, i) => (
            <li key={ix.id} className="flex min-h-12 items-center gap-1">
              <span className="min-w-0 flex-1"><span className="font-semibold">{ix.name}</span> <span className="text-small text-quiet">{ix.id.slice(0, 3)}{NEEDED.has(ix.id) && ', always kept'}</span></span>
              {i > 0 && <button type="button" className="btn-text px-2" aria-label={`Move ${ix.name} up`} onClick={() => swap(i)}>Up</button>}
              {!NEEDED.has(ix.id) && <button type="button" className="btn-text px-2" aria-label={`Remove ${ix.name}`} onClick={() => set(indices.filter(x => x !== ix))}>Remove</button>}
            </li>
          ))}
        </ul>
        {missing.length > 0 && <div className="flex flex-wrap gap-2">{missing.map(d => <button key={d.id} type="button" className="btn" onClick={() => set([...indices, d])}>Add {d.name}</button>)}</div>}
        <AddIndex taken={indices} onAdd={ix => set([...indices, ix])} />
      </DraftForm>
    </section>
  )
}

/** Any other index, by the name Upstox has for it, which is where its prices come from. */
function AddIndex({ taken, onAdd }: { taken: IndexConfig[]; onAdd: (ix: IndexConfig) => void }) {
  const uid = useId()
  const [exchange, setExchange] = useState('NSE')
  const [name, setName] = useState('')
  const upstox = `${exchange}_INDEX|${name.trim()}`
  const id = `${exchange}:${name.toUpperCase().replace(/[^A-Z0-9]/g, '')}`
  const exists = taken.some(i => i.id === id || i.upstox.toLowerCase() === upstox.toLowerCase())
  const ready = id.length > 4 && !exists
  const add = () => { if (ready) { onAdd({ id, name: name.trim(), upstox }); setName('') } }
  return (
    <div>
      <label htmlFor={uid} className="label mb-1 block">Add another index</label>
      <div className="flex gap-2">
        <select className="field !w-auto" aria-label="Exchange" value={exchange} onChange={e => setExchange(e.target.value)}><option>NSE</option><option>BSE</option></select>
        <input id={uid} className="field min-w-0 flex-1" placeholder="Nifty Pharma" maxLength={60} value={name} onChange={e => setName(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); add() } }} />
        <button type="button" className="btn" disabled={!ready} onClick={add}>Add</button>
      </div>
      <p className="note mt-1.5">{exists && name ? 'That index is already in the list.' : 'Use the exact name Upstox has for it, capitals included. If it is not found, the next update says so under Data and jobs.'}</p>
    </div>
  )
}

function History() {
  const version = useConfig(s => s.version)
  const [versions, setVersions] = useState<ConfigVersion[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)

  const load = useCallback(async () => {
    try { setVersions((await fetchConfig()).versions) } catch (e) { setMsg({ ok: false, text: `The earlier versions could not be loaded: ${errText(e)}` }) }
  }, [])
  useEffect(() => { void load() }, [version, load])

  async function restore(id: number) {
    if (!confirm(`Go back to all settings as they were in version ${id}, risk and sizing included?`)) return
    setBusy(true)
    setMsg(null)
    try {
      await saveConfig({ restore: id }, `Restored version ${id}`)
      setMsg({ ok: true, text: `The settings of version ${id} are in use again.` })
    } catch (e) { setMsg({ ok: false, text: `Not restored: ${errText(e)}` }) }
    setBusy(false)
  }

  return (
    <section className="card mt-3 space-y-3">
      <div><h2 className="card-title">Earlier versions</h2><p className="note mt-1">Every save is kept, for all your devices. Restoring one brings back all its settings.</p></div>
      {msg && <p role="status" className={`text-small ${msg.ok ? 'text-ink' : 'font-semibold text-ink'}`}>{msg.text}</p>}
      {versions?.length === 0 && <p className="note">Nothing saved yet. The app is using its built-in values.</p>}
      <ul className="max-h-96 space-y-2 overflow-y-auto">
        {versions?.map(v => (
          <li key={v.id} className="inset flex items-center gap-3">
            <div className="min-w-0 flex-1 text-small"><p className="font-semibold break-words">{v.note || 'Settings changed'}</p><p className="text-quiet">Version {v.id}, {dateTime(Date.parse(v.createdAt))}</p></div>
            {v.id === version ? <span className="text-small font-semibold">In use</span> : <button className="btn-text" disabled={busy} onClick={() => void restore(v.id)}>Restore</button>}
          </li>
        ))}
      </ul>
    </section>
  )
}
