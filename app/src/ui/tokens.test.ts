import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const root = join(import.meta.dirname, '..')
const css = readFileSync(join(root, 'index.css'), 'utf8')
const names = (kind: string) => [...css.matchAll(new RegExp(`--${kind}-([a-z]+(?:-[a-z]+)?): `, 'g'))].map(m => m[1])
const colors = new Map([...css.matchAll(/--color-([a-z-]+): light-dark\((#[0-9a-f]{6}), (#[0-9a-f]{6})\)/g)].map(m => [m[1], [m[2], m[3]]]))

const files = readdirSync(join(root, 'ui'), { recursive: true, encoding: 'utf8' }).filter(f => f.endsWith('.tsx'))
/** Every use that breaks the rule, with its file. */
const uses = (bad: RegExp, ok: (m: RegExpMatchArray) => boolean = () => false) =>
  files.flatMap(f => [...readFileSync(join(root, 'ui', f), 'utf8').replace(/\/\*[^]*?\*\/|(?<=\s)\/\/ .*/g, '').matchAll(bad)].filter(m => !ok(m)).map(m => `${f}: ${m[0]}`))

describe('the one list of colours and sizes', () => {
  it('has the five sizes', () => expect(names('text')).toEqual(['big', 'do', 'say', 'read', 'small']))
  it('has no size, corner, shadow or weight of its own in a screen', () => {
    expect(uses(/(?<![\w-])(?:text|rounded|shadow|leading|tracking|font)-\[[^\]]+\]/g)).toEqual([])
    expect(uses(/(?<![\w-])(?:shadow|leading|tracking|animate)-[a-z0-9]+/g)).toEqual([])
    expect(uses(/(?<![\w-])rounded(?:-[a-z0-9]+)*/g, m => /^rounded(-[tblr])?-xl$/.test(m[0]))).toEqual([])
    expect(uses(/(?<![\w-])font-(?:thin|light|medium|bold|extrabold|black)\b/g)).toEqual([])
  })
  it('has no colour outside the list in a screen', () => {
    const known = new Set([...names('color'), ...names('text'), 'transparent', 'current'])
    const notColor = /^(?:left|right|center|balance|pretty|nowrap|wrap|[xytblr]|[xytblr]-\d+|\d+|none|collapse|dashed|offset-\d+)$/
    expect(uses(/(?<![\w-])(?:text|bg|border|divide|accent|fill|stroke|outline)-([a-z]+(?:-[a-z]+)*|\d+)(?![\w-])/g, m => known.has(m[1]) || notColor.test(m[1]))).toEqual([])
    expect(uses(/#[0-9a-fA-F]{6}\b|\brgba?\(/g)).toEqual([])
  })
  it('gives the page colour to the phone too', () => {
    const [light, dark] = colors.get('page')!
    expect(readFileSync(join(root, '../index.html'), 'utf8')).toContain(`name="theme-color" content="${light}"`)
    expect(readFileSync(join(root, 'stores/theme.ts'), 'utf8')).toContain(`{ light: '${light}', dark: '${dark}' }`)
  })
})

const light = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const contrast = (a: string, b: string) => { const [x, y] = [light(a), light(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05) }

describe('contrast, in light and dark', () => {
  for (const theme of [0, 1]) for (const back of ['page', 'chart', 'soft']) {
    const on = (name: string) => contrast(colors.get(name)![theme], colors.get(back)![theme])
    it(`can be read on ${back}, ${theme ? 'dark' : 'light'}`, () => {
      for (const text of ['ink', 'quiet', 'ahead', 'behind', 'stop-text']) expect(on(text), text).toBeGreaterThanOrEqual(4.5)
      expect(on('yard')).toBeGreaterThanOrEqual(3)
    })
    it(`can be read on a button, ${back}, ${theme ? 'dark' : 'light'}`, () => {
      expect(contrast(colors.get('on-ink')![theme], colors.get('ink')![theme])).toBeGreaterThanOrEqual(4.5)
      expect(contrast('#ffffff', colors.get('stop')![theme])).toBeGreaterThanOrEqual(4.5)
    })
  }
})
