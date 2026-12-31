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
it('does not use a copy an earlier version of the app saved: it lacks the splits', async () => {
  await marketCache.put('NSE', history(), '2026-12-23', 4)
  await db.market.update('NSE', { format: 3 })
  expect(await marketCache.get('NSE')).toBeUndefined()
  await db.market.put({ ex: 'NSE', date: '2026-12-23', format: 1 })
  expect(await marketCache.get('NSE')).toBeUndefined()
})
