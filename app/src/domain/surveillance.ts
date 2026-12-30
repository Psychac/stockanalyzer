/**
 * Stocks an exchange keeps under surveillance: ASM and GSM, and ESM for very small companies. The list is NSE's. A BSE listing
 * gets the status of the same company on NSE, by ISIN; one that is only on BSE is not on the list, so its status is not known.
 * Shared by the app and the server.
 */
export interface Surveillance {
  /** The day the list is for. */
  date: string
  /** NSE symbol -> codes, '' when the stock is clear. */
  nse: Record<string, string>
  /** The same by ISIN, for BSE. */
  isin: Record<string, string>
}

/** Codes such as `L1` or `S1 E2`: the list and the stage. '' is clear, null is not known. */
export type Watch = string | null

const LISTS: Record<string, { mark: string; name: string }> = {
  L: { mark: 'ASM', name: 'long-term additional surveillance (ASM)' },
  S: { mark: 'ASM', name: 'short-term additional surveillance (ASM)' },
  G: { mark: 'GSM', name: 'graded surveillance (GSM)' },
  E: { mark: 'ESM', name: 'enhanced surveillance for very small companies (ESM)' },
}

export function watchOf(list: Surveillance, id: string, isin?: string): Watch {
  const [ex, key] = id.split(':')
  return (ex === 'NSE' ? list.nse[key] : isin ? list.isin[isin] : undefined) ?? null
}

/** "ASM", or "ASM, ESM". */
export const watchNames = (w: string) => [...new Set(w.split(' ').map(c => LISTS[c[0]].mark))].join(', ')

/** Short mark for a list of stocks. */
export const watchMark = (w: Watch | undefined) => (w ? ` · ${watchNames(w)}` : '')

/** What it means for someone about to buy. `day` is the day of the list, in words. Null when there is nothing to say. */
export function watchWords(w: Watch, day: string): string | null {
  if (w === '') return null
  if (w === null) return `Not on NSE's surveillance list of ${day}, so it is not known whether an exchange is watching this stock. Check with your broker before you buy.`
  const lists = w.split(' ').map(c => `${LISTS[c[0]].name}, stage ${c.slice(1)}`).join(', and ')
  return `Under ${lists}, on the list of ${day}. Exchanges do this to protect buyers, for example after unusual price moves. You may have to pay the full amount up front, and the daily price limits can be tighter, which makes selling harder.`
}
