import { useState } from 'react'
import type { Position } from '../../domain/holdings'
import { sellDay, whatIfSold, type Outcome, type Selling } from '../../domain/selling'
import { yearOf } from '../../domain/tax'
import { company } from '../../domain/words'
import { useConfig } from '../../stores/config'
import { useHoldings } from '../../stores/holdings'
import { dateMs, dateOnly, rupees, tone } from '../format'
import { AskDate } from './AskDate'
import { Facts } from './bits'
import { Choice } from './parts'
import { Sheet } from './Sheet'

const money = (paise: number) => rupees(Math.abs(paise) / 100)
const shares = (n: number) => `${n.toLocaleString('en-IN')} share${n === 1 ? '' : 's'}`

/** What selling would bring after charges and tax, and whether waiting would lower the tax. Records nothing and orders nothing. */
export function SellSheet({ from, last, quantity: first, onClose }: { /** What you hold, one for each account. */ from: Position[]; last: number; /** Filled in to begin with; else all of it. */ quantity?: number; onClose: () => void }) {
  const [account, setAccount] = useState(from[0].account)
  const p = from.find(x => x.account === account) ?? from[0]
  const all = useHoldings(s => s.positions)
  // Shares known only from a trade are not among the holdings.
  const positions = all.includes(p) ? all : [...all, p]
  const cfg = useConfig(s => s.values)
  const [quantity, setQuantity] = useState(String(Math.min(first ?? p.quantity, p.quantity)))
  const [at, setAt] = useState(last > 0 ? last.toFixed(2) : '')
  const q = Number(quantity), price = Number(at)
  const wrong = !Number.isInteger(q) || q < 1 ? 'Enter how many shares.' : q > p.quantity ? `You hold ${p.quantity.toLocaleString('en-IN')} in ${p.account}.` : !(price > 0) ? 'Enter a price.' : null
  const r = wrong ? null : whatIfSold(positions, p, q, price, sellDay(Date.now()), cfg)
  const broker = cfg.charges.brokers.find(b => b.id === cfg.charges.broker)?.name
  return (
    <Sheet title={`What if I sell ${company(p.name)}?`} onClose={onClose}>
      <div className="pt-1 pb-3">
        {from.length > 1 && <div className="mb-3"><Choice label="From which account" value={p.account} options={from.map(x => ({ key: x.account, label: x.account }))} onPick={a => { setAccount(a); setQuantity(String(from.find(x => x.account === a)!.quantity)) }} /></div>}
        <div className="grid grid-cols-2 items-end gap-3">
          <label className="block"><span className="label">Shares, of {p.quantity.toLocaleString('en-IN')}</span><input className="field mt-1" type="number" inputMode="numeric" min={1} max={p.quantity} step={1} value={quantity} onChange={e => setQuantity(e.target.value)} /></label>
          <label className="block"><span className="label">Price, ₹</span><input className="field mt-1" type="number" inputMode="decimal" min={0} step="any" value={at} onChange={e => setAt(e.target.value)} /></label>
        </div>
        {r ? <Result r={r} /> : <p role="status" className="mt-4 text-small">{wrong}</p>}
        <p className="note mt-4">
          Nothing is sold or saved. An estimate, not tax advice: it uses {broker ?? 'your broker'}&rsquo;s charges for a delivery trade and your tax slab of {cfg.tax.slabPct}%, and takes the shares you have had longest in {p.account} first.
        </p>
      </div>
    </Sheet>
  )
}

function Result({ r: { now, wait, uncounted } }: { r: Selling }) {
  const kept = now.proceedsPaise - now.chargesPaise - (now.taxPaise ?? 0)
  const undated = now.sales.filter(s => s.group === 'undated')
  return (
    <>
      <div aria-live="polite">
        <p className="mt-4 text-say font-semibold">You keep about {money(kept)}{now.taxPaise === null && ' before tax'}</p>
        <p className="note mt-1">Sold on {dateOnly(dateMs(now.day))}, after charges{now.taxPaise !== null && ' and tax'}</p>
        <Facts items={[
          ['Sale value', money(now.proceedsPaise)], ['Paid for them', money(now.costPaise)],
          ['Charges to sell', money(now.chargesPaise)], [now.gainPaise < 0 ? 'Loss after charges' : 'Gain after charges', money(now.gainPaise), tone(now.gainPaise)],
        ]} />
        <p className="mt-3 text-small">{taxWords(now)}</p>
        {wait && (
          <div className="mt-3 notice">
            <p className="font-semibold">Wait until {dateOnly(dateMs(wait.outcome.day))} and pay about {money(wait.savedPaise)} less tax</p>
            <p className="mt-1">That is {wait.days} day{wait.days === 1 ? '' : 's'}, at the same price. A fall of about {((wait.savedPaise / now.proceedsPaise) * 100).toFixed(1)}% in the price would use up the saving.{wait.nextYear && ' It falls in the next tax year, so other sales in that year can change it.'}</p>
          </div>
        )}
      </div>
      {undated.map(s => <AskDate key={s.boughtBy} id={s.boughtBy!} question={`The tax depends on when you bought ${shares(s.quantity)} of these. When was that?`} />)}
      {uncounted > 0 && <p className="note mt-3">{uncounted === 1 ? 'One sale you made' : `${uncounted} sales you made`} this tax year cannot be counted, because a purchase or its date is missing. See Settings, Tax report.</p>}
    </>
  )
}

const HOW = { equityLong: 'long-term', otherLong: 'long-term', equityShort: 'short-term', slab: 'taxed as income', intraday: 'bought the same day, so taxed as income', undated: 'without a date', unmatched: 'without a purchase' }
function taxWords(o: Outcome): string {
  const by = new Map<string, number>()
  for (const s of o.sales) by.set(HOW[s.group], (by.get(HOW[s.group]) ?? 0) + s.quantity)
  const which = by.size === 1 ? `All ${[...by.keys()][0]}.` : `${[...by].map(([how, n]) => `${n.toLocaleString('en-IN')} ${how}`).join(', ')}.`
  const year = yearOf(o.day), until = `the tax year to March ${year + 1}`
  if (o.taxPaise === null) return `Tax not known. ${which}`
  if (o.taxPaise > 0) return `Tax: about ${money(o.taxPaise)} more for ${until}. ${which}`
  if (o.taxPaise < 0) return `Tax: about ${money(o.taxPaise)} less for ${until}, because this loss lowers the gains of your other sales. ${which}`
  const taxed = o.sales.reduce((n, s) => n + (s.gainPaise ?? 0), 0)
  return taxed < 0 ? `No tax. This loss has no gain to lower in ${until}, but it can lower the tax of later years if you file your return on time. ${which}` : `No extra tax for ${until}. ${which}`
}
