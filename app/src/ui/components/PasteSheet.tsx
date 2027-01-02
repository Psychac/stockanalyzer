import { useState, type FormEvent } from 'react'
import type { BrokerRow, Stock } from '../../domain/importing'
import { parsePaste, type Unread } from '../../domain/pasting'
import { accountNamed, matchPaste, PASTED } from '../../stores/holdings'
import { errText } from '../../stores/problems'
import { AccountField } from './AccountField'
import { ImportReview } from './ImportSheet'
import { Sheet } from './Sheet'

/** Bring in a list of what you hold, copied from a spreadsheet or typed. It is read on this device, and nothing is saved before you agree. */
export function PasteSheet({ onClose }: { onClose: () => void }) {
  const [text, setText] = useState('')
  const [account, setAccount] = useState('')
  const [rows, setRows] = useState<(BrokerRow & { stock: Stock | null })[] | null>(null)
  const [unread, setUnread] = useState<Unread[]>([])
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function read(e: FormEvent) {
    e.preventDefault()
    const pasted = parsePaste(text)
    setUnread(pasted.unread)
    if (!pasted.rows.length) return setError(pasted.unread[0] ? `No stock could be read. ${pasted.unread[0].why}` : 'There is nothing in the list.')
    setBusy(true)
    setError(null)
    try { setRows(await matchPaste(pasted.rows, account)) } catch (x) { setError(errText(x)) }
    setBusy(false)
  }

  // Closing the review goes back to the text, which can then be put right.
  if (rows) return <ImportReview key="review" title={`Into ${accountNamed(account)}`} account={account} source={PASTED} noPrice="It is not in your list" rows={rows} setRows={setRows} unread={unread} onClose={() => setRows(null)} onSaved={onClose} />
  return (
    <Sheet key="text" title="Paste a list" onClose={onClose}>
      <form className="space-y-3 pt-1 pb-3" onSubmit={e => void read(e)}>
        <p className="note">One stock on each line: its name or symbol, the shares, then the average price. Rows copied from a spreadsheet work too; copy the column names with them.</p>
        <label className="block"><span className="label">Your list</span><textarea className="field mt-1 resize-y py-2" rows={8} required maxLength={100_000} spellCheck={false} placeholder={'RELIANCE 10 2450.50\nHDFC Bank 25 1,650'} value={text} onChange={e => { setText(e.target.value); setError(null) }} /></label>
        <AccountField value={account} onChange={e => setAccount(e.target.value)} />
        {error && <p role="status" className="text-small font-semibold text-ink">{error}</p>}
        <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'Reading…' : 'See what it changes'}</button>
      </form>
    </Sheet>
  )
}
