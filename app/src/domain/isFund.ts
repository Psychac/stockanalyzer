/** Funds that trade like shares (ETFs) have an ISIN that starts with INF, companies INE. Without one, only the name can tell. */
export const isFund = (s: { isin?: string; name: string }) => (s.isin ? s.isin.startsWith('INF') : /\b(etf|bees)\b/i.test(s.name))
/** The same for a stock of the market data, whose name can be only its symbol, such as NIFTYBEES. */
export const isListedFund = (s: { isin?: string; name?: string; sym: string }) => isFund({ isin: s.isin, name: s.name ?? '' }) || (!s.isin && /(etf|bees)$/i.test(s.sym))
