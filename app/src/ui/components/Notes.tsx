import { useEffect, useId, useRef, useState } from 'react'
import { STATUSES, type ShortlistStatus } from '../../db/db'
import { star, unstar } from '../../stores/app'
import { errText, reportProblem } from '../../stores/problems'
import { updateItem, useWatchlist } from '../../stores/watchlist'
import { dateOnly } from '../format'
import { SaveBar } from './form'
import { Part } from './page'

/** On the page of something you do not own, one of its two buttons. */
export function FollowButton({ id }: { id: string }) {
  const on = useWatchlist(s => s.shortlist.some(x => x.instrumentId === id))
  return <button className="btn" aria-pressed={on} onClick={() => void (on ? unstar(id) : star(id, 'Stock page'))}>{on ? 'Following' : 'Follow'}</button>
}

/** The group and note you keep on a stock you follow. `offer`: nothing else on the page lets you follow it or stop. */
export function Notes({ id, offer }: { id: string; offer?: boolean }) {
  const item = useWatchlist(s => s.shortlist.find(x => x.instrumentId === id))
  const uid = useId()
  /** What is typed and not saved yet. */
  const [text, setText] = useState<string | null>(null)
  const [state, setState] = useState<{ busy?: boolean; saved?: boolean; error?: string | null }>({})
  const changed = text !== null && text !== item?.note
  const unsaved = useRef<string | null>(null)
  useEffect(() => { unsaved.current = changed ? text : null })
  // Leaving the page or the app keeps what was typed too: forgetting to press Save must not lose a note.
  useEffect(() => {
    const keep = () => { if (unsaved.current !== null) void updateItem(id, { note: unsaved.current }).catch((e: unknown) => reportProblem('Your note', e)) }
    const hidden = () => { if (document.visibilityState === 'hidden') keep() }
    document.addEventListener('visibilitychange', hidden)
    return () => { document.removeEventListener('visibilitychange', hidden); keep() }
  }, [id])
  if (!item) return offer ? <Part title="Your note"><button className="btn-text" onClick={() => void star(id, 'Stock page')}>Follow it, to keep a note</button></Part> : null

  async function save() {
    if (text === null) return
    setState({ busy: true })
    try {
      await updateItem(id, { note: text })
      setText(null)
      setState({ saved: true })
    } catch (e) { setState({ error: errText(e) }) }
  }
  return (
    <Part title="Your note">
      <form onSubmit={e => { e.preventDefault(); void save() }}>
        <label htmlFor={`${uid}n`} className="sr-only">Note</label>
        <textarea id={`${uid}n`} rows={3} maxLength={20_000} className="field mt-1 mb-2 resize-y py-2" placeholder="Why you follow it, and what would change your mind" value={text ?? item.note} disabled={state.busy} onChange={e => { setText(e.target.value); setState({}) }} />
        <SaveBar changed={changed} {...state} undo={() => { setText(null); setState({}) }} />
      </form>
      <label htmlFor={`${uid}g`} className="label mt-2 mb-1 block">Group</label>
      <select id={`${uid}g`} className="field font-semibold" value={item.status} onChange={e => void updateItem(id, { status: e.target.value as ShortlistStatus })}>
        {STATUSES.map(s => <option key={s.key} value={s.key}>{s.label}</option>)}
      </select>
      <p className="note mt-2">Followed since {dateOnly(item.addedAt)}, from {item.source}.</p>
      {offer && <button className="btn-text" onClick={() => void unstar(id)}>Stop following</button>}
    </Part>
  )
}
