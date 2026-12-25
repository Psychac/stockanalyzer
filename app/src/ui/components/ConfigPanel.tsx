import { useCallback, useEffect, useState } from 'react'
import type { Change, ConfigVersion } from '../../../api/_lib/private/config'
import { fetchConfig, fetchConfigVersion } from '../../market/private'
import { saveConfig, useConfig } from '../../stores/config'
import { errText } from '../../stores/problems'
import { dateTime } from '../format'

/** The whole config as YAML, with its history. The server checks it before saving, so a mistake never becomes a version. */
export default function ConfigPanel() {
  const version = useConfig(s => s.version)
  const [base, setBase] = useState(0)
  const [saved, setSaved] = useState('')
  const [text, setText] = useState<string | null>(null)
  const [note, setNote] = useState('')
  const [versions, setVersions] = useState<ConfigVersion[]>([])
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const changed = text !== null && text !== saved

  const load = useCallback(async () => {
    try {
      const r = await fetchConfig()
      setBase(r.current.id)
      setSaved(r.current.yaml)
      setText(r.current.yaml)
      setVersions(r.versions)
    } catch (e) { setMsg({ ok: false, text: errText(e) }) }
  }, [])
  // Also when a new version arrives from elsewhere, unless there are edits here to lose: then saving reports the clash.
  useEffect(() => { if (!changed) void load() }, [version, load]) // eslint-disable-line react-hooks/exhaustive-deps

  async function run(change: Change, why: string, done: string) {
    setBusy(true)
    setMsg(null)
    try {
      await saveConfig(change, why, base)
      setNote('')
      await load()
      setMsg({ ok: true, text: done })
    } catch (e) { setMsg({ ok: false, text: `Not saved. ${errText(e)}` }) }
    setBusy(false)
  }
  async function view(id: number) {
    if (changed && !confirm('Replace your unsaved edits with this version?')) return
    try { setText((await fetchConfigVersion(id)).yaml); setMsg({ ok: true, text: `Showing version ${id}. It is not in use unless you save it.` }) } catch (e) { setMsg({ ok: false, text: errText(e) }) }
  }

  return (
    <section className="card space-y-4 p-5 lg:col-span-2">
      <div>
        <h2 className="font-semibold">Config <span className="text-xs font-normal text-mute">{base ? `version ${base}` : 'built-in values'}</span></h2>
        <p className="text-xs text-mute">Every value the app and its nightly jobs use. Saving checks it and makes a new version, for all your devices.</p>
      </div>
      <div className="grid gap-4 lg:grid-cols-[1fr_280px]">
        <div className="space-y-2">
          <textarea className="field min-h-96 whitespace-pre font-mono !text-xs leading-relaxed" aria-label="Config as YAML" spellCheck={false} autoCapitalize="off" autoCorrect="off" value={text ?? 'Loading…'} disabled={text === null || busy} onChange={e => setText(e.target.value)} />
          <div className="flex flex-wrap items-center gap-2">
            <input className="field min-w-40 flex-1 !py-1.5 text-xs" placeholder="What changed (optional)" maxLength={200} value={note} onChange={e => setNote(e.target.value)} />
            <button className="btn btn-primary" disabled={!changed || busy} onClick={() => void run({ yaml: text ?? '' }, note.trim(), 'Saved as a new version.')}>{busy ? 'Saving…' : 'Save version'}</button>
            <button className="btn" disabled={busy} onClick={() => { setMsg(null); void load() }}>Reload</button>
          </div>
          {msg && <p className={`text-xs ${msg.ok ? 'text-up' : 'text-down'}`} role="status">{msg.text}</p>}
        </div>
        <div>
          <h3 className="label mb-2">History</h3>
          {versions.length === 0 && <p className="text-xs text-mute">Nothing saved yet. The built-in values are in use.</p>}
          <ul className="max-h-96 space-y-2 overflow-y-auto">
            {versions.map(v => (
              <li key={v.id} className="rounded-xl border border-line/80 p-2.5 text-xs">
                <div className="flex justify-between gap-2"><span className="font-medium">Version {v.id}</span><span className="text-mute">{dateTime(Date.parse(v.createdAt))}</span></div>
                {v.note && <p className="mt-0.5 text-mute">{v.note}</p>}
                <div className="mt-1.5 flex gap-2">
                  <button className="btn btn-sm" disabled={busy} onClick={() => void view(v.id)}>View</button>
                  {v.id === base ? <span className="self-center text-up">In use</span> : <button className="btn btn-sm" disabled={busy} onClick={() => { if (confirm(`Go back to version ${v.id}? This makes a new version with its values.${changed ? ' Your unsaved edits are lost.' : ''}`)) void run({ restore: v.id }, `Restored version ${v.id}`, `Version ${v.id} is in use again.`) }}>Restore</button>}
                </div>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  )
}
