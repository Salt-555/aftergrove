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
 * low-res semantics (RenderPixelatedPass's own): the engine canvas's CSS box
 * IS the low-res target (viewport/pixelSize), the engine renders natively at
 * that resolution, and one nearest-upscale blit lands it on the visible
 * canvas at device-pixel size. No minification filter anywhere, so blocks
 * stay hard-edged at fractional pixel sizes (a downsample-then-upscale
 * composite blurred them at 1.5). Backend-agnostic (WebGPU or WebGL2).
 */
import { createGame, Renderer, resolvePlayPost } from 'lylla-engine'
import * as THREE from 'three'
import moveScript from '../scripts/move.js'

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
  let tuning = { pixelSize: 3 }
  try {
    const tRes = await fetch('./src/tuning.json')
    if (tRes.ok) tuning = { ...tuning, ...(await tRes.json()) }
  } catch { /* tuning absent = defaults */ }
  // Pixel size is a FLOAT tunable (1.5 = double the linear resolution of 3).
  const PIXEL = Math.max(0.5, Number(tuning.pixelSize) || 3)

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
    // TRUE low-res pixelation: the engine canvas's CSS box is the low-res
    // target; the engine renders natively at that resolution (its buffer =
    // box × devicePixelRatio, read via clientWidth). The display backing is
    // the viewport in DEVICE pixels, so the nearest-upscale ratio is
    // ≈ PIXEL with dpr canceling — blocks stay hard-edged at any pixel
    // size, fractional included. Integer sizes drift < 1px across the frame.
    const dpr = window.devicePixelRatio || 1
    const lowW = Math.max(2, Math.round(window.innerWidth / PIXEL))
    const lowH = Math.max(2, Math.round(window.innerHeight / PIXEL))
    engineCanvas.style.width = lowW + 'px'
    engineCanvas.style.height = lowH + 'px'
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
      renderer.render(api, loop)
      // PIXELATE COMPOSITE — same-task readback: the engine's native low-res
      // buffer nearest-upscaled into the display's device-pixel backing.
      // Runs right after render() in the same frame callback, before
      // compositing. One drawImage; no intermediate buffer.
      dctx.imageSmoothingEnabled = false
      dctx.drawImage(engineCanvas, 0, 0, display.width, display.height)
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