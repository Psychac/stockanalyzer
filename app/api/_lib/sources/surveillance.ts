import { parseSurveillance } from '../data/surveillance.js'
import type { SurveillanceSource } from '../source.js'

export const surveillanceUrl = (d: string) => `https://nsearchives.nseindia.com/content/cm/REG1_IND${d.slice(8, 10)}${d.slice(5, 7)}${d.slice(2, 4)}.csv`

const source: SurveillanceSource = {
  id: 'surveillance', order: 25, label: 'NSE surveillance list (ASM, GSM, ESM)', kind: 'surveillance',
  fetch: (net, date) => net.fetchText(surveillanceUrl(date)),
  parse: raw => parseSurveillance(raw.text),
}
export default source
