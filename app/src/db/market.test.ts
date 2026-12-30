import 'fake-indexeddb/auto'
import { beforeEach, expect, it } from 'vitest'
import { applyDay, emptyHistory } from '../../api/_lib/data/history'
import { db, marketCache } from './db'

const history = () => {
  const h = emptyHistory()
  applyDay(h, '2026-12-23', [{ id: 'NSE:A', ex: 'NSE', sym: 'A', o: 100, h: 110, l: 90, c: 105, pc: 100, v: 7 }])
  return h
}
beforeEach(() => db.market.clear())

it('keeps market data packed and gives it back', async () => {
  await marketCache.put('NSE', history(), '2026-12-23', 4)
  expect(await db.market.get('NSE')).not.toHaveProperty('history')
  const got = await marketCache.get('NSE')
  expect(got).toMatchObject({ date: '2026-12-23', rev: 4 })
  expect(got!.history.stocks['NSE:A'].c).toEqual([105])
})
it('packs a copy an earlier version of the app saved, without downloading it again', async () => {
  await db.market.put({ ex: 'NSE', history: history(), date: '2026-12-23', rev: 4, format: 2 })
  for (let i = 0; i < 2; i++) expect((await marketCache.get('NSE'))!.history.stocks['NSE:A'].v).toEqual([7])
  const row = await db.market.get('NSE')
  expect(row).toMatchObject({ format: 3, date: '2026-12-23', rev: 4 })
  expect(row).not.toHaveProperty('history')
})
it('does not use a copy that is older still', async () => {
  await db.market.put({ ex: 'NSE', history: history(), date: '2026-12-23', format: 1 })
  expect(await marketCache.get('NSE')).toBeUndefined()
})
