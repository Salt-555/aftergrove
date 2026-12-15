/**
 * Headless CONTROL probe for aftergrove's isometric locomotion (phase 2).
 *
 * Boots the game, drives REAL keyboard input (W/S = screen up/down, D =
 * strafe right) and samples the physics proxy ('wren-physics': position +
 * controller speed) and the visual entity ('wren': facing rot.y) between
 * presses. Checks:
 *   1. W moves AWAY from the camera (screen-up via worldVector)
 *   2. S moves TOWARD the camera (screen-down) — mid-walk shot is the
 *      face-vs-back disambiguator (model forward +Z => face visible)
 *   3. D strafes perpendicular (screen-right)
 *   4. the camera stays rigid w.r.t. the proxy (horiz ~distance, vert ~height)
 *   5. the proxy stays grounded (y ~0.87) — the pill-center math holds
 *   6. facing (visual t.rot.y) turns toward the movement direction
 *      (+Z-forward convention; err+Z / err-Z reported so a -Z-forward model
 *      is distinguishable at a glance)
 *   7. the renderer's world cache composes the visual onto the proxy
 *      (world pos of 'wren' tracks the proxy's local pos)
 *   8. releasing keys stops the proxy (speed -> 0, no drift in settle window)
 * Keyboard-only by rule (no canvas clicks). Reads state through the window.__api
 * probe seam main.js stamps in onFrame.
 *
 * Usage: node tools/probe-control.mjs [url] [screenshot-out]
 */
import { createRequire } from 'node:module'
const require = createRequire('/home/salt/CodingProjects/Hermes3JSForge/package.json')
const { chromium } = require('playwright')

const url = process.argv[2] || 'http://127.0.0.1:8133/'
const out = process.argv[3] || '/home/salt/.hermes/cache/scratch/aftergrove_control.png'

const browser = await chromium.launch({ args: ['--use-angle=vulkan'] })
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
const logs = []
page.on('console', (m) => logs.push(`[${m.type()}] ${m.text()}`))
page.on('pageerror', (e) => logs.push(`[pageerror] ${String((e && e.stack) || e)}`))
await page.goto(url, { waitUntil: 'load' })
await page.waitForTimeout(5000)

const sample = () =>
  page.evaluate(() => {
    const api = window.__api
    const proxyRec = api && api.entity ? api.entity('wren-physics') : null
    const pt = proxyRec && proxyRec.components && proxyRec.components.transform
    const visRec = api && api.entity ? api.entity('wren') : null
    const vt = visRec && visRec.components && visRec.components.transform
    const cam = window.__renderer && window.__renderer.camera
    const speed =
      api && api.physics && api.physics.controllerSpeed
        ? api.physics.controllerSpeed('wren-physics')
        : null
    // Visual facing: canonical t.rot (the visual has NO body, so the physics
    // write-back never stomps it).
    const rotY = vt && vt.rot && typeof vt.rot === 'object' && vt.rot.y !== undefined ? +vt.rot.y.toFixed(3) : null
    // Diagnostic: does the renderer's world cache compose the visual onto the proxy?
    let worldY = null
    let worldX = null
    let worldZ = null
    try {
      const wt = window.__renderer && window.__renderer._worldTransforms
      const w = wt && wt.get ? wt.get('wren') : null
      if (w) {
        worldX = +w.x.toFixed(3)
        worldY = +w.y.toFixed(3)
        worldZ = +w.z.toFixed(3)
      }
    } catch { /* internal shape changed — skip */ }
    return {
      hasApi: !!api,
      proxy: pt ? { x: +pt.x.toFixed(3), y: +pt.y.toFixed(3), z: +pt.z.toFixed(3) } : null,
      visRotY: rotY,
      world: worldX === null ? null : { x: worldX, y: worldY, z: worldZ },
      cam: cam
        ? {
            x: +cam.position.x.toFixed(3),
            y: +cam.position.y.toFixed(3),
            z: +cam.position.z.toFixed(3),
          }
        : null,
      speed: speed == null ? null : +Number(speed).toFixed(3),
    }
  })

const s0 = await sample()
console.log('baseline:', JSON.stringify(s0))
if (!s0.hasApi || !s0.proxy || !s0.cam) {
  console.log('FATAL: probe seam missing (window.__api / proxy / camera)')
  console.log(`--- console (${logs.length} lines) ---`)
  for (const l of logs.slice(0, 40)) console.log(l)
  await browser.close()
  process.exit(1)
}

// Settle windows separate release latency from true drift: sSettle is 350ms
// post-release (speed must be 0), sStop 250ms later (drift vs sSettle ~0).

// --- W: screen-up (away from camera) ---
await page.keyboard.down('KeyW')
await page.waitForTimeout(300)
const sWalk = await sample()
await page.waitForTimeout(900)
const sWalk2 = await sample()
await page.keyboard.up('KeyW')
await page.waitForTimeout(350)
const sSettle = await sample()
await page.screenshot({ path: out })
await page.waitForTimeout(250)
const sStop = await sample()
console.log('W-hold:', JSON.stringify({ sWalk, sWalk2, sSettle, sStop }))

// --- D: strafe (screen-right) ---
await page.keyboard.down('KeyD')
await page.waitForTimeout(800)
const sStrafe = await sample()
await page.keyboard.up('KeyD')
await page.waitForTimeout(350)
const sSettleD = await sample()
await page.waitForTimeout(250)
const sStop2 = await sample()
console.log('D-hold:', JSON.stringify({ sStrafe, sSettleD, sStop2 }))

