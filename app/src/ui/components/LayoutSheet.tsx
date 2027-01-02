import { useState } from 'react'
import { itemLabel } from '../../domain/chartItems'
import { deleteLayout, layoutsFor, namesake, sameSetup, saveLayout, useLayouts, type ChartSetup, type Layout } from '../../stores/layouts'
import { errText } from '../../stores/problems'
import { Icon } from './icon'
import { Choice } from './parts'
import { Sheet } from './Sheet'

/** Use a saved chart setup, delete one, or save what is on the chart now. */
export function LayoutSheet({ id, setup, onUse, onSavedForOne, onClose }: { id: string; setup: ChartSetup; onUse: (l: Layout) => void; onSavedForOne: () => void; onClose: () => void }) {
  const layouts = useLayouts(s => s.layouts)
  const here = layoutsFor(layouts, id)
  const symbol = id.slice(id.indexOf(':') + 1)
  const [name, setName] = useState('')
  const [scope, setScope] = useState<'all' | 'one'>('all')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const target = scope === 'one' ? id : null
  const old = name.trim() ? namesake(layouts, name, target) : undefined

  async function attempt(work: () => Promise<void>, done?: () => void) {
    setBusy(true)
    setError(null)
    try { await work(); done?.() } catch (e) { setError(errText(e)) }
    setBusy(false)
  }
  return (
    <Sheet title="Chart layouts" onClose={onClose}>
      {here.length === 0 ? <p className="note py-2">A layout keeps the indicators and the timeframe of a chart under a name, on all your devices.</p> : (
        <ul className="divide-y divide-line">
          {here.map(l => {
            const on = sameSetup(l, setup)
            return (
              <li key={l.id} className="flex items-center">
                <button className="row min-w-0 flex-1 py-2.5" aria-pressed={on} onClick={() => { onUse(l); onClose() }}>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{l.name}</span>
                    <span className="note block">{l.instrumentId ? `Only ${symbol}, opens with it` : 'All stocks'}. {[l.tf, ...l.items.map(itemLabel)].join(', ')}</span>
                  </span>
                  {on && <Icon name="pass" className="size-5" />}
                </button>
                <button className="btn-text shrink-0 pl-4" disabled={busy} aria-label={`Delete ${l.name}`} onClick={() => { if (confirm(`Delete the layout "${l.name}" on all your devices?`)) void attempt(() => deleteLayout(l.id)) }}>Delete</button>
              </li>
            )
          })}
        </ul>
      )}
      <form className="space-y-3 pt-3 pb-2" onSubmit={e => { e.preventDefault(); if (name.trim()) void attempt(() => saveLayout(name, target, setup), () => { if (target) onSavedForOne(); onClose() }) }}>
        <h3 className="font-semibold">Save this chart</h3>
        <label className="block"><span className="label">Name</span><input className="field mt-1" maxLength={60} autoComplete="off" value={name} onChange={e => setName(e.target.value)} /></label>
        <Choice label="For" value={scope} onPick={setScope} options={[{ key: 'all', label: 'All stocks' }, { key: 'one', label: `Only ${symbol}` }]} />
        <p className="note">{scope === 'one' ? `${symbol} opens with this layout from now on.` : 'It can be picked on any stock or index.'}</p>
        {error && <p role="status" className="text-small font-semibold text-ink">Not done: {error}</p>}
        <button type="submit" className="btn btn-primary max-w-full" disabled={busy || !name.trim()}><span className="truncate">{old ? `Replace ${old.name}` : 'Save'}</span></button>
      </form>
    </Sheet>
  )
}
