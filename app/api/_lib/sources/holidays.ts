import type { Holiday } from '../../../src/domain/calendar.js'
import { nseDate } from '../data/parse.js'
import type { HolidaySource } from '../source.js'

const URL = 'https://www.nseindia.com/api/holiday-master?type=trading'

const source: HolidaySource = {
  id: 'holidays', order: 50, label: 'NSE holiday list', kind: 'holidays',
  fetch: net => net.fetchJson(URL),
  parse({ status, json }) {
    if (status !== 200) throw new Error(`HTTP ${status}`)
    // CM is the market for shares; the others are for bonds, currencies and so on.
    const rows = (json as { CM?: { tradingDate?: string; description?: string }[] } | null)?.CM
    if (!Array.isArray(rows) || !rows.length) throw new Error('no holidays for shares in the answer')
    return rows.map((r): Holiday => {
      const date = nseDate(r?.tradingDate ?? '')
      if (!date) throw new Error(`"${r?.tradingDate}" is not a date`)
      return { date, name: (r.description ?? '').replace(/\*/g, '').trim() || 'Holiday' }
    })
  },
}
export default source
