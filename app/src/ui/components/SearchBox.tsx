import { useEffect, useMemo, useRef, useState } from 'react'
import { marks } from '../../domain/board'
import type { Instrument } from '../../domain/types'
import { isListedFund } from '../../domain/isFund'
import { rankMatches } from '../../domain/search'
import { useCurrentEntry, useLogin } from '../../stores/connection'
import { useLive } from '../../stores/live'
import { loadSearchIndex, useMarket } from '../../stores/market'
import { company } from '../../domain/words'
import { Icon } from './icon'
import { openChart, openIndex, openMarketStock, openFromProvider } from '../../stores/stocks'

type Hit = {
  id: string
  symbol: string
  name: string
  ex: 'NSE' | 'BSE'
  /** Where the price data comes from if you open it. */
  kind: 'live' | 'market' | 'provider' | 'index'
  sector?: string
  board?: Instrument['board']
  fund?: boolean
}

const KIND_LABEL: Record<Hit['kind'], string> = { live: 'Live', market: 'End-of-day', provider: 'On demand', index: 'Index' }

/**
 * Global stock search across NSE and BSE. The market list (every liquid stock on both exchanges) is a small file, so searching
 * costs no price download. Opening a stock then loads that exchange's data once (about 6 MB, cached) unless it is already loaded,
 * or, for a stock only the connected live source lists, fetches just that stock.
 */
export function SearchBox({ autoFocus, onDone, onPick }: { autoFocus?: boolean; onDone?: () => void; /** Hands over the stock instead of opening it. */ onPick?: (stock: { id: string; name: string }) => void }) {
  const entry = useCurrentEntry()
  const session = useLogin(entry?.id ?? '').session
  const catalog = entry && (!entry.login || session) ? entry.catalog : undefined
  const index = useMarket(s => s.searchIndex)
  const liveSets = useLive(s => s.sets)
  const indices = useMarket(s => s.indexHistory)
  const demo = !!entry?.synthetic
  const [q, setQ] = useState('')
  const [open, setOpen] = useState(false)
  const [cursor, setCursor] = useState(0)
  const [listed, setListed] = useState<{ of: typeof catalog; items: Instrument[] } | null>(null)
  const box = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    void loadSearchIndex()
    // A live source's own list also covers illiquid names the market list leaves out.
    if (catalog && listed?.of !== catalog) catalog().then(items => setListed({ of: catalog, items }), () => setListed({ of: catalog, items: [] }))
  }, [open, catalog, listed])

  useEffect(() => {
    const away = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false) }
    document.addEventListener('mousedown', away)
    return () => document.removeEventListener('mousedown', away)
  }, [])

  const all = useMemo<Hit[]>(() => {
    const out = new Map<string, Hit>()
    // Stocks already loaded from the live source (or the demo) open straight away.
    for (const s of liveSets.values()) out.set(s.instrument.id, { id: s.instrument.id, symbol: s.instrument.symbol, name: s.instrument.name, ex: s.instrument.exchange, kind: 'live', sector: s.instrument.sector })
    for (const [id, symbol, name, isin, sector, board] of index ?? []) {
      const fund = isListedFund({ sym: symbol, name, isin: isin || undefined })
      const loaded = out.get(id)
      if (loaded) { if (!demo) { loaded.board = board; loaded.fund = fund } continue }
      out.set(id, { id, symbol, name: name || symbol, ex: id.startsWith('BSE:') ? 'BSE' : 'NSE', kind: 'market', sector: sector || undefined, board, fund })
    }
    for (const i of catalog && listed?.of === catalog ? listed.items : []) {
      if (!out.has(i.id)) out.set(i.id, { id: i.id, symbol: i.symbol, name: i.name, ex: i.exchange, kind: 'provider' })
    }
    // An index can be followed but not bought.
    if (!onPick) for (const [id, { name }] of indices) out.set(id, { id, symbol: id.slice(4), name, ex: id.startsWith('BSE:') ? 'BSE' : 'NSE', kind: 'index' })
    return [...out.values()]
  }, [index, catalog, listed, liveSets, demo, indices, onPick])

  const hits = useMemo(() => (q.trim() ? rankMatches(all, q, h => (h.kind === 'index' ? h.name : h.symbol), h => h.name, 10) : []), [q, all])

  const pick = (h: Hit) => {
    onDone?.()
    setOpen(false)
    setQ('')
    if (onPick) return onPick({ id: h.id, name: h.name })
    if (h.kind === 'index') openIndex(h.id)
    else if (h.kind === 'live') openChart(h.id)
    else if (h.kind === 'provider') void openFromProvider(h.id)
    else void openMarketStock(h.id)
  }

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setCursor(c => Math.min(c + 1, hits.length - 1)) }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setCursor(c => Math.max(c - 1, 0)) }
    else if (e.key === 'Enter' && hits[cursor]) { e.preventDefault(); pick(hits[cursor]) }
    else if (e.key === 'Escape') { setOpen(false); onDone?.() }
  }

  return (
    <div ref={box} className="relative">
      <div className="flex items-center">
        <div className="relative min-w-0 flex-1">
          <Icon name="search" className="pointer-events-none absolute top-1/2 left-3.5 size-[18px] -translate-y-1/2 text-quiet" />
          <input
            className="field !rounded-xl !pl-10" type="search" inputMode="search" autoComplete="off" autoCapitalize="characters" spellCheck={false}
            placeholder={onPick ? 'Search NSE and BSE stocks' : 'Search stocks, ETFs and indices'} aria-label="Search stocks" autoFocus={autoFocus}
            value={q} onFocus={() => setOpen(true)} onKeyDown={onKey}
            onChange={e => { setQ(e.target.value); setOpen(true); setCursor(0) }}
          />
        </div>
        {onDone && <button className="icon-btn -mr-2.5" aria-label="Close search" onClick={onDone}><Icon name="close" /></button>}
      </div>
      {open && q.trim() && (
        <div className={onPick ? 'mt-2' : onDone ? 'mt-2 pb-28' : 'absolute inset-x-0 top-full z-40 mt-1.5 max-h-[70vh] overflow-y-auto rounded-xl border-2 border-yard bg-page p-1.5'}>
          {demo && !onPick && <p className="px-3 py-2 text-small text-ink">Demo is on: its stocks have made-up prices. The others are real.</p>}
          <ul role="listbox" aria-label="Stocks">
            {hits.map((h, i) => (
              <li key={h.id} role="option" aria-selected={i === cursor}>
                <button className={`flex min-h-14 w-full items-center gap-3 rounded-xl px-3 py-2 text-left ${i === cursor ? 'bg-soft' : ''}`} onMouseEnter={() => setCursor(i)} onClick={() => pick(h)}>
                  <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{company(h.name)}</span><span className="block truncate text-small text-quiet">{h.symbol}{h.sector ? `, ${h.sector}` : ''}{marks('', h.board, h.fund)}</span></span>
                  <span className="shrink-0 text-right text-small text-quiet">{h.ex}<span className="block">{onPick ? '' : demo && h.kind === 'live' ? 'Demo' : KIND_LABEL[h.kind]}</span></span>
                </button>
              </li>
            ))}
          </ul>
          {!hits.length && <p className="px-3 py-3 text-quiet">{index ? 'No match. Try a symbol or part of the company name.' : 'Loading the list of NSE and BSE stocks…'}</p>}
        </div>
      )}
    </div>
  )
}