// --- S: screen-down (TOWARD camera) — the facing disambiguator ---
await page.keyboard.down('KeyS')
await page.waitForTimeout(700)
const sS = await sample()
await page.screenshot({ path: out.replace('.png', '-toward-cam.png') })
await page.keyboard.up('KeyS')
await page.waitForTimeout(350)
const sSettleS = await sample()
console.log('S-hold:', JSON.stringify({ sS, sSettleS }))

// --- derived checks (xz plane math) ---
const sub = (a, b) => ({ x: a.x - b.x, z: a.z - b.z })
const dot = (a, b) => a.x * b.x + a.z * b.z
const len = (a) => Math.hypot(a.x, a.z)
const norm = (a) => {
  const l = len(a) || 1
  return { x: a.x / l, z: a.z / l }
}
const angDiff = (a, b) => {
  let d = (a - b) % (Math.PI * 2)
  if (d > Math.PI) d -= Math.PI * 2
  if (d < -Math.PI) d += Math.PI * 2
  return d
}

const up = norm(sub(s0.proxy, s0.cam)) // camera -> proxy = screen-up bearing (xz)
const right = { x: -up.z, z: up.x } // screen-right (f x worldUp, right-handed)
const dW = sub(sWalk2.proxy, s0.proxy)
const dD = sub(sSettleD.proxy, sStop.proxy)
const dS = sub(sS.proxy, sStop2.proxy)

const samplesAll = [s0, sWalk, sWalk2, sSettle, sStrafe, sSettleD, sStop2, sS, sSettleS]
// Camera rigidity: horizontal offset ~distance(6), vertical ~height(7).
const camOffsets = samplesAll.map((s) => ({
  h: Math.hypot(s.cam.x - s.proxy.x, s.cam.z - s.proxy.z),
  v: s.cam.y - s.proxy.y,
}))
const grounded = samplesAll.every((s) => Math.abs(s.proxy.y - 0.87) <= 0.06)
// Visual follows proxy: renderer world-cache composition (x/z within 0.05).
const followsProxy = samplesAll.every(
  (s) => s.world === null || (Math.abs(s.world.x - s.proxy.x) < 0.05 && Math.abs(s.world.z - s.proxy.z) < 0.05)
)
const worldReadAvailable = samplesAll.some((s) => s.world !== null)

const facingW = sWalk2.visRotY
const expectedYaw = Math.atan2(dW.x, dW.z) // +Z-forward model convention
const facingErrPlusZ = facingW === null ? null : Math.abs(angDiff(facingW, expectedYaw))
const facingErrMinusZ = facingW === null ? null : Math.abs(angDiff(facingW, expectedYaw + Math.PI))

const facingS = sS.visRotY
const expectedYawS = Math.atan2(dS.x, dS.z)
const facingSErr = facingS === null ? null : Math.abs(angDiff(facingS, expectedYawS))

const checks = {
  'W moves away from camera (screen-up)': len(dW) > 0.5 && dot(norm(dW), up) > 0.7,
  'S moves toward camera (screen-down)': len(dS) > 0.3 && dot(norm(dS), up) < -0.7,
  'D strafes perpendicular to W': len(dD) > 0.3 && Math.abs(dot(norm(dW), norm(dD))) < 0.35,
  'D is screen-right': len(dD) > 0.3 && dot(norm(dD), right) > 0.7,
  'camera offset rigid (horiz ~6, vert ~7)': camOffsets.every((o) => Math.abs(o.h - 6) < 0.4 && Math.abs(o.v - 7) < 0.4),
  'proxy grounded (y ~0.87)': grounded,
  'visual follows proxy (world cache composition)': worldReadAvailable ? followsProxy : false,
  'facing turns toward movement (+Z convention, W)': facingErrPlusZ !== null && facingErrPlusZ < 0.35,
  'facing +PI-off variant absent (model is +Z fwd)': facingErrMinusZ !== null && facingErrMinusZ > 2.5,
  'facing tracks S (toward-camera walk)': facingSErr !== null && facingSErr < 0.35,
  'W release: speed 0 at settle, no drift after': sSettle.speed !== null && sSettle.speed < 0.05 && len(sub(sStop.proxy, sSettle.proxy)) < 0.02,
  'D release: speed 0 at settle, no drift after': sSettleD.speed !== null && sSettleD.speed < 0.05 && len(sub(sStop2.proxy, sSettleD.proxy)) < 0.02,
  'baseline speed 0': s0.speed === null || Math.abs(s0.speed) < 0.05,
}
console.log('CHECKS:')
for (const [k, v] of Object.entries(checks)) console.log(`  ${v ? 'PASS' : 'FAIL'}  ${k}`)
console.log(
  'facing detail: W rotY', facingW, 'expected', +expectedYaw.toFixed(3),
  'err+Z', facingErrPlusZ === null ? null : +facingErrPlusZ.toFixed(3),
  '| S rotY', facingS, 'expected', +expectedYawS.toFixed(3),
  'err', facingSErr === null ? null : +facingSErr.toFixed(3)
)
console.log(
  'displacement: W', JSON.stringify({ x: +dW.x.toFixed(2), z: +dW.z.toFixed(2) }),
  'D', JSON.stringify({ x: +dD.x.toFixed(2), z: +dD.z.toFixed(2) }),
  'S', JSON.stringify({ x: +dS.x.toFixed(2), z: +dS.z.toFixed(2) })
)
console.log('world-cache sample (baseline):', JSON.stringify(s0.world), 'proxy:', JSON.stringify(s0.proxy))

const errLines = logs.filter((l) => l.startsWith('[error]') || l.startsWith('[pageerror]'))
console.log(`--- console (${logs.length} lines, ${errLines.length} errors) ---`)
for (const l of logs.slice(0, 40)) console.log(l)

await page.screenshot({ path: out.replace('.png', '-final.png') })
console.log('screenshots ->', out, '/ -toward-cam / -final')
await browser.close()