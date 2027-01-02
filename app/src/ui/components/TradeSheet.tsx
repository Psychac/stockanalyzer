import { useState, type ChangeEvent, type ComponentProps } from 'react'
import type { Trade } from '../../../api/_lib/private/records'
import { resultOf, riskOf, usualCharges } from '../../domain/journal'
import { istDate } from '../../domain/time'
import { company } from '../../domain/words'
import { useConfig } from '../../stores/config'
import { addExit, addTrade } from '../../stores/journal'
import { errText } from '../../stores/problems'
import { rupees } from '../format'
import type { Judged } from '../hooks'
import { exchangeOf } from './bits'
import { Choice } from './parts'
import { SearchBox } from './SearchBox'
import { Sheet } from './Sheet'

const toPaise = (rupeesText: string) => Math.round(Number(rupeesText) * 100)
const inField = (rupees: number) => String(Math.round(rupees * 100) / 100)

/** Form values as typed, what went wrong, and saving that closes the sheet when it worked. */
function useSheetForm<T extends Record<string, string>>(first: T, save: (form: T) => Promise<string | null>, onClose: () => void) {
  const [form, setForm] = useState(first)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  return {
    form, error, busy,
    field: (k: keyof T) => ({ value: form[k], onChange: (e: ChangeEvent<HTMLInputElement>) => { setForm({ ...form, [k]: e.target.value }); setError(null) } }),
    submit: async () => {
      setBusy(true)
      try {
        const problem = await save(form)
        if (!problem) return onClose()
        setError(problem)
      } catch (e) { setError(errText(e)) }
      setBusy(false)
    },
  }
}

const Field = ({ label, ...input }: { label: string } & ComponentProps<'input'>) => <label className="block min-w-0"><span className="label">{label}</span><input className="field mt-1" {...input} /></label>
const money = { type: 'number', inputMode: 'decimal', min: 0.01, max: 1e6, step: 'any' } as const
const charge = { type: 'number', inputMode: 'decimal', min: 0, max: 1e9, step: 'any' } as const

/** Record a trade you took. From a plan, its figures are filled in; without `stock`, it is picked first. */
export function TradeSheet({ stock, plan, kind = 'real', onClose }: { kind?: Trade['account']; stock?: { id: string; name: string }; plan?: Judged; onClose: () => void }) {
  const [picked, setPicked] = useState(stock)
  const [account, setAccount] = useState<Trade['account']>(kind)
  const rates = useConfig(s => s.values.charges)
  const today = istDate(Date.now())
  const id = picked?.id ?? ''

  const read = (f: Record<'quantity' | 'price' | 'stop' | 'charges' | 'date', string>) => {
    const quantity = Number(f.quantity), amountPaise = Math.round(quantity * Number(f.price) * 100), opened = f.date
    const base = { quantity, amountPaise, stopPaise: toPaise(f.stop), chargesPaise: f.charges ? toPaise(f.charges) : usualCharges({ side: 'buy', amountPaise, exchange: exchangeOf(id), date: opened }, rates) }
    return { ...base, opened, riskPaise: riskOf(base, exchangeOf(id), opened, rates) }
  }
  const { form, error, busy, field, submit } = useSheetForm({
    quantity: plan?.shares?.shares ? String(plan.shares.shares) : '', price: plan ? inField(plan.entry) : '', stop: plan ? inField(plan.stop) : '',
    target1: plan?.targets[0] ? inField(plan.targets[0].price) : '', target2: plan?.targets[1] ? inField(plan.targets[1].price) : '', date: today, charges: '', note: '',
  }, async f => {
    if (!picked) return 'Choose a stock.'
    return addTrade({
      ...read(f), account, instrumentId: picked.id, name: picked.name, note: f.note.trim(),
      strategy: plan ? { id: plan.strategyId, version: plan.strategyVersion } : null, targetsPaise: [f.target1, f.target2].filter(Boolean).map(toPaise).sort((a, b) => a - b),
    })
  }, onClose)

  if (!picked) return <Sheet title="Which stock?" onClose={onClose}><div className="min-h-[60dvh] pt-2 pb-3"><SearchBox autoFocus onPick={setPicked} /></div></Sheet>
  const now = form.date ? read(form) : null
  const known = !!now && now.amountPaise > 0
  const risks = known && now.stopPaise > 0 && now.stopPaise * now.quantity < now.amountPaise
  return (
    <Sheet title={company(picked.name)} onClose={onClose}>
      <form className="space-y-3 pt-1 pb-3" onSubmit={e => { e.preventDefault(); void submit() }}>
        <p className="note">{exchangeOf(picked.id)}: {picked.id.slice(4)}. This only keeps a record: buy it at your broker yourself.</p>
        <Choice label="Kind of trade" value={account} onPick={setAccount} options={[{ key: 'real', label: 'Real money' }, { key: 'paper', label: 'On paper' }]} />
        <div className="grid grid-cols-2 items-end gap-3">
          <Field label="Shares" type="number" inputMode="numeric" min={1} max={1e9} step={1} required {...field('quantity')} />
          <Field label="Price you paid, ₹" {...money} required {...field('price')} />
          <Field label="Stop, ₹" {...money} required {...field('stop')} />
          <Field label="Date" type="date" max={today} required {...field('date')} />
          <Field label="First target, ₹" {...money} {...field('target1')} />
          <Field label="Second target, ₹" {...money} {...field('target2')} />
          <Field label="Charges, ₹" {...charge} placeholder={known ? `About ${rupees(now.chargesPaise / 100)}` : ''} {...field('charges')} />
        </div>
        <Field label="Note" maxLength={2000} placeholder="Why you took it" autoComplete="off" {...field('note')} />
        <p className="note">Left empty, charges are worked out from your broker&rsquo;s rates.{risks && ` Stopped out, this trade would lose about ${rupees(now.riskPaise / 100)}, charges included.`}</p>
        {error && <p role="status" className="text-small font-semibold text-ink">Not saved: {error}</p>}
        <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Save the trade'}</button>
      </form>
    </Sheet>
  )
}

