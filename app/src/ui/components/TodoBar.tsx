import { useState, type ReactNode } from 'react'
import { barOf, todoTitle } from '../../domain/todo'
import { useTodos } from '../todo'
import type { Action } from '../todo/kind'
import { Icon } from './icon'
import { Row } from './parts'
import { Sheet } from './Sheet'

/** What needs you: one line, the most urgent. Not there when nothing does. It opens all of it, over the list. */
export function TodoBar() {
  const todos = useTodos()
  const [open, setOpen] = useState(false)
  const [form, setForm] = useState<Action['sheet'] | null>(null)
  const bar = barOf(todos)
  const [first, ...rest] = todos
  const leave = (then: () => void) => { setOpen(false); then() }
  const act = (a: Action) => { if (a.sheet) { setOpen(false); setForm(() => a.sheet!) } else if (a.run) leave(a.run) }
  const sheet: ReactNode = form?.(() => setForm(null))
  return (
    <>
      {bar && (
        <button className={`flex min-h-15 w-full items-center gap-3 rounded-xl px-4 py-2 text-left ${bar.stop ? 'bg-stop text-on-stop' : 'bg-ink text-on-ink'}`} aria-haspopup="dialog" onClick={() => setOpen(true)}>
          <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{bar.title}</span><span className="block text-small">{bar.second}</span></span>
          <Icon name="up" />
        </button>
      )}
      {open && first && (
        <Sheet title={todoTitle(todos.length)} onClose={() => setOpen(false)}>
          <div className="mt-2 mb-2 rounded-xl bg-soft p-4">
            <h3 className={`text-say font-semibold ${first.stop ? 'text-stop-text' : ''}`}>{first.title}</h3>
            <p className="mt-1">{first.more}</p>
            <div className="mt-4 flex flex-wrap gap-2">{first.actions.map((a, i) => <button key={a.label} className={`btn flex-1 ${i === 0 ? 'btn-primary' : ''}`} onClick={() => act(a)}>{a.label}</button>)}</div>
          </div>
          <ul>{rest.map(t => <li key={t.id}><Row name={t.title} second={t.stop ? <span className="text-stop-text">{t.why}</span> : t.why} onClick={() => leave(t.open)} /></li>)}</ul>
        </Sheet>
      )}
      {sheet}
    </>
  )
}
