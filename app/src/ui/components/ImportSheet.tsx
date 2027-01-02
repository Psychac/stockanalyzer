import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { Position } from '../../domain/holdings'
import { planImport, type BrokerRow, type ImportChange, type MatchedRow, type Stock } from '../../domain/importing'
import { saysSo, type Unread } from '../../domain/pasting'
import { company } from '../../domain/words'
import type { ProviderEntry } from '../../providers/entry'
import { useLogin } from '../../stores/connection'
import { accountNamed, applyImport, fetchFrom, fetchTradesFrom, historiesFrom, useHoldings } from '../../stores/holdings'
import { go } from '../../stores/nav'
import { errText } from '../../stores/problems'
import { dateMs, dateOnly, price, rupees } from '../format'
import { SearchBox } from './SearchBox'
import { Sheet } from './Sheet'

type Row = BrokerRow & { stock: Stock | null }
const TITLES: Record<ImportChange['kind'], string> = { new: 'New', changed: 'Changed', dated: 'Purchase dates and prices', past: 'Sold already, for the tax report', gone: 'No longer there, will be removed', same: 'Same as before' }
const day = (d: string) => dateOnly(dateMs(d))
const shares = (n: number) => `${n.toLocaleString('en-IN')} share${n === 1 ? '' : 's'}`