/** Record that you sold some or all of a trade. */
export function ExitSheet({ trade, onClose }: { trade: Trade; onClose: () => void }) {
  const rates = useConfig(s => s.values.charges)
  const { left } = resultOf(trade)
  const today = istDate(Date.now())
  const { form, error, busy, field, submit } = useSheetForm({ quantity: String(left), price: '', date: today, charges: '' }, async f => {
    const quantity = Number(f.quantity), amountPaise = Math.round(quantity * Number(f.price) * 100)
    return addExit(trade.id, { date: f.date, quantity, amountPaise, chargesPaise: f.charges ? toPaise(f.charges) : usualCharges({ side: 'sell', amountPaise, exchange: exchangeOf(trade.instrumentId), date: f.date }, rates) })
  }, onClose)
  const amountPaise = Math.round(Number(form.quantity) * Number(form.price) * 100)
  return (
    <Sheet title={`Sold ${company(trade.name)}`} onClose={onClose}>
      <form className="space-y-3 pt-1 pb-3" onSubmit={e => { e.preventDefault(); void submit() }}>
        <div className="grid grid-cols-2 items-end gap-3">
          <Field label={`Shares, of ${left.toLocaleString('en-IN')}`} type="number" inputMode="numeric" min={1} max={left} step={1} required {...field('quantity')} />
          <Field label="Price you got, ₹" {...money} required {...field('price')} />
          <Field label="Date" type="date" min={trade.opened} max={today} required {...field('date')} />
          <Field label="Charges, ₹" {...charge} placeholder={amountPaise > 0 && form.date ? `About ${rupees(usualCharges({ side: 'sell', amountPaise, exchange: exchangeOf(trade.instrumentId), date: form.date }, rates) / 100)}` : ''} {...field('charges')} />
        </div>
        <p className="note">Left empty, charges are worked out from your broker&rsquo;s rates.</p>
        {error && <p role="status" className="text-small font-semibold text-ink">Not saved: {error}</p>}
        <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Save the sale'}</button>
      </form>
    </Sheet>
  )
}
