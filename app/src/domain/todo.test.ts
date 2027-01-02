import { describe, expect, it } from 'vitest'
import { barOf, todoTitle, type Todo } from './todo'
import { watchingWords } from './words'

const todo = (id: string, stop?: boolean): Todo => ({ id, title: `Do ${id}`, why: `Because ${id}`, more: '', stop })

describe('the bar', () => {
  it('is not there when nothing is due', () => expect(barOf([])).toBeNull())
  it('says the first thing, and how many wait behind it', () => {
    expect(barOf([todo('a', true)])).toEqual({ title: 'Do a', second: 'Because a', stop: true })
    expect(barOf([todo('b'), todo('a', true), todo('c')])).toEqual({ title: 'Do b', second: 'Because b. 2 more to do', stop: false })
  })
  it('counts in words', () => expect([1, 3].map(todoTitle)).toEqual(['1 thing to do', '3 things to do']))
})

it('Watching says how many entries are open', () => {
  expect([[0, 1], [0, 6], [1, 1], [2, 6], [6, 6]].map(([a, b]) => watchingWords(a, b))).toEqual([
    'No entry is open on the one you follow.', 'No entry is open on the 6 you follow.', 'An entry is open on the one you follow.', 'An entry is open on 2 of the 6 you follow.', 'An entry is open on the 6 you follow.',
  ])
})
