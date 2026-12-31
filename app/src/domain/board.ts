/**
 * How a stock is allowed to trade. `S`: on the SME platform, in fixed lots. `T`: trade-for-trade, where every buy must be taken
 * into delivery. `ST`: both. Ordinary main-board stocks have none. Shared by the app and the server.
 */
export type Board = 'S' | 'T' | 'ST'

export const isSme = (b: Board | undefined) => b === 'S' || b === 'ST'
export const isT2t = (b: Board | undefined) => b === 'T' || b === 'ST'

/** Short marks for a list, e.g. " · BSE · SME". NSE is the usual case and is not named. */
export const marks = (id: string, b?: Board, fund?: boolean) => [fund && 'ETF', id.startsWith('BSE:') && 'BSE', isSme(b) && 'SME', isT2t(b) && 'T2T'].filter(Boolean).map(m => ` · ${m}`).join('')

/** What the marks mean for someone about to buy. `lot` is the number of shares in one lot, when known. */
export function boardWords(b: Board | undefined, lot?: number): string[] {
  return [
    ...(isSme(b) ? [`SME stock: it trades only in fixed lots${lot ? ` of ${lot.toLocaleString('en-IN')} shares` : '. The lot size is not known here, so check it with your broker'}. There can be few buyers when you want to sell.`] : []),
    ...(isT2t(b) ? ['Trade-for-trade (T2T): you must take delivery of what you buy, so you cannot sell it the same day.'] : []),
  ]
}
