import { Fragment, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { init } from '../stores/app'
import { LISTS, go, stockOf, useNav, type List } from '../stores/nav'
import { useStocks } from '../stores/stocks'
import { useLive } from '../stores/live'
import { DataLine, FeedBanner } from './components/bits'
import { Icon } from './components/icon'
import { ActionSlot } from './components/page'
import { SearchBox } from './components/SearchBox'
import { TodoBar } from './components/TodoBar'
import { useWatchRows, useWide } from './hooks'
import { BacktestPage } from './pages/Backtest'
import { FUNDS, FundsPage } from './pages/Funds'
import { MarketPage } from './pages/Market'
import { MetalsPage } from './pages/Metals'
import { FIGURES, MinePage } from './pages/Mine'
import { FiguresPage } from './pages/Figures'
import { SCANS, ScansPage } from './pages/Scans'
import { SettingsPage } from './pages/Settings'
import { StockPage } from './pages/Stock'
import { StrategiesPage } from './pages/Strategies'
import { TradesPage } from './pages/Trades'
import { WatchingPage } from './pages/Watching'

const PAGES: Record<List, { name: string; page: ReactNode; /** By the second part of the address. */ under: Record<string, ReactNode> }> = {
  mine: { name: 'Mine', page: <MinePage />, under: { trades: <TradesPage account="real" />, metals: <MetalsPage />, [FIGURES]: <FiguresPage /> } },
  watching: { name: 'Watching', page: <WatchingPage />, under: {} },
  market: { name: 'Market', page: <MarketPage />, under: { [SCANS]: <ScansPage />, [FUNDS]: <FundsPage /> } },
  strategies: { name: 'Strategies', page: <StrategiesPage />, under: { test: <BacktestPage />, paper: <TradesPage account="paper" /> } },
}

/** Coming back lands where you left off, and so does a list. Anywhere else starts at the top. */
function useScroll(page: string, depth: number, isList: boolean) {
  const seen = useRef({ page, depth, at: new Map<string, number>() })
  useEffect(() => {
    const save = () => { seen.current.at.set(seen.current.page, window.scrollY) }
    window.addEventListener('scroll', save, { passive: true })
    return () => window.removeEventListener('scroll', save)
  }, [])
  useLayoutEffect(() => {
    const s = seen.current
    const top = isList || depth < s.depth ? s.at.get(page) ?? 0 : 0
    s.page = page
    s.depth = depth
    window.scrollTo(0, top)
  }, [page, depth, isList])
}

export function App() {
  const { route, sub, depth, list } = useNav()
  const wide = useWide()
  const [searching, setSearching] = useState(false)
  useEffect(() => { void init() }, [])

  const under = route === 'stock' || route === 'settings' ? undefined : sub ? PAGES[route].under[sub] : undefined
  const isList = route === list && !under
  useScroll(`${route}/${sub ?? ''}`, depth, isList)
  const stock = route === 'stock' && sub ? stockOf(sub) : null
  const [slot, setSlot] = useState<HTMLElement | null>(null)
  const tap = (l: List) => {
    setSearching(false)
    if (isList && l === list && !searching) { window.scrollTo(0, 0); document.getElementById(SIDE)?.scrollTo(0, 0) } else go(l)
  }
  const tab = (l: List) => <span className={`border-b-2 py-1 ${l === list ? 'border-ink' : 'border-transparent'}`}>{PAGES[l].name}</span>
  const settings = <button className="icon-btn" aria-label="Settings" onClick={() => go('settings')}><Icon name="config" /></button>

  if (wide) {
    return (
      <div className="mx-auto max-w-[1480px] px-6">
        <header className="flex items-center gap-1.5 py-2.5">
          <span className="mr-4 flex items-center gap-2 text-say font-semibold"><img src="icon.svg" alt="" className="size-7 rounded-xl" />Advofin</span>
          <nav aria-label="Main" className="flex gap-1">
            {LISTS.map(l => <button key={l} aria-current={l === list ? 'page' : undefined} onClick={() => tap(l)} className={`min-h-11 px-3 text-small ${l === list ? 'font-semibold' : 'text-quiet'}`}>{tab(l)}</button>)}
          </nav>
          <span className="ml-auto pr-3"><DataLine /></span>
          <div className="w-80 xl:w-[420px]"><SearchBox /></div>
          {settings}
        </header>
        <main className="pt-2 pb-8">
          <FeedBanner />
          {stock || isList ? <SideBySide key={list} list={list} id={stock?.id ?? null} full={stock?.full} /> : <Fragment key={`${route}/${sub ?? ''}`}>{under ?? <SettingsPage sub={sub} />}</Fragment>}
        </main>
      </div>
    )
  }
  return (
    <div className="flex min-h-full flex-col">
      <div className="flex flex-1 flex-col" inert={searching}>
        {isList && <header className={`flex min-h-12 items-center gap-3 pt-2 pr-2 pl-5 ${list === 'mine' ? 'bg-chart' : ''}`}><span className="font-semibold">{PAGES[list].name}</span><span className="min-w-0 flex-1"><DataLine /></span>{list === 'mine' && settings}</header>}
        <main className={`flex-1 px-5 pt-2 ${isList || stock ? 'pb-44' : 'pb-24'}`}><FeedBanner /><Fragment key={`${route}/${sub ?? ''}`}>{stock ? <ActionSlot value={slot}><StockPage id={stock.id} full={stock.full} /></ActionSlot> : isList ? PAGES[list].page : under ?? <SettingsPage sub={sub} />}</Fragment></main>
      </div>
      {/* Over the page, so that closing it leaves you where you were. */}
      {searching && <div className="fixed inset-0 z-20 overflow-y-auto bg-page px-5 pt-2"><SearchBox autoFocus onDone={() => setSearching(false)} /></div>}
      <div className="safe-b fixed inset-x-0 bottom-0 z-30 bg-page px-3 pt-1">
        {isList && !searching && <TodoBar />}
        <div ref={setSlot} hidden={searching} />
        {/* The widths follow the words, so that the space between them is even. */}
        <nav aria-label="Main" className="flex flex-wrap items-center gap-x-1">
          {LISTS.map(l => <button key={l} aria-current={l === list ? 'page' : undefined} onClick={() => tap(l)} style={{ flexGrow: PAGES[l].name.length + 3 }} className={`min-h-13 text-small ${l === list ? 'font-semibold' : 'text-quiet'}`}>{tab(l)}</button>)}
          <button className="icon-btn" aria-label="Search" aria-expanded={searching} onClick={() => setSearching(!searching)}><Icon name={searching ? 'close' : 'search'} /></button>
        </nav>
      </div>
    </div>
  )
}

const SIDE = 'list'
/** Where each list was left. Outside the screen, so it survives a visit to another list. */
const left = new Map<List, number>()
/** Desktop: the list keeps its place on the left while the stock on the right changes. */
function SideBySide({ list, id, full }: { list: List; id: string | null; full?: boolean }) {
  const opened = useStocks(s => s.chartSymbol)
  const ready = useLive(s => s.marketStatus === 'ready')
  const first = useWatchRows().find(r => r.set)?.item.instrumentId
  const shown = id ?? opened ?? first
  const side = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => { side.current?.scrollTo(0, left.get(list) ?? 0) }, [list])
  return (
    <div className="grid grid-cols-[370px_1fr] items-start gap-6">
      <div className="sticky top-0 flex max-h-dvh flex-col gap-3">
        <TodoBar />
        <div id={SIDE} ref={side} onScroll={e => left.set(list, e.currentTarget.scrollTop)} className="no-bar min-h-0 overflow-x-hidden overflow-y-auto pb-6">{PAGES[list].page}</div>
      </div>
      <div className="min-w-0">{shown ? <StockPage id={shown} full={full} /> : ready && <p className="grid h-96 place-items-center text-quiet">Choose a stock or an index to see it here.</p>}</div>
    </div>
  )
}
