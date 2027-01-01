import type { History, Stock } from '../../api/_lib/data/history'

/**
 * A history as it is kept on this device. As plain lists, the browser has to rebuild millions of numbers one by one to read it,
 * and the page stands still meanwhile. Here each kind of number is one block, stock after stock, which is copied whole; a stock's
 * own lists are made when they are first asked for.
 */
const PRICES = ['o', 'h', 'l', 'c'] as const
type Info = Omit<Stock, 'o' | 'h' | 'l' | 'c' | 'v' | 'd'>
type Block = Int32Array<ArrayBuffer> | Float64Array<ArrayBuffer>
export interface Packed {
  dates: string[]
  infos: Info[]
  /** Open, high, low and close in paise, 0 without a trade. */
  prices: Record<(typeof PRICES)[number], Block>
  volume: Float64Array<ArrayBuffer>
  /** Delivery in percent, -1 when not known. */
  delivery: Int8Array<ArrayBuffer>
  /** Which stocks have delivery figures at all. */
  delivered: boolean[]
}

const MAX_INT = 2 ** 31 - 1

export function pack(h: History): Packed {
  const stocks = Object.values(h.stocks), n = h.dates.length
  const block = (k: (typeof PRICES)[number]): Block => {
    // Above ₹2.1 crore a share the small numbers would overflow without a word.
    const out = stocks.some(s => s[k].some(x => x > MAX_INT)) ? new Float64Array(stocks.length * n) : new Int32Array(stocks.length * n)
    stocks.forEach((s, i) => out.set(s[k], i * n))
    return out
  }
  const volume = new Float64Array(stocks.length * n), delivery = new Int8Array(stocks.length * n).fill(-1)
  stocks.forEach((s, i) => { volume.set(s.v, i * n); if (s.d) delivery.set(s.d, i * n) })
  return {
    dates: [...h.dates], volume, delivery, delivered: stocks.map(s => !!s.d),
    prices: { o: block('o'), h: block('h'), l: block('l'), c: block('c') },
    infos: stocks.map(({ id, ex, sym, isin, name, sector, inactive, board, lot, f }) => ({ id, ex, sym, isin, name, sector, inactive, board, lot, f: f && [...f] })),
  }
}

type Lists = Pick<Stock, 'o' | 'h' | 'l' | 'c' | 'v' | 'd'>
/** A stock like any other, whose lists appear when they are first used. They can be changed, as when a new day is added. */
class PackedStock implements Stock {
  id: Stock['id']; ex: Stock['ex']; sym: Stock['sym']; isin: Stock['isin']; name: Stock['name']; sector: Stock['sector']; inactive: Stock['inactive']; board: Stock['board']; lot: Stock['lot']; f: Stock['f']
  #lists: Lists | (() => Lists)
  constructor(i: Info, lists: () => Lists) {
    this.id = i.id; this.ex = i.ex; this.sym = i.sym; this.isin = i.isin; this.name = i.name; this.sector = i.sector; this.inactive = i.inactive; this.board = i.board; this.lot = i.lot; this.f = i.f && [...i.f]
    this.#lists = lists
  }
  get #own(): Lists { return typeof this.#lists === 'function' ? (this.#lists = this.#lists()) : this.#lists }
  get o() { return this.#own.o }
  get h() { return this.#own.h }
  get l() { return this.#own.l }
  get c() { return this.#own.c }
  get v() { return this.#own.v }
  get d() { return this.#own.d }
  set d(d) { this.#own.d = d }
}

export function unpack({ dates, infos, prices, volume, delivery, delivered }: Packed): History {
  const n = dates.length
  const part = (block: Block | Int8Array<ArrayBuffer>, i: number) => Array.from(block.subarray(i * n, (i + 1) * n))
  return {
    version: 1, dates,
    stocks: Object.fromEntries(infos.map((info, i) => [info.id, new PackedStock(info, () => ({
      o: part(prices.o, i), h: part(prices.h, i), l: part(prices.l, i), c: part(prices.c, i), v: part(volume, i), d: delivered[i] ? part(delivery, i) : undefined,
    }))])),
  }
}
