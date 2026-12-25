import { useEffect, useMemo, useRef, useState } from 'react'
import type { Instrument } from '../../domain/types'
import { rankMatches } from '../../domain/search'
import { useCurrentEntry, useLogin } from '../../stores/connection'
import { useLive } from '../../stores/live'
import { loadSearchIndex, useMarket } from '../../stores/market'
import { openChart, openMarketStock, openFromProvider } from '../../stores/stocks'

type Hit = {
  id: string
  symbol: string
  name: string
  ex: 'NSE' | 'BSE'
  /** Where the price data comes from if you open it. */
  kind: 'live' | 'market' | 'provider'
  sector?: string
}

const KIND_LABEL: Record<Hit['kind'], string> = { live: 'Live', market: 'End-of-day', provider: 'On demand' }

/**
 * Global stock search across NSE and BSE. The market list (every liquid stock on both exchanges) is a small file, so searching
 * costs no price download. Opening a stock then loads that exchange's data once (about 6 MB, cached) unless it is already loaded,
 * or, for a stock only the connected live source lists, fetches just that stock.
 */
export function SearchBox() {
  const entry = useCurrentEntry()
  const session = useLogin(entry?.id ?? '').session
  const catalog = entry && (!entry.login || session) ? entry.catalog : undefined
  const index = useMarket(s => s.searchIndex)
  const liveSets = useLive(s => s.sets)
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
    for (const [id, symbol, name, , sector] of index ?? []) {
      if (out.has(id)) continue
      out.set(id, { id, symbol, name: name || symbol, ex: id.startsWith('BSE:') ? 'BSE' : 'NSE', kind: 'market', sector: sector || undefined })
    }
    for (const i of catalog && listed?.of === catalog ? listed.items : []) {
      if (!out.has(i.id)) out.set(i.id, { id: i.id, symbol: i.symbol, name: i.name, ex: i.exchange, kind: 'provider' })
    }
    return [...out.values()]
  }, [index, catalog, listed, liveSets])

  const hits = useMemo(() => (q.trim() ? rankMatches(all, q, h => h.symbol, h => h.name, 10) : []), [q, all])

  const pick = (h: Hit) => {
    setOpen(false)
    setQ('')
    if (h.kind === 'live') openChart(h.id)
    else if (h.kind === 'provider') void openFromProvider(h.id)
    else void openMarketStock(h.id)
  }

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setCursor(c => Math.min(c + 1, hits.length - 1)) }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setCursor(c => Math.max(c - 1, 0)) }
    else if (e.key === 'Enter' && hits[cursor]) { e.preventDefault(); pick(hits[cursor]) }
    else if (e.key === 'Escape') setOpen(false)
  }

  return (
    <div ref={box} className="relative w-full md:max-w-md">
      <div className="relative">
        <svg viewBox="0 0 24 24" fill="currentColor" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-mute">
          <path d="M10 2a8 8 0 1 0 4.9 14.3l5.4 5.4 1.4-1.4-5.4-5.4A8 8 0 0 0 10 2Zm0 2a6 6 0 1 1 0 12 6 6 0 0 1 0-12Z" />
        </svg>
        <input
          className="field !pl-9" type="search" inputMode="search" autoComplete="off" autoCapitalize="characters" spellCheck={false}
          placeholder="Search NSE and BSE stocks" aria-label="Search stocks"
          value={q} onFocus={() => setOpen(true)} onKeyDown={onKey}
          onChange={e => { setQ(e.target.value); setOpen(true); setCursor(0) }}
        />
      </div>
      {open && q.trim() && (
        <ul className="card absolute inset-x-0 top-full z-40 mt-1.5 max-h-96 overflow-y-auto !bg-panel p-1 shadow-2xl" role="listbox">
          {!index && <li className="px-3 py-2 text-xs text-mute">Loading the NSE and BSE stock list…</li>}
          {hits.map((h, i) => (
            <li key={h.id} role="option" aria-selected={i === cursor}>
              <button
                className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left ${i === cursor ? 'bg-panel2' : 'hover:bg-panel2/60'}`}
                onMouseEnter={() => setCursor(i)} onClick={() => pick(h)}
              >
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium">{h.symbol}</span>
                  <span className="block truncate text-xs text-mute">{h.name}{h.sector ? ` · ${h.sector}` : ''}</span>
                </span>
                <span className="flex shrink-0 flex-col items-end gap-1">
                  <span className={`chip !py-0 text-[10px] ${h.ex === 'BSE' ? 'text-warn' : 'text-accent'}`}>{h.ex}</span>
                  <span className="text-[10px] text-mute">{KIND_LABEL[h.kind]}</span>
                </span>
              </button>
            </li>
          ))}
          {demo && <li className="border-b border-line/60 px-3 py-2 text-[11px] text-warn">Demo data is on: the demo stocks have synthetic prices. Search results below are real stocks.</li>}
          {hits.length === 0 && index && <li className="px-3 py-3 text-xs text-mute">No match. Try a symbol or part of the company name.</li>}
          {!index && hits.length === 0 && <li className="px-3 py-2 text-[11px] text-mute">The NSE and BSE stock list could not be loaded yet.</li>}
        </ul>
      )}
    </div>
  )
}
