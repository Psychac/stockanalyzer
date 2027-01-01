import { expect, it } from 'vitest'
import { actionsIn } from './actions.js'

const read = (s: string) => actionsIn(s, '2010-01-04').map(a => (a.kind === 'split' ? `${a.from / 100}>${a.to / 100}` : a.kind === 'bonus' ? `${a.free}:${a.held}` : 'other')).join(' ')

it('reads the ways NSE has written splits and bonuses since 2005', () => {
  expect(Object.fromEntries([
    'Fv Split Rs.10/- To Rs.2/', 'Fv Split Rs.2/- To Re.1/-', 'Fv Split-Rs10/- To Re.1/-', 'Fv Split-Rs.10/-To Rs.2/-', 'Agm/Fv Split Rs10 To Rs2',
    'Split-Rs.10tors.2/Div-60%Purpose Revised', 'Fv Split Rs.10/- To Rs.2/Rd Date Revised', 'Face Value Split Rs 10 To Re 1', 'Face Value Split Rs.10/- To Re.1/- Per Share',
    'Face Value Split (Sub-Division) - From Rs 10/- Per Share To Rs 2/- Per Share', 'Bonus Shares In The Ratio Of 1:1', 'Bonus 1:2/Rights 1:1',
  ].map(s => [s, read(s)]))).toEqual({
    'Fv Split Rs.10/- To Rs.2/': '10>2', 'Fv Split Rs.2/- To Re.1/-': '2>1', 'Fv Split-Rs10/- To Re.1/-': '10>1', 'Fv Split-Rs.10/-To Rs.2/-': '10>2', 'Agm/Fv Split Rs10 To Rs2': '10>2',
    'Split-Rs.10tors.2/Div-60%Purpose Revised': '10>2', 'Fv Split Rs.10/- To Rs.2/Rd Date Revised': '10>2', 'Face Value Split Rs 10 To Re 1': '10>1', 'Face Value Split Rs.10/- To Re.1/- Per Share': '10>1',
    'Face Value Split (Sub-Division) - From Rs 10/- Per Share To Rs 2/- Per Share': '10>2', 'Bonus Shares In The Ratio Of 1:1': '1:1', 'Bonus 1:2/Rights 1:1': '1:2 other',
  })
})

it('does not take bonus debentures or preference shares for bonus shares', () => {
  for (const s of ['Scheme Of Arrangement - Bonus Ncrps 4:1', 'Scheme Of Arrangement - Bonus Debentures 1:1', 'Sch Of Agmt- Bonus Deb1:1', 'Bonus Preference Shares 21:1']) expect(read(s)).toBe('other')
})
