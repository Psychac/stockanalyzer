import { useState, type ReactNode } from 'react'
import { NAMES, type SettingName } from '../../config/names'

type State = { busy?: boolean; saved?: boolean; error?: string | null }

/** Values edited as a draft and saved with a button: each save is a version, so not on every keystroke. `save` gives an error message, or null. */
export function useDraft<T extends object>(saved: T, save: (next: T) => Promise<string | null>) {
  const key = JSON.stringify(saved)
  const [base, setBase] = useState(key)
  const [draft, setDraft] = useState(saved)
  const [state, setState] = useState<State>({})
  // New values arrived, from this save or from another device: never leave the old ones here to be saved over them.
  if (base !== key) { setBase(key); setDraft(saved); setState({}) }
  return {
    draft, ...state, changed: JSON.stringify(draft) !== key,
    patch: (p: Partial<T>) => { setDraft({ ...draft, ...p }); setState({}) },
    undo: () => { setDraft(saved); setState({}) },
    submit: async () => {
      setState({ busy: true })
      const error = await save(draft)
      setState({ error, saved: !error })
    },
  }
}

export function DraftForm({ form, children }: { form: { busy?: boolean; saved?: boolean; error?: string | null; changed: boolean; undo: () => void; submit: () => Promise<void> }; children: ReactNode }) {
  return (
    <form className="space-y-4" onSubmit={e => { e.preventDefault(); void form.submit() }}>
      <fieldset className="min-w-0 space-y-4" disabled={form.busy}>{children}</fieldset>
      <SaveBar {...form} />
    </form>
  )
}

/** Save, Undo and what came of it. Inside a form, Save submits it. */
export function SaveBar({ changed, busy, saved, error, undo }: { changed: boolean; busy?: boolean; saved?: boolean; error?: string | null; undo: () => void }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <button type="submit" className="btn btn-primary" disabled={!changed || busy}>{busy ? 'Saving…' : 'Save'}</button>
      {changed && !busy && <button type="button" className="btn" onClick={undo}>Undo</button>}
      <p role="status" className={`text-sm ${error ? 'text-down' : 'text-up'}`}>{error ? `Not saved: ${error}` : saved && !changed ? 'Saved' : ''}</p>
    </div>
  )
}

/** `max` is checked by the browser when the form is saved, and it says so at the field. */
export const NumField = ({ name, value, onChange, suffix, max }: { name: SettingName; value: number; onChange: (n: number) => void; suffix: string; max?: number }) => (
  <label className="block">
    <span className="label">{NAMES[name]}</span>
    <span className="relative mt-1 block">
      <input className={`field ${suffix.length > 2 ? 'pr-16' : 'pr-9'}`} type="number" inputMode="decimal" step="any" min={0} max={max} value={value} onChange={e => onChange(Number(e.target.value))} />
      <span className="absolute top-1/2 right-3 -translate-y-1/2 text-sm text-mute">{suffix}</span>
    </span>
  </label>
)
