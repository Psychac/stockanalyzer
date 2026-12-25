import { spawn } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
// node shot.mjs <folder> [measure]: pictures of every screen go to <folder>; `measure` saves heights.json instead.
const HERE = import.meta.dirname, D = process.argv[2].replaceAll('\\', '/'), mode = process.argv[3] ?? 'shot'
const fn = JSON.parse(readFileSync(HERE + '/screens.json'))
const chrome = process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const wait = ms => new Promise(r => setTimeout(r, ms))
const b = spawn(chrome, ['--headless=new', '--remote-debugging-port=9345', `--user-data-dir=${D}/profile`, 'about:blank'], { stdio: 'ignore' })
let p; for (let i = 0; i < 40 && !p; i++) { await wait(250); p = await fetch('http://127.0.0.1:9345/json').then(r => r.json()).then(l => l.find(t => t.type === 'page')).catch(() => null) }
const ws = new WebSocket(p.webSocketDebuggerUrl); await new Promise(r => (ws.onopen = r)); let n = 0; const w = new Map()
ws.onmessage = m => { const d = JSON.parse(m.data); w.get(d.id)?.(d.result) }
const send = (method, params = {}) => new Promise(r => { w.set(++n, r); ws.send(JSON.stringify({ id: n, method, params })) })
const part = f => { const s = readFileSync(`${HERE}/../canvas/${f}`, 'utf8'); return { head: /<helmet>([\s\S]*?)<\/helmet>/.exec(s)[1], body: /<\/helmet>([\s\S]*?)<\/x-dc>/.exec(s)[1] } }
const show = async (files, width, scale, name) => {
  const ps = files.map(part)
  writeFileSync(`${D}/s.html`, `<!doctype html><meta charset=utf-8>${ps[0].head}<div style="display:flex;gap:24px;align-items:flex-start;background:#888">${ps.map(x => `<div class=f>${x.body}</div>`).join('')}</div>`)
  await send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: scale, mobile: false })
  await send('Page.navigate', { url: `file:///${D}/s.html` }); await wait(300)
  await send('Runtime.evaluate', { expression: 'document.fonts.ready', awaitPromise: true }); await wait(150)
  const r = JSON.parse((await send('Runtime.evaluate', { returnByValue: true, expression: `JSON.stringify([...document.querySelectorAll('.f')].map(f=>{const e=f.firstElementChild;const R=e.getBoundingClientRect();const over=[...e.querySelectorAll('span,p,h1,h2,div,button')].filter(x=>{const q=x.getBoundingClientRect();return q.right>R.right+1&&!x.closest('[style*="overflow-x"]')}).slice(0,3).map(x=>x.textContent.slice(0,30));return [Math.ceil(R.height),over]}))` })).result.value)
  if (name) { await send('Emulation.setDeviceMetricsOverride', { width, height: Math.max(...r.map(x => x[0])) + 4, deviceScaleFactor: scale, mobile: false }); await wait(150); writeFileSync(`${D}/${name}.png`, Buffer.from((await send('Page.captureScreenshot')).data, 'base64')) }
  return r
}
const H = {}
for (let i = 0; i < fn.length; i += 5) {
  const ph = fn.slice(i, i + 4).map(x => x[0]), dk = fn[i + 4][0]
  const a = await show(ph, 1632, 0.95, mode === 'shot' && 'p' + i / 5), c = await show([dk], 1280, 0.8, mode === 'shot' && 'd' + i / 5)
  ph.forEach((f, k) => { H[f] = a[k][0]; if (a[k][1].length) console.log('OVER', f, a[k][1]) }); H[dk] = c[0][0]; if (c[0][1].length) console.log('OVER', dk, c[0][1])
}
if (mode === 'measure') writeFileSync(HERE + '/heights.json', JSON.stringify(H))
console.log(mode, JSON.stringify(H).length); ws.close(); b.kill()
