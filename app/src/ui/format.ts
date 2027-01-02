const inr = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const inr0 = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 })

export const price = (n: number | null | undefined) => (n === null || n === undefined || !Number.isFinite(n) ? '—' : inr.format(n))
export const rupees = (n: number) => `₹${inr0.format(Math.round(n))}`
/** With a real minus, and no sign on a zero. */
export const pct = (n: number, d = 2) => { const s = Math.abs(n).toFixed(d); return `${Number(s) === 0 ? '' : n > 0 ? '+' : '−'}${s}%` }
export const tone = (n: number) => (n > 0 ? 'text-ahead' : n < 0 ? 'text-behind' : 'text-quiet')

const inrShort = new Intl.NumberFormat('en-IN', { notation: 'compact', maximumFractionDigits: 1 })
/** 13.1L */
export const compact = (n: number) => inrShort.format(n)

/** What trades in a day: "₹62 lakh", "₹30.3 crore". */
export const perDay = (n: number) => (n < 1e7 ? `₹${Math.max(1, Math.round(n / 1e5))} lakh` : `₹${(n / 1e7).toFixed(n >= 1e9 ? 0 : 1)} crore`)

export function crore(n: number) {
  return `₹${(n / 1e7).toFixed(n >= 1e10 ? 0 : 1)} Cr`
}

export function dateTime(ms: number) {
  return new Date(ms).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })
}
export function dateOnly(ms: number) {
  return new Date(ms).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric' })
}
export function dayMonth(ms: number) {
  return new Date(ms).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short' })
}
export function timeOnly(ms: number) {
  return new Date(ms).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit' })
}
/** Thu 24 Dec */
export function dayLong(ms: number) {
  return new Date(ms).toLocaleDateString('en-GB', { timeZone: 'Asia/Kolkata', weekday: 'short', day: 'numeric', month: 'short' }).replace(',', '')
}
/** The date in India, `n` days ago (YYYY-MM-DD). */
export const daysAgo = (n: number) => new Date(Date.now() + 5.5 * 3600_000 - n * 86_400_000).toISOString().slice(0, 10)
/** Noon in India on a published date (YYYY-MM-DD), so it reads as that day anywhere. */
export const dateMs = (d: string) => Date.parse(`${d}T12:00:00+05:30`)
