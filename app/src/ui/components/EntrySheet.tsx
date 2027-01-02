import { useState } from 'react'
import type { Entry } from '../../../api/_lib/private/records'
import { istDate } from '../../domain/time'
import { company } from '../../domain/words'
import { addEntry, useHoldings } from '../../stores/holdings'
import { errText } from '../../stores/problems'
import { rupees } from '../format'
import { AccountField } from './AccountField'
import { exchangeOf } from './bits'
import { Choice } from './parts'
import { SearchBox } from './SearchBox'
import { Sheet } from './Sheet'

/** A split is not typed in: the stock's page offers it. */
type Side = Exclude<Entry['side'], 'split'>
const SIDES: { key: Side; label: string }[] = [{ key: 'buy', label: 'Bought' }, { key: 'sell', label: 'Sold' }, { key: 'held', label: 'Already held' }]
const HINT: Record<Side, string> = {
  buy: 'Enter the shares as they were on that day. The app asks about splits and bonuses of about the last year. For an older one, enter today\u2019s number of shares and what you paid in all.',
  sell: 'The shares you have had longest are taken as sold first.',
  held: 'For shares from before: enter how many, and the average price your broker shows. Leave the date empty if you do not know it.',
}

/** Record that you bought, sold or already held a stock. Without `stock`, it is picked first. */
export function EntrySheet({ stock, account, onClose }: { stock?: { id: string; name: string }; /** Filled in to begin with; else the one used last. */ account?: string; onClose: () => void }) {
  const [picked, setPicked] = useState(stock)
  const entries = useHoldings(s => s.entries)
  const [side, setSide] = useState<Side>('buy')
  const [form, setForm] = useState({ account: account ?? [...entries].sort((a, b) => b.addedAt - a.addedAt)[0]?.account ?? '', quantity: '', price: '', charges: '', date: '' })
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const field = (k: keyof typeof form) => ({ value: form[k], onChange: (e: React.ChangeEvent<HTMLInputElement>) => { setForm({ ...form, [k]: e.target.value }); setError(null) } })
  const quantity = Number(form.quantity), amountPaise = Math.round(quantity * Number(form.price) * 100)

  async function submit() {
    if (!picked) return
    setBusy(true)
    try {
      const problem = await addEntry({ account: form.account, instrumentId: picked.id, name: picked.name, side, date: form.date || null, quantity, amountPaise, chargesPaise: Math.round(Number(form.charges) * 100) })
      if (!problem) return onClose()
      setError(problem)
    } catch (e) { setError(errText(e)) }
    setBusy(false)
  }

  if (!picked) return <Sheet title="Which stock?" onClose={onClose}><div className="min-h-[60dvh] pt-2 pb-3"><SearchBox autoFocus onPick={setPicked} /></div></Sheet>
  return (
    <Sheet title={company(picked.name)} onClose={onClose}>
      <form className="space-y-3 pt-1 pb-3" onSubmit={e => { e.preventDefault(); void submit() }}>
        <p className="note">{exchangeOf(picked.id)}: {picked.id.slice(4)}</p>
        <Choice label="What happened" value={side} onPick={s => { setSide(s); setError(null) }} options={SIDES} />
        <div className="grid grid-cols-2 items-end gap-3">
          <label className="block"><span className="label">Shares</span><input className="field mt-1" type="number" inputMode="numeric" min={1} max={1e9} step={1} required {...field('quantity')} /></label>
          <label className="block"><span className="label">{side === 'held' ? 'Average price, ₹' : 'Price, ₹'}</span><input className="field mt-1" type="number" inputMode="decimal" min={0} max={1e6} step="any" required {...field('price')} /></label>
          <label className="block min-w-0"><span className="label">{side === 'held' ? 'Date, if known' : 'Date'}</span><input className="field mt-1" type="date" max={istDate(Date.now())} required={side !== 'held'} {...field('date')} /></label>
          <label className="block"><span className="label">Charges, ₹, if known</span><input className="field mt-1" type="number" inputMode="decimal" min={0} max={1e9} step="any" {...field('charges')} /></label>
        </div>
        <AccountField {...field('account')} />
        <p className="note">{HINT[side]}</p>
        {error && <p role="status" className="text-small font-semibold text-ink">Not saved: {error}</p>}
        <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : amountPaise > 0 ? `Save, ${rupees(amountPaise / 100)}` : 'Save'}</button>
      </form>
    </Sheet>
  )
}
