/**
 * Aftergrove — pipeline-test boot.
 *
 * FIRST END-TO-END RENDER TEST (design doc thesis: "Uses three.js pixelate
 * filter for stylization" + "Isometric view like fallout 2"):
 *   Wren GLB (manifest model) -> iso follow camera -> pixelate composite.
 *
 * PIXELATE NOTE: the engine post chain is TSL-only — custom GLSL passes are
 * rejected loudly until WEBGPU-MIGRATION W4 (postfx.js buildNode default arm).
 * three's RenderPixelatedPass is a classic WebGL Pass and cannot join that
 * chain either. So the pixelated look is composited GAME-SIDE around the
 * renderer: the engine draws into a hidden full-res canvas; every frame we
 * downsample it into a 1/pixelSize buffer (smoothing on) and nearest-upscale
 * that into the visible canvas (smoothing off). Same beauty-pass look as
 * RenderPixelatedPass, backend-agnostic (WebGPU or WebGL2 fallback).
 */
import { createGame, Renderer, resolvePlayPost } from 'lylla-engine'
import * as THREE from 'three'

window.__boot = null
window.__game = null
window.__renderer = null

async function boot() {
  const project = await (await fetch('./project.json')).json()
  // BOOT BLOCK CANON (scaffold contract): entry scene lives in project.boot.
  if (!project.boot || typeof project.boot.entryScene !== 'string') {
    throw new Error('project.json is missing its boot block')
  }
  const entry = project.scenes.find((s) => s.path === project.boot.entryScene) || project.scenes[0]
  // ?scene= override (the editor's Test (Scene) popup) beats the entry scene.
  const sceneRel = new URLSearchParams(location.search).get('scene') || entry.path
  const scene = await (await fetch('./' + sceneRel)).json()

  // HOST TUNABLES as data (scaffold law: nothing numeric hardcoded in logic).
  let tuning = { pixelSize: 3 }
  try {
    const tRes = await fetch('./src/tuning.json')
    if (tRes.ok) tuning = { ...tuning, ...(await tRes.json()) }
  } catch { /* tuning absent = defaults */ }
  // Pixel size is a FLOAT tunable (1.5 = double the linear resolution of 3).
  const PIXEL = Math.max(0.5, Number(tuning.pixelSize) || 3)

  const engineCanvas = document.getElementById('engine-canvas')
  const display = document.getElementById('display')
  const dctx = display.getContext('2d')
  const low = document.createElement('canvas')
  const lctx = low.getContext('2d')

  function resizeDisplay() {
    // Integer pixel sizes land the display backing store on an exact multiple
    // of the low buffer (grid never drifts). Float sizes (1.5) round to the
    // viewport: nearest-upscale then alternates 1px/2px blocks — finer
    // pixelation, with sub-pixel drift (< 1px) across the frame width.
    low.width = Math.max(2, Math.round(window.innerWidth / PIXEL))
    low.height = Math.max(2, Math.round(window.innerHeight / PIXEL))
    display.width = Math.max(2, Math.round(low.width * PIXEL))
    display.height = Math.max(2, Math.round(low.height * PIXEL))
  }
  window.addEventListener('resize', resizeDisplay)
  resizeDisplay()

  const renderer = new Renderer({ canvas: engineCanvas })
  window.__renderer = renderer
  // WEBGPU-MIGRATION: constructor is sync; init() resolves the backend.
  await renderer.init()

  // Day sky for the test scene (no skydome authored yet).
  if (renderer.scene) renderer.scene.background = new THREE.Color('#8fb4d9')

  // POST-FX WIRING (scaffold contract): a scene camera.post chain boots dead
  // until the host resolves and hands it over. The test scene authors none —
  // the pixelate look lives in the blit below, not the engine chain.
  const { config } = resolvePlayPost(scene, {})
  if (config) renderer.setPostFX(config)

  const game = createGame({
    scene,
    // This game's OWN persistence namespace (api.settings/api.save keying).
    gameKey: 'aftergrove',
    // Camera driver handle (unified 'camera' COMPONENT is engine-driven).
    camera: {
      setFocus: (id) => renderer.setFocus(id),
      setPreset: (name, args) => renderer.setCameraPreset(name, args),
    },
    onFrame: (api, loop) => {
      renderer.render(api, loop)
      // PIXELATE COMPOSITE — same-task readback: engine canvas -> low-res
      // downsample (smooth) -> display nearest-upscale (blocky). Runs right
      // after render() in the same frame callback, before compositing.
      lctx.imageSmoothingEnabled = true
      lctx.drawImage(engineCanvas, 0, 0, low.width, low.height)
      dctx.imageSmoothingEnabled = false
      dctx.drawImage(low, 0, 0, display.width, display.height)
    },
  })
  window.__game = game
  window.__boot = {
    valid: game.valid,
    canvas: !!engineCanvas,
    webgl: renderer.webglAvailable,
    backend: renderer.backend ? renderer.backend.id : null,
    errors: game.errors,
  }

  const maxDelta = (project.gameLoop && project.gameLoop.maxDelta) || 0.1
  let last = performance.now()
  function frame() {
    const now = performance.now()
    const dt = Math.min(maxDelta, (now - last) / 1000)
    last = now
    game.step(dt)
    game.frame()
    requestAnimationFrame(frame)
  }
  requestAnimationFrame(frame)
}

boot().catch((e) => {
  window.__boot = { valid: false, canvas: false, webgl: false, error: String((e && e.stack) || e) }
})