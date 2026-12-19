const { chromium } = require('/home/salt/CodingProjects/Hermes3JSForge/node_modules/playwright')
const fs = require('fs')
const path = require('path')
const here = '/home/salt/CodingProjects/games/lylla/games/aftergrove/spikes/001-road-kit'
const outDir = here
const scene = JSON.parse(fs.readFileSync('/home/salt/CodingProjects/Hermes3JSForge/build/aftergrove/scenes/town.json', 'utf8'))
const manifest = JSON.parse(fs.readFileSync('/home/salt/CodingProjects/Hermes3JSForge/build/aftergrove/assets/manifest.json', 'utf8'))
manifest.assets['model/road_seam_preview'] = { kind: 'model', src: 'assets/models/road_seam_preview.glb', format: 'glb' }
const removed = new Set(['ring-n', 'ring-nw', 'ring-w'])
scene.entities = scene.entities.filter((e) => {
  if (removed.has(e.id)) return false
  if (/^(curb-|road-dash-|stop-line-|cw-)/.test(e.id)) return false
  return true
})
scene.entities.push({
  id: 'spike-road-seam',
  name: 'modular road seam spike',
  components: {
    transform: { x: 6, y: 0, z: 6, scale: [1, 1, 1] },
    render: { modelName: 'model/road_seam_preview', castShadow: false, receiveShadow: true,
      occBox: { x0: 3, x1: 15.08, z0: 3, z1: 15.08, y0: 0, y1: 0.1 } },
  },
})
scene.entities.push({ id: 'spike-seam-target', name: 'spike camera target', components: { transform: { x: 9.04, y: 0, z: 9.04, scale: [1, 1, 1] } } })
const glb = fs.readFileSync(path.join(here, 'models', 'road_seam_preview.glb'))

;(async () => {
  const browser = await chromium.launch({ headless: true, args: ['--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader', '--ignore-gpu-blocklist', '--no-sandbox', '--disable-dev-shm-usage'] })
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 })
  const errors = []
  const requests = []
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('request', (r) => { if (/manifest|road_seam|town\.json/.test(r.url())) requests.push(r.url()) })
  await page.route('**/scenes/town.json', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(scene) }))
  await page.route('**/assets/manifest.json', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(manifest) }))
  await page.route('**/assets/models/road_seam_preview.glb', (route) => route.fulfill({ status: 200, contentType: 'model/gltf-binary', body: glb }))
  await page.goto('http://127.0.0.1:8131/play/aftergrove/index.html', { waitUntil: 'load', timeout: 120000 })
  await page.waitForFunction(() => window.__boot !== null, null, { timeout: 120000 })
  await page.waitForTimeout(12000)
  console.log('REQUESTS', JSON.stringify(requests))
  console.log('BOOT', JSON.stringify(await page.evaluate(() => ({ valid: window.__boot?.valid, errors: window.__game?.errors || [], count: window.__game?.scene?.entities?.length ?? null }))))
  const views = [
    { name: 'top', camera: { mode: 'top-down', focus: 'spike-seam-target', height: 14 } },
    { name: 'iso', camera: { mode: 'orbit', focus: 'spike-seam-target', radius: 18, phi: 0.85, theta: Math.PI / 4 } },
  ]
  for (const view of views) {
    await page.evaluate((camera) => {
      window.__occlOff = true
      Object.assign(window.__api.entity('camera').components.camera, camera)
    }, view.camera)
    await page.waitForTimeout(1800)
    await page.screenshot({ path: path.join(outDir, `in-engine-${view.name}.png`) })
    console.log(view.name, await page.evaluate(() => window.__renderer.camera.position.toArray()))
  }
  console.log('ERRORS', JSON.stringify(errors))
  await browser.close()
})().catch((e) => { console.error(e); process.exit(1) })
