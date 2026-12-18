/**
 * Aftergrove — pipeline-test boot.
 *
 * FIRST END-TO-END RENDER TEST (design doc thesis: "Uses three.js pixelate
 * filter for stylization" + "Isometric view like fallout 2"):
 *   Wren GLB (manifest model) -> iso follow camera -> pixelate composite.
 *
 * PHASE 2 — ISOMETRIC CONTROL: Wren walks (WASD/left stick) via the engine's
 * designed seams only: input.json 'move' (vector2) -> scripts/move.js reads
 * api.input.worldVector (screen-relative, live camera yaw) -> api.physics.
 * setControllerIntent -> builtin 'controller' sweeps the kinematic body;
 * move.js also smooth-turns her facing. The camera is the scene's pinned-yaw
 * third-person-follow on 'wren' — rigid iso tracking, engine-driven.
 *
 * PIXELATE NOTE: the engine post chain is TSL-only — custom GLSL passes are
 * rejected loudly until WEBGPU-MIGRATION W4 (postfx.js buildNode default arm).
 * three's RenderPixelatedPass is a classic WebGL Pass and cannot join that
 * chain either. So the pixelated look is composited GAME-SIDE with TRUE
 * low-res semantics: the engine renders at a LOCKED stylized internal
 * resolution (resWidth × resHeight), pinned by sizing the canvas CSS box to
 * RES/devicePixelRatio so its drawing buffer is exactly RES at ANY window
 * size / browser zoom / dpr, and one nearest-upscale blit lands it letterboxed
 * on the visible canvas. The resolution no longer drifts with the window — the
 * stylized look is fixed. No minification filter anywhere, so blocks stay
 * hard-edged. Backend-agnostic (WebGPU or WebGL2).
 */
import { createGame, Renderer, resolvePlayPost, loadMaterialTextures } from 'lylla-engine'
import * as THREE from 'three'
import moveScript from '../scripts/move.js'
import { createOcclusion } from './occlusion.js'

window.__boot = null
window.__game = null
window.__renderer = null
window.__api = null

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
  let tuning = { resWidth: 640, resHeight: 360 }
  try {
    const tRes = await fetch('./src/tuning.json')
    if (tRes.ok) tuning = { ...tuning, ...(await tRes.json()) }
  } catch { /* tuning absent = defaults */ }
  // LOCKED STYLIZED RESOLUTION — the engine renders at this FIXED internal
  // resolution at every window size / browser zoom / dpr; the composite then
  // nearest-upscales it to the viewport (see resizeDisplay + the frame blit).
  // This is the pixel-art contract: the look is locked, it no longer drifts
  // with the window. 640×360 is a clean 3× on 1080p (the "zoom 300" feel).
  const RES_W = Math.max(2, Math.round(Number(tuning.resWidth) || 640))
  const RES_H = Math.max(2, Math.round(Number(tuning.resHeight) || 360))

  // INPUT PROFILE (OD-3 host-side loader): the authored action map lives in
  // input.json at the game root (vends into builds). Absent file = legal
  // no-op; WITHOUT a profile createGame makes api.input.* no-op LOUDLY, so a
  // missing file shows up as console noise, never as silent dead controls.
  let inputProfile = null
  try {
    const iRes = await fetch('./input.json')
    if (iRes.ok) inputProfile = await iRes.json()
  } catch { /* absent = legal */ }

  const engineCanvas = document.getElementById('engine-canvas')
  const display = document.getElementById('display')
  const dctx = display.getContext('2d')

  function resizeDisplay() {
    // LOCKED internal resolution: the engine sizes its drawing buffer to
    // canvas.clientWidth × devicePixelRatio, so pinning the CSS box to
    // RES/dpr makes the buffer EXACTLY RES_W×RES_H at any window size,
    // browser zoom, or dpr. The visible #display fills the viewport and
    // nearest-upscales this fixed buffer (letterboxed to keep its aspect —
    // see the frame blit), so the stylized look never drifts with the window.
    const dpr = window.devicePixelRatio || 1
    engineCanvas.style.width = RES_W / dpr + 'px'
    engineCanvas.style.height = RES_H / dpr + 'px'
    display.width = Math.max(2, Math.round(window.innerWidth * dpr))
    display.height = Math.max(2, Math.round(window.innerHeight * dpr))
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

  // Camera occlusion cutout: walls/buildings between the iso camera and Wren
  // hide via render.visible flips so she's never lost behind geometry. Lazy
  // (needs the renderer + per-frame api); engine has no built-in occlusion.
  let occl = null

  const game = createGame({
    scene,
    // This game's OWN persistence namespace (api.settings/api.save keying).
    gameKey: 'aftergrove',
    // Authored action map (input.json v2): 'move' vector2 feeds the move
    // script's api.input.worldVector (screen-relative via live camera yaw).
    inputProfile,
    // Game-form scripts keyed by the name scenes reference in
    // components.scripts. 'move' is listed before builtin 'controller' in
    // the scene (same-phase array order: intent written, then consumed).
    scripts: { move: moveScript },
    // Camera driver handle (unified 'camera' COMPONENT is engine-driven).
    camera: {
      setFocus: (id) => renderer.setFocus(id),
      setPreset: (name, args) => renderer.setCameraPreset(name, args),
    },
    onFrame: (api, loop) => {
      // Probe seam: the headless control probe reads entities/physics state
      // through this (same pattern as __boot/__game/__renderer).
      if (!window.__api) window.__api = api
      if (!occl) occl = createOcclusion({ renderer })
      if (!window.__occlOff) occl.update(api) // __occlOff = QA A/B seam (same pattern as __api)
      renderer.render(api, loop)
      // PIXELATE COMPOSITE — same-task readback: the engine's LOCKED fixed-res
      // buffer is nearest-upscaled into the display's device-pixel backing,
      // letterboxed to preserve the stylized aspect (16:9 fills a 16:9 window
      // edge-to-edge; other aspects get clean bars). Runs right after render()
      // in the same frame callback. One clear + one drawImage; no intermediate.
      dctx.imageSmoothingEnabled = false
      dctx.fillStyle = '#0a0e14'
      dctx.fillRect(0, 0, display.width, display.height)
      const fit = Math.min(display.width / RES_W, display.height / RES_H)
      const dw = Math.max(2, Math.round(RES_W * fit))
      const dh = Math.max(2, Math.round(RES_H * fit))
      const dx = Math.round((display.width - dw) / 2)
      const dy = Math.round((display.height - dh) / 2)
      dctx.drawImage(engineCanvas, dx, dy, dw, dh)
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

  // MATERIAL TEXTURES (host lane — the seam flat-color scenes never needed):
  // a scene.materials def carrying a `map` id only renders textured once the
  // id is resolved to a real THREE.Texture via the manifest. Without this the
  // map stays null and the material falls back to its bare color (white here).
  // Runs after createGame so the registry exists; setTexture() rebuilds the
  // ground/plaza/road materials live. baseUrl './' resolves asset srcs against
  // the play page, matching the engine's shipped-game wiring.
  try {
    const mRes = await fetch('./assets/manifest.json')
    if (mRes.ok) {
      const manifest = await mRes.json()
      await loadMaterialTextures(game.api.materials, scene.materials || {}, (manifest && manifest.assets) || {}, { baseUrl: './' })
    }
  } catch (e) {
    console.warn('[aftergrove] material texture load skipped:', (e && e.message) || e)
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