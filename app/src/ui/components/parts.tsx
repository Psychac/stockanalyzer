import { useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import { gapShapes, smallGapShapes } from '../../domain/gap'
import { Icon } from './icon'

/*
 * The parts every Yardstick screen is made of. The rules are in docs/design/yardstick.md, sections 9 and 11; buttons are the
 * classes .btn, .btn-primary, .btn-stop and .btn-text in index.css.
 */

const AHEAD = 'var(--color-ahead-fill)'
const BEHIND = 'var(--color-behind-fill)'

const Name = ({ color, thick, name, value }: { color: string; thick: number; name: string; value: string }) => (
  <span className="flex items-center gap-2"><i aria-hidden className="w-4" style={{ height: thick, background: color }} />{name} <b className="font-semibold">{value}</b></span>
)
/** You against your yardstick. It runs from edge to edge, so put it where the page has no margin. `label` says what it means, in the words on the screen. */
export function Gap({ values, yardstick, you, than, label, height = 192, lessIsBetter, on }: {
  values: number[]; /** Over the same days, in the same units. */ yardstick: number[]
  /** Without names it is only an example. */
  you?: { name: string; value: string }; than?: { name: string; value: string }
  /** The figures of one day, shown while you press and hold there, or go through them with the arrow keys. */
  on?: (at: number) => { day: string; you: string; than: string }
  label: string; height?: number; /** Costs, for example: being above is behind. */ lessIsBetter?: boolean
}) {
  const [held, setHeld] = useState<number | null>(null)
  const g = gapShapes(values, yardstick, 390, height)
  if (!g) return null
  const last = values.length - 1
  const at = held === null ? null : Math.min(held, last)
  const then = at === null ? null : on?.(at) ?? null
  const point = (e: PointerEvent<HTMLElement>) => { const b = e.currentTarget.getBoundingClientRect(); setHeld(Math.round(Math.min(1, Math.max(0, (e.clientX - b.left) / b.width)) * last)) }
  const leave = () => setHeld(null)
  const key = (e: KeyboardEvent) => {
    const step = { ArrowLeft: -1, ArrowRight: 1, PageUp: -20, PageDown: 20, Home: -last, End: last }[e.key]
    if (!step) return
    e.preventDefault()
    setHeld(Math.min(last, Math.max(0, (at ?? last) + step)))
  }
  const hold = on && { role: 'slider', tabIndex: 0, 'aria-label': label, 'aria-valuemin': 0, 'aria-valuemax': last, 'aria-valuenow': at ?? last, 'aria-valuetext': then ? `${then.day}: ${you?.name} ${then.you}, ${than?.name} ${then.than}` : label, onKeyDown: key, onBlur: leave, onPointerDown: point, onPointerMove: point, onPointerUp: leave, onPointerLeave: leave, onPointerCancel: leave }
  return (
    <div className="bg-chart">
      {you && than && <div className="flex flex-wrap gap-x-4 px-5 pb-2 text-small tabular-nums"><Name color="var(--color-ink)" thick={3} name={you.name} value={then?.you ?? you.value} /><Name color="var(--color-yard)" thick={2} name={than.name} value={then?.than ?? than.value} />{then && <span className="text-quiet">{then.day}</span>}</div>}
      {/* A finger that moves up or down still scrolls the page. */}
      <div {...hold} className="relative touch-pan-y select-none">
      <svg viewBox={`0 0 390 ${height}`} preserveAspectRatio="none" {...(on ? { 'aria-hidden': true } : { role: 'img', 'aria-label': label })} className="block w-full" style={{ height }}>
        <path d={g.above} fill={lessIsBetter ? BEHIND : AHEAD} /><path d={g.below} fill={lessIsBetter ? AHEAD : BEHIND} />
        <path d={g.yardstick} fill="none" stroke="var(--color-yard)" strokeWidth="2" vectorEffect="non-scaling-stroke" />
        <path d={g.line} fill="none" stroke="var(--color-ink)" strokeWidth="3" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
      </svg>
      {at !== null && <i aria-hidden className="absolute inset-y-0 w-px bg-ink" style={{ left: `${(at / last) * 100}%` }} />}
      </div>
    </div>
  )
}

/** The same in a row: `ahead` is how far above its yardstick, day by day, and the flat line is the yardstick. Its number stands beside it. */
export function SmallGap({ ahead, paper }: { ahead: number[]; /** Not your money: dotted. */ paper?: boolean }) {
  const g = smallGapShapes(ahead, 72, 32)
  if (!g) return null
  return (
    // rem here follows the text size set on the phone, so with large text this is the first to leave the row.
    <svg viewBox="0 0 72 32" width="72" height="32" aria-hidden className="shrink-0 max-[20rem]:hidden">
      <path d={g.above} fill={AHEAD} /><path d={g.below} fill={BEHIND} />
      <path d="M0 16H72" stroke="var(--color-yard)" strokeWidth="1.5" />
      <path d={g.line} fill="none" stroke="var(--color-ink)" strokeWidth="2" strokeLinejoin="round" strokeDasharray={paper ? '2 3' : undefined} />
    </svg>
  )
}

/** One thing in a list. The whole row is the target, so it has no arrow, unless it leads to another list. */
export function Row({ name, second, todo, gap, value, tone = '', sub, leads, onClick }: {
  name: string; second?: ReactNode; /** The second line says what to do, so it is dark. */ todo?: boolean
  gap?: ReactNode; value?: string; tone?: string; sub?: string; leads?: boolean; onClick?: () => void
}) {
  const inner = (
    <>
      <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{name}</span>{second && <span className={`block text-small ${todo ? 'font-semibold' : 'text-quiet'}`}>{second}</span>}</span>
      {gap}
      {value && <span className="min-w-13 shrink-0 text-right tabular-nums"><span className={`block font-semibold ${tone}`}>{value}</span>{sub && <span className="block text-small text-quiet">{sub}</span>}</span>}
      {leads && <Icon name="next" className="size-6 text-quiet" />}
    </>
  )
  return onClick ? <button type="button" className="row" onClick={onClick}>{inner}</button> : <div className="row">{inner}</div>
}

/** One reason for the advice, passed or failed. `ok` null: not known. */
export const Check = ({ ok, what, figure }: { ok: boolean | null; what: string; figure: ReactNode }) => (
  <li className="flex gap-3 py-2"><Pass ok={ok} /><span className="min-w-0"><span className="block font-semibold">{what}</span><span className="block text-small text-quiet">{figure}</span></span></li>
)
export const Pass = ({ ok }: { ok: boolean | null }) => (
  <span className={ok === null ? 'text-quiet' : ok ? 'text-ahead' : 'text-behind'}>{ok === null ? <span aria-hidden className="grid size-6 place-items-center font-semibold">?</span> : <Icon name={ok ? 'pass' : 'fail'} />}<span className="sr-only">{ok === null ? 'Not known' : ok ? 'Yes' : 'No'}</span></span>
)

/** Two to five choices, one always on. Under a chart it lies on the chart's own colour; elsewhere it brings a quiet one. */
export function Choice<K extends string>({ options, value, onPick, label, disabled, onChart }: { options: { key: K; label: string; hint?: string }[]; value: K; onPick: (k: K) => void; label: string; disabled?: boolean; onChart?: boolean }) {
  return (
    <div role="group" aria-label={label} className={`flex flex-wrap gap-1 ${onChart ? 'bg-chart px-4 pt-2 pb-3' : 'rounded-xl bg-soft p-1'}`}>
      {options.map(o => (
        <button type="button" key={o.key} aria-pressed={o.key === value} disabled={disabled} onClick={() => { if (o.key !== value) onPick(o.key) }} className={`min-h-11 flex-1 rounded-xl px-2 text-small whitespace-nowrap ${o.key === value ? 'bg-page font-semibold' : ''}`}>
          {o.label}{o.hint && <span className="block font-normal text-quiet">{o.hint}</span>}
        </button>
      ))}
    </div>
  )
}

/** A field with its name above it, always in sight. */
export const Field = ({ label, suffix, children }: { label: string; suffix?: string; /** The input, with class "field". */ children: ReactNode }) => (
  <label className="block">
    <span className="label">{label}</span>
    <span className="relative mt-1 block">{children}{suffix && <span aria-hidden className="absolute top-1/2 right-3 -translate-y-1/2 text-small text-quiet">{suffix}</span>}</span>
  </label>
)

// ── When something is missing

/** Only while nothing is stored yet: grey shapes as high as what will come. No movement. */
export const Skeleton = ({ className = 'h-24' }: { className?: string }) => <div aria-hidden className={`skeleton ${className}`} />

/** Nothing here yet: what you will get, and the one way to get it. */
export const Empty = ({ title, children }: { title: string; children?: ReactNode }) => (
  <section className="card py-6"><h2 className="text-do font-semibold text-balance">{title}</h2>{children && <div className="mt-2 max-w-md text-quiet">{children}</div>}</section>
)

/** A figure leaves something out: what, and the way to add it. */
export const Missing = ({ what, children, action, onAction }: { what: string; children?: ReactNode; action?: string; onAction?: () => void }) => (
  <div className="notice"><p className="font-semibold">{what}</p>{children && <p className="text-small text-quiet">{children}</p>}{action && <button type="button" className="btn-text" onClick={onAction}>{action}</button>}</div>
)

/** What happened to your work comes first. Keep the form open under it. */
export const NotSaved = ({ why, onRetry }: { why: string; onRetry?: () => void }) => (
  <div role="status"><p className="text-small"><b className="font-semibold">Not saved.</b> Your entry is still here. {why}</p>{onRetry && <button type="button" className="btn-text" onClick={onRetry}>Try again</button>}</div>
)
