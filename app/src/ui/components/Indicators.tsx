import { useEffect, useMemo, useState } from 'react'
import { defaultItems, defaultParams, fromSwitches, itemKey, itemLabel, newItem, paramProblem, plotSeries, readItems, studyOf, usesColor, whyNot, type ChartItem } from '../../domain/chartItems'
import { FIELDS, STUDIES } from '../../domain/fields'
import type { Study, Unit } from '../../domain/indicator'
import { makeContext } from '../../domain/scanner'
import type { CandleSet } from '../../domain/types'
import { price } from '../format'
import { Icon } from './bits'
import { plotCss } from './plotColors'
import { Sheet } from './Sheet'

const KEY = 'chartIndicators'
const read = (key: string): unknown => { try { return JSON.parse(localStorage.getItem(key) ?? 'null') } catch { return null } }

/** What is on the chart, remembered on this device. */
export function useChartItems() {
  const [items, setItems] = useState<ChartItem[]>(() => readItems(read(KEY)) ?? fromSwitches(read('chartOpts')) ?? defaultItems())
  useEffect(() => { try { localStorage.setItem(KEY, JSON.stringify(items)) } catch { /* storage may be unavailable */ } }, [items])
  return [items, setItems] as const
}

const compact = new Intl.NumberFormat('en-IN', { notation: 'compact', maximumFractionDigits: 1 })
function show(v: number | null | undefined, unit: Unit | undefined) {
  if (v === null || v === undefined) return '\u2013'
  if (unit === 'volume' || unit === 'money') return compact.format(v)
  if (unit === 'percent') return `${v.toFixed(0)}%`
  return unit === 'oscillator' ? v.toFixed(1) : price(v)
}

/** Every indicator on the chart with its values: at the bar being pointed at, else at the last one. Tap one to change it. */
export function IndicatorChips({ items, set, at, onOpen }: { items: ChartItem[]; set: CandleSet | null; at: number | null; onOpen: (item: ChartItem | 'add') => void }) {
  const drawn = useMemo(() => {
    const ctx = set && makeContext(set, null)
    return items.map(item => ({
      item, key: itemKey(item),
      values: ctx && !whyNot(item, set) ? studyOf(item).plots.map(p => ({ unit: FIELDS.get(p.field)?.unit, series: plotSeries(ctx, item, p) })) : null,
    }))
  }, [items, set])
  const i = at ?? (set?.candles.length ?? 0) - 1
  return (
    <>
      {drawn.map(({ item, key, values }) => (
        <button key={key} className="pill max-w-full" aria-haspopup="dialog" onClick={() => onOpen(item)}>
          <span className="flex min-w-0 items-center gap-1.5">
            {usesColor(studyOf(item)) && <i className="size-2 shrink-0 rounded-full" style={{ background: plotCss(item.color) }} />}
            <span className="text-ink">{itemLabel(item)}</span>
            <span className="truncate font-normal">{values ? values.map(v => show(v.series[i], v.unit)).join(' / ') : set && 'not shown'}</span>
          </span>
        </button>
      ))}
      <button className="pill" aria-haspopup="dialog" onClick={() => onOpen('add')}><span>+ Indicator</span></button>
    </>
  )
}

/** Add an indicator, or change or remove one. Both the list and the form come from what each indicator says about itself. */
export function IndicatorSheet({ open, items, set, onChange, onClose }: { open: ChartItem | 'add'; items: ChartItem[]; set: CandleSet | null; onChange: (items: ChartItem[]) => void; onClose: () => void }) {
  const editing = open === 'add' ? null : open
  const [study, setStudy] = useState<Study | null>(editing && studyOf(editing))
  const save = (next: ChartItem[]) => { onChange(next); onClose() }
  const pick = (s: Study) => (s.params?.length ? setStudy(s) : save([...items, newItem(s, {}, items)]))
  if (study) return <Sheet title={study.label} onClose={onClose}><StudyForm study={study} editing={editing} items={items} set={set} onSave={save} onBack={() => setStudy(null)} /></Sheet>
  return (
    <Sheet title="Add an indicator" onClose={onClose}>
      <ul className="divide-y divide-line pb-2">
        {STUDIES.list.map(s => {
          const on = !s.params?.length && items.some(x => x.study === s.id)
          const why = on ? 'On the chart already.' : set && s.unavailable?.(set)
          return (
            <li key={s.id}>
              <button className="row py-2.5 disabled:opacity-45" disabled={on} onClick={() => pick(s)}>
                <span className="min-w-0 flex-1"><span className="block font-semibold">{s.label}</span><span className="note block">{s.about}</span>{why && <span className="block text-[13px] text-warn">{why}</span>}</span>
                {!on && <Icon name="next" className="size-5 text-mute" />}
              </button>
            </li>
          )
        })}
      </ul>
    </Sheet>
  )
}

function StudyForm({ study, editing, items, set, onSave, onBack }: { study: Study; editing: ChartItem | null; items: ChartItem[]; set: CandleSet | null; onSave: (items: ChartItem[]) => void; onBack: () => void }) {
  const defs = study.params ?? []
  // Kept as typed, so a field can be emptied before a new number goes in.
  const [typed, setTyped] = useState<Record<string, string>>(() => Object.fromEntries(Object.entries(editing?.params ?? defaultParams(study)).map(([k, v]) => [k, String(v)])))
  const params = Object.fromEntries(defs.map(p => [p.name, typed[p.name].trim() === '' ? NaN : Number(typed[p.name])]))
  const item: ChartItem = editing ? { ...editing, params } : newItem(study, params, items)
  const others = items.filter(x => x !== editing)
  const problem = paramProblem(study, params) ?? (others.some(x => itemKey(x) === itemKey(item)) ? `${itemLabel(item)} is on the chart already.` : null)
  const why = !problem && set ? whyNot(item, set) : null
  return (
    <form className="space-y-4 pt-1 pb-2" onSubmit={e => { e.preventDefault(); if (!problem) onSave(editing ? items.map(x => (x === editing ? item : x)) : [...items, item]) }}>
      <p className="note">{study.about}</p>
      {defs.length > 0 && (
        <div className="grid grid-cols-2 gap-3">
          {defs.map(p => (
            <label key={p.name} className="block">
              <span className="label">{p.label}, {p.min} to {p.max}</span>
              <input className="field mt-1" type="number" inputMode={p.step ? 'decimal' : 'numeric'} step={p.step ?? 1} min={p.min} max={p.max} value={typed[p.name]} onChange={e => setTyped({ ...typed, [p.name]: e.target.value })} />
            </label>
          ))}
        </div>
      )}
      <p role="status" className={`min-h-5 text-sm ${problem ? 'text-down' : 'text-warn'}`}>{problem ?? (why && `Not shown on this chart: ${why}`)}</p>
      <div className="flex flex-wrap gap-2">
        {defs.length > 0 && <button type="submit" className="btn btn-primary" disabled={!!problem}>{editing ? 'Save' : 'Add'}</button>}
        {editing ? <button type="button" className="btn text-down" onClick={() => onSave(others)}>Remove</button> : <button type="button" className="btn" onClick={onBack}>Back</button>}
      </div>
    </form>
  )
}