/** Bring in what a broker says you hold: get it, look at what would change, then save it. Nothing is saved before that. */
export function ImportSheet({ from, onClose }: { from: ProviderEntry; onClose: () => void }) {
  const { account } = from.holdings!
  const session = useLogin(from.id).session
  const loggedIn = !!session && session.expiresAt > Date.now()
  const [rows, setRows] = useState<Row[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  /** Past trades. `none`: the broker does not tell, or you did not wait for them. */
  const [trades, setTrades] = useState<Awaited<ReturnType<typeof fetchTradesFrom>> | 'none' | null>(from.holdings!.trades ? null : 'none')
  const [tradesError, setTradesError] = useState<string | null>(null)
  const [back, setBack] = useState<string | null>(null)
  const waiting = useRef(true)

  useEffect(() => {
    if (!loggedIn) return
    let gone = false
    fetchFrom(from).then(r => { if (!gone) setRows(r) }, e => { if (!gone) setError(errText(e)) })
    waiting.current = true
    if (from.holdings!.trades) fetchTradesFrom(from, (to, n) => {
      if (gone || !waiting.current) throw new Error('Not needed any more')
      setBack(`Back to ${day(to)}, ${n.toLocaleString('en-IN')} trade${n === 1 ? '' : 's'} so far.`)
    }).then(t => { if (!gone && waiting.current) setTrades(t) }, e => { if (!gone && waiting.current) { setTradesError(errText(e)); setTrades('none') } })
    return () => { gone = true }
  }, [from, loggedIn])
  const histories = useMemo(() => (rows && trades && trades !== 'none' ? historiesFrom(trades, rows, from) : undefined), [rows, trades, from])

  if (!loggedIn) return (
    <Sheet title={`From ${account}`} onClose={onClose}>
      <p className="py-2">Log in to {from.label} first. Its login lasts for the day.</p>
      <div className="pb-3"><button className="btn btn-primary" onClick={() => { onClose(); go('more', 'source') }}>Go to the login</button></div>
    </Sheet>
  )
  if (!rows) return <Sheet title={`From ${account}`} onClose={onClose}><p role="status" className={`py-3 ${error ? 'text-down' : 'text-mute'}`}>{error ?? 'Getting your holdings…'}</p></Sheet>
  // An empty answer is more likely a fault than an emptied account, so it never offers to remove everything.
  if (!rows.length) return <Sheet title={`From ${account}`} onClose={onClose}><p className="py-3">There are no shares to import, so nothing was changed.</p></Sheet>
  if (!trades) return (
    <Sheet title={`From ${account}`} onClose={onClose}>
      <div className="space-y-3 pt-1 pb-3">
        <p>Reading what you bought and sold, for the purchase dates. This takes about two minutes.</p>
        <p role="status" className="note">{back ?? 'Starting…'}</p>
        <button className="btn" onClick={() => { waiting.current = false; setTrades('none') }}>Go on without dates</button>
      </div>
    </Sheet>
  )
  return (
    <ImportReview title={`From ${account}`} account={account} source={from.id} noPrice={`${from.short} did not give it`} rows={rows} setRows={setRows} histories={histories} onClose={onClose}>
      Shares bought in the last day or two may not be in it yet.{tradesError && ` Your past trades could not be read, so dates are missing: ${tradesError}`}{trades !== 'none' && trades.note && ` ${trades.note}`}
    </ImportReview>
  )
}

interface ReviewProps {
  title: string
  account: string
  /** What marks its entries. */
  source: string
  /** Why an average price is asked for. */
  noPrice: string
  rows: Row[]
  setRows: (rows: Row[]) => void
  /** The stocks as the broker's trades have them. */
  histories?: Map<string, Position>
  /** Lines of a list that could not be read. Given, the list may be only a part of the account. */
  unread?: Unread[]
  onClose: () => void
  onSaved?: () => void
  children?: ReactNode
}
/** What would change, to look at before it is saved. */
export function ImportReview({ title, account, source, noPrice, rows, setRows, histories, unread, onClose, onSaved = onClose, children }: ReviewProps) {
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  /** Average prices typed in for stocks that came without one, in rupees. */
  const [typed, setTyped] = useState<Record<string, string>>({})
  const [picking, setPicking] = useState<number | null>(null)
  /** Whether the list is the whole account, so that what is missing from it goes. */
  const [whole, setWhole] = useState(!unread)
  const positions = useHoldings(s => s.positions)

  if (picking !== null) return (
    <Sheet key="pick" title={`Which stock is ${rows[picking].code}?`} onClose={() => setPicking(null)}>
      <div className="min-h-[60dvh] pt-2 pb-3"><SearchBox autoFocus onPick={s => { setRows(rows.map((r, i) => (i === picking ? { ...r, stock: { instrumentId: s.id, name: s.name } } : r))); setPicking(null) }} /></div>
    </Sheet>
  )

  const matched = rows.flatMap(({ stock, ...r }): MatchedRow[] => (stock ? [{ ...r, ...stock }] : []))
  const unknown = rows.map((r, i) => ({ ...r, i })).filter(r => !r.stock)
  const plan = planImport(matched, positions.filter(p => p.account === accountNamed(account)), source, histories)
    .map(c => (c.amountPaise === null && typed[c.instrumentId] ? { ...c, amountPaise: Math.round(Number(typed[c.instrumentId]) * 100 * c.quantity) } : c))
  const work = plan.filter(c => c.kind !== 'same' && (whole || c.kind !== 'gone'))
  const others = plan.filter(c => c.kind === 'gone').length
  // While a stock is not recognised, one that seems to be gone may be that very stock.
  const undated = histories ? plan.filter(c => c.quantity > 0 && !c.history && !c.old.some(e => e.date)).length : 0
  const doubtful = (unknown.length > 0 || !!unread?.length) && work.some(c => c.kind === 'gone')
  const ready = work.length > 0 && !doubtful && work.every(c => c.amountPaise !== null)

  async function save() {
    setBusy(true)
    setError(null)
    try { await applyImport(account, source, work); return onSaved() } catch (e) { setError(errText(e)) }
    setBusy(false)
  }
  return (
    <Sheet title={title} onClose={onClose}>
      <form className="space-y-3 pt-1 pb-3" onSubmit={e => { e.preventDefault(); void save() }}>
        <p className="note">{shares(rows.reduce((n, r) => n + r.quantity, 0))} in {rows.length} stock{rows.length === 1 ? '' : 's'}. {children}</p>
        {!!unread?.length && (
          <section className="rounded-xl bg-hint p-3 text-sm">
            <h3 className="font-semibold">{unread.length === 1 ? 'One line' : `${unread.length} lines`} not read</h3>
            <ul>{unread.map((u, i) => <li key={i} className="py-1"><span className="block truncate font-medium">{u.line}</span>{u.why}</li>)}</ul>
          </section>
        )}
        {unknown.length > 0 && (
          <section className="rounded-xl bg-hint p-3 text-sm">
            <h3 className="font-semibold">Not recognised</h3>
            <p>Choose the stock, or leave it out.{doubtful && ' Others are to be removed, which may be the same stocks, so settle these first.'}</p>
            <ul>{unknown.map(r => <li key={r.i} className="flex min-h-11 items-center justify-between gap-3"><span className="min-w-0 py-1">{r.code}{r.isin && `, ${r.isin}`}: {shares(r.quantity)}</span><span className="flex shrink-0 gap-3"><button type="button" className="btn-text" onClick={() => setPicking(r.i)}>Choose</button><button type="button" className="btn-text" onClick={() => setRows(rows.filter((_, i) => i !== r.i))}>Leave out</button></span></li>)}</ul>
          </section>
        )}
        {undated > 0 && <p className="note">{undated === 1 ? 'One stock gets' : `${undated} stocks get`} no dates, because your trades do not lead to exactly the shares you have, or not to their cost. They may come from an IPO or another broker. You can add the date in Portfolio.</p>}
        {(['new', 'changed', 'dated', 'past', 'gone', 'same'] as const).map(kind => {
          const list = plan.filter(c => c.kind === kind && (whole || kind !== 'gone'))
          return list.length > 0 && (
            <section key={kind}>
              <h3 className="font-semibold">{TITLES[kind]}</h3>
              <ul className="divide-y divide-line">
                {list.map(c => {
                  const asks = kind !== 'same' && !c.history && matched.some(r => r.instrumentId === c.instrumentId && r.averagePaise === null)
                  const lines = matched.filter(r => r.instrumentId === c.instrumentId)
                  return (
                    <li key={c.instrumentId} className="py-2">
                      <div className="flex items-baseline justify-between gap-3"><span className="min-w-0 truncate">{company(c.name)}</span><span className="shrink-0 text-sm">{kind === 'changed' && c.was !== c.quantity ? `${c.was.toLocaleString('en-IN')} to ${c.quantity.toLocaleString('en-IN')}` : (c.quantity || c.was || '').toLocaleString('en-IN')}</span></div>
                      {asks ? (
                        <label className="mt-1 block"><span className="label">Average price, ₹. {noPrice}</span><input className="field mt-1" type="number" inputMode="decimal" min={0} max={1e6} step="any" required value={typed[c.instrumentId] ?? ''} onChange={e => setTyped({ ...typed, [c.instrumentId]: e.target.value })} /></label>
                      ) : kind !== 'gone' && kind !== 'same' && c.quantity > 0 && <p className="note">₹{price(c.amountPaise! / 100 / c.quantity)} on average, {rupees(c.amountPaise! / 100)} in all</p>}
                      {c.history && kind !== 'same' && <History of={c.history} says={lines.length === 1 ? lines[0].averagePaise : null} by={title.replace('From ', '')} />}
                      {unread && (lines.length > 1 || lines.some(r => !saysSo(r.code, c))) && <p className="note">You wrote {lines.map(r => r.code).join(' and ')}{lines.length > 1 && ', added together'}</p>}
                      {(kind === 'changed' || kind === 'dated' || kind === 'past') && c.old.some(e => e.source !== source || e.date) && <p className="text-[13px] text-warn">Replaces {c.old.length === 1 ? 'your entry' : `your ${c.old.length} entries`}, with {c.old.length === 1 ? 'its date' : 'their dates'}.{!c.history && c.old.some(e => e.side === 'sell') && ' The sales among them leave the tax report.'}</p>}
                      {kind === 'changed' && !c.history && c.quantity > c.was && c.old.some(e => e.side === 'sell') && <p className="text-[13px] text-warn">To keep those sales, close this and enter the {(c.quantity - c.was).toLocaleString('en-IN')} you bought since then first.</p>}
                      {c.kind !== 'same' && !c.history && c.quantity < c.was && <p className="text-[13px] text-warn">If you sold {c.was - c.quantity === 1 ? 'one' : (c.was - c.quantity).toLocaleString('en-IN')}, close this and enter the sale first: then it counts in the tax report, and your dates are kept.</p>}
                    </li>
                  )
                })}
              </ul>
            </section>
          )
        })}
        {unread && others > 0 && (
          <div>
            <label className="flex min-h-11 items-center gap-3"><input type="checkbox" className="size-5 shrink-0" checked={whole} onChange={e => setWhole(e.target.checked)} /><span>This list is everything in {accountNamed(account)}</span></label>
            <p className="note">{whole ? doubtful ? 'First settle the lines and stocks above: one of them may be a stock that would be removed.' : 'What is not in the list will be removed.' : `${others === 1 ? 'One other stock' : `${others} other stocks`} in this account will stay as ${others === 1 ? 'it is' : 'they are'}.`}</p>
          </div>
        )}
        {error && <p role="status" className="text-sm text-down">Not saved: {error}</p>}
        {work.length ? <button type="submit" className="btn btn-primary" disabled={busy || !ready}>{busy ? 'Saving…' : 'Save these changes'}</button> : (
          <>
            <p className="font-semibold">Nothing has changed.</p>
            {!unread?.length && !unknown.length && !others && <button type="submit" className="btn btn-primary" disabled={busy}>{accountNamed(account)} is up to date</button>}
          </>
        )}
      </form>
    </Sheet>
  )
}

/** The trades behind a stock, to compare with the broker's own list. */
function History({ of: p, says, by }: { of: Position; /** The broker's own average, in paise. */ says: number | null; by: string }) {
  const list = [...p.entries].reverse().filter(e => e.side !== 'split' || e.costPct || e.quantity !== e.per)
  const count = (side: string, one: string) => { const n = list.filter(e => e.side === side && e.amountPaise > 0).length; return n ? `${n} ${one}${n === 1 ? '' : 's'}` : '' }
  const average = p.quantity ? p.costPaise / p.quantity : null
  return (
    <>
      <details>
        <summary className="flex min-h-11 cursor-pointer items-center text-sm font-medium">{[count('buy', 'purchase'), count('sell', 'sale')].filter(Boolean).join(' and ')}, the first on {day(list[0].date!)}</summary>
        <ul className="space-y-1 pb-1 text-[13px] text-mute">
          {list.map(e => (
            <li key={e.id} className="flex justify-between gap-3">
              <span>{day(e.date!)}</span>
              <span className="text-right">{e.costPct ? `Demerger, ${e.costPct}% of the cost stays` : e.side === 'split' ? `Split, ${e.quantity} for every ${e.per}` : !e.amountPaise ? `${e.quantity.toLocaleString('en-IN')} bonus shares` : `${e.side === 'sell' ? 'Sold' : 'Bought'} ${e.quantity.toLocaleString('en-IN')} at ₹${price(e.amountPaise / 100 / e.quantity)}${e.chargesPaise ? `, charges ₹${price(e.chargesPaise / 100)}` : ''}`}</span>
            </li>
          ))}
        </ul>
      </details>
      {average !== null && says !== null && Math.abs(says / average - 1) > 0.02 && <p className="note">{by} shows ₹{price(says / 100)} on average. It may count sales, charges or a demerger differently.</p>}
    </>
  )
}
