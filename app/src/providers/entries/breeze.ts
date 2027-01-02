import { BreezeClient } from '../breeze/client'
import { fetchHoldings } from '../breeze/holdings'
import { allTrades } from '../breeze/trades'
import { adoptRow, instrumentFromRow, loadMaster } from '../breeze/master'
import { BreezeProvider } from '../breeze/provider'
import { completeLoginFromUrl, defaultAppKey, type BreezeSession } from '../breeze/session'
import type { ProviderEntry } from '../entry'

const entry: ProviderEntry<BreezeSession> = {
  id: 'breeze', order: 20, label: 'ICICI Breeze', short: 'Breeze',
  pollMs: 4_000, // ticks arrive over a socket, so reading them is free
  create: s => new BreezeProvider(new BreezeClient(() => s), s),
  login: {
    defaults: () => ({ appKey: defaultAppKey() }),
    complete: async saved => {
      const session = await completeLoginFromUrl(saved.appKey ?? '')
      return session && { fields: { appKey: session.appKey }, session }
    },
  },
  // Breeze has its own codes for stocks, so each one has to be looked up in its list before use.
  instruments: async symbols => {
    const bySymbol = new Map((await loadMaster()).map(r => [r.symbol, r]))
    return symbols.flatMap(s => { const r = bySymbol.get(s); return r ? [adoptRow(r)] : [] })
  },
  catalog: async () => (await loadMaster()).map(instrumentFromRow),
  holdings: {
    account: 'ICICI Direct',
    fetch: s => fetchHoldings(s),
    trades: (s, onProgress) => allTrades(s, onProgress),
    byCode: async codes => new Map((await loadMaster()).filter(r => codes.includes(r.code)).map(r => [r.code, { instrumentId: `NSE:${r.symbol}`, name: r.name }])),
  },
  panel: () => import('../../ui/components/BreezePanel'),
}
export default entry
