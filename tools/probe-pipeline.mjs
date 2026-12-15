/**
 * Headless boot+render probe for the aftergrove pipeline test (skill loop):
 * chromium --use-angle=vulkan, console listener attached BEFORE goto, ~6 s
 * settle, then __boot / __game.errors / camera pose / display-canvas pixel
 * stats / screenshot. Playwright resolves through the engine repo's
 * node_modules (createRequire base) so this script can live in the game dir
 * without dirtying the read-only engine checkout.
 *
 * Usage: node tools/probe-pipeline.mjs [url] [screenshot-out]
 */
import { createRequire } from 'node:module'
const require = createRequire('/home/salt/CodingProjects/Hermes3JSForge/package.json')
const { chromium } = require('playwright')

const url = process.argv[2] || 'http://127.0.0.1:8133/'
const out = process.argv[3] || '/home/salt/.hermes/cache/scratch/aftergrove_pipeline_test.png'

const browser = await chromium.launch({ args: ['--use-angle=vulkan'] })
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
const logs = []
page.on('console', (m) => logs.push(`[${m.type()}] ${m.text()}`))
page.on('pageerror', (e) => logs.push(`[pageerror] ${String((e && e.stack) || e)}`))
await page.goto(url, { waitUntil: 'load' })
await page.waitForTimeout(6000)

const state = await page.evaluate(() => ({
  boot: window.__boot || null,
  gameErrors: (window.__game && window.__game.errors) || null,
  camPos: window.__renderer && window.__renderer.camera
    ? {
        x: +window.__renderer.camera.position.x.toFixed(2),
        y: +window.__renderer.camera.position.y.toFixed(2),
        z: +window.__renderer.camera.position.z.toFixed(2),
      }
    : null,
}))
console.log('STATE:', JSON.stringify(state, null, 1))
console.log(`--- console (${logs.length} lines) ---`)
for (const l of logs.slice(0, 40)) console.log(l)

// Display-canvas pixel stats (2D readback — always safe, unlike WebGL).
const stats = await page.evaluate(() => {
  const d = document.getElementById('display')
  if (!d || !d.width) return { error: 'no display canvas' }
  const c = document.createElement('canvas')
  c.width = d.width
  c.height = d.height
  const x = c.getContext('2d')
  x.drawImage(d, 0, 0)
  const px = x.getImageData(0, 0, c.width, c.height).data
  let nonBlack = 0
  let sum = 0
  const n = px.length / 4
  for (let i = 0; i < px.length; i += 4) {
    const l = (px[i] + px[i + 1] + px[i + 2]) / 3
    sum += l
    if (l > 8) nonBlack++
  }
  return {
    w: c.width,
    h: c.height,
    nonBlackPct: +((100 * nonBlack) / n).toFixed(1),
    meanLuma: +(sum / n).toFixed(1),
  }
})
console.log('DISPLAY STATS:', JSON.stringify(stats))

await page.screenshot({ path: out })
console.log('screenshot ->', out)
await browser.close()