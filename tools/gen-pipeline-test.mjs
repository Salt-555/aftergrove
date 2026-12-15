/**
 * Pipeline-test scene generator — deterministic, fixed literals, NO RNG
 * (scaffold law: scenes are GENERATED ONLY; regenerate + rebuild each
 * iteration, never hand-edit the JSON).
 *
 * Emits scenes/pipeline-test.json:
 *   - 60 m ground field
 *   - Wren as a VISUAL entity ('wren') parented to an invisible PHYSICS
 *     PROXY ('wren-physics') — see LOCOMOTION NOTE
 *   - iso third-person-follow camera on 'wren' (yaw 45, distance 6,
 *     height 7 -> ~49° down-look; fov 50 keeps perspective mild =
 *     Fallout-2-ish iso read)
 *   - day hemisphere + directional sun (zone-shaped light entities)
 *   - crates + a slab as human-scale references next to Wren (~1.77 m)
 *   - PHASE 2 (locomotion): physics declaration, proxy collider +
 *     character-controller + controller script, move script on the visual
 *     entity, box colliders on ground/crates/slab for sweep-and-slide
 *
 * GROUNDING NOTE: the instanced model draw path renders RAW geometry x
 * baseScale and BYPASSES placeModelOnGround centering (renderer.js
 * modelMesh docs, proven 2026-11-03). Wren's raw GLB feet sit at y=-0.435;
 * manifest scale 2 puts them at -0.87, so the entity transform carries
 * y=+0.87 to stand her on the ground.
 *
 * LOCOMOTION NOTE (visual/proxy split — why, proven 2026-12-14): a
 * controller-driven entity has NO working live facing seam. The physics
 * write-back stomps an object `t.rot` to scalar 0 every step for bodies
 * whose rotation snaps to zero (a controller body never rotates), and the
 * `t.rotation` alternate key is ignored by the world-cache (it reads
 * `transform.rot` only — HARD CUT audit F24), which is the per-frame source
 * for instanced model transforms. So the PHYSICS lives on 'wren-physics'
 * (collider + character-controller + builtin controller script; invisible
 * pill render, zone precedent), and the VISUAL model lives on 'wren' —
 * parented to the proxy, NO collider (no body => its `t.rot` persists and
 * the world-cache reads it => facing lands in the instance matrix). The
 * world-cache composes the child's world transform from the parent every
 * frame (dirty-set expands down childrenOf chains), so position follows
 * the body with zero copy code.
 *
 * PROXY TRAP (proven the hard way, 2026-12-14): the proxy carries NO render
 * component. `render: { visible: false }` on a PARENT hides its whole
 * subtree — _collectFast propagates ancestor visibility (renderer.js
 * "effVisible": a parent's `visible === false` drops the child from the
 * render batch, silently, zero console errors) — and Wren vanished. The
 * visibility check is `pr && pr.visible === false`, so a parent WITHOUT a
 * render component hides nothing; a collider-only entity is never drawn
 * (not in the c:render bucket) and physics never reads render. Legal and
 * clean: the proxy is transform + collider + character-controller +
 * controller script, nothing else.
 *
 * The proxy's pill is sized so its BOTTOM sits at the raw-geometry feet
 * (local y=-0.87): center y = feet + height/2 = +0.03. The controller
 * grounds the collider bottom, so the grounded proxy pose is exactly
 * y=0.87; the visual child (local 0,0,0) lands at world y=0.87 and her
 * feet at 0 — the hand-computed and physics groundings agree by
 * construction. Collider analytic shapes take their OWN dims unscaled
 * (world units, not multiplied by entity scale).
 */
import { writeFileSync, mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
mkdirSync(join(root, 'scenes'), { recursive: true })

const WREN_SCALE = 2
const WREN_FEET_RAW = -0.435
const WREN_Y = -(WREN_FEET_RAW * WREN_SCALE) // +0.87

// Locomotion constants (tunables live in the scene components/scripts so the
// editor sees them; these are the authored defaults).
const PILL_RADIUS = 0.35
const PILL_HEIGHT = 1.8
const PILL_CENTER_Y = WREN_FEET_RAW * WREN_SCALE + PILL_HEIGHT / 2 // -0.87 + 0.9 = +0.03
const MOVE_SPEED = 3.4 // m/s — cozy iso walk (Salt tunes by feel)
const TURN_RATE_DEG = 540 // deg/s facing turn (move script param)

const scene = {
  version: 3,
  nextEntityId: 100,
  materials: {
    ground: { type: 'standard', color: '#77804f', roughness: 0.95, metalness: 0 },
    crate: { type: 'standard', color: '#8a6b45', roughness: 0.85, metalness: 0 },
    slab: { type: 'standard', color: '#9a958a', roughness: 0.9, metalness: 0 },
  },
  // Physics world (zone pattern): declared => the build vendors rapier.
  physics: { gravity: { x: 0, y: -20, z: 0 } },
  entities: [
    {
      id: 'ground',
      name: 'ground (60 m test field)',
      tags: ['floor'],
      components: {
        transform: { x: 0, y: -0.05, z: 0, scale: [60, 0.1, 60] },
        render: { mesh: 'box', material: 'ground', castShadow: false, receiveShadow: true },
        // Static body (floor tag + collider). Half-extents unscaled/world.
        collider: { shape: 'box', hx: 30, hy: 0.05, hz: 30 },
      },
    },
    {
      id: 'wren-physics',
      name: 'Wren physics proxy (collider-only, never drawn)',
      components: {
        transform: { x: 0, y: WREN_Y, z: 0 },
        // NO render component: visible:false on a parent would hide the
        // visual child (ancestor-visibility propagation); no render at all
        // hides nothing, and a collider-only entity is never drawn (PROXY
        // TRAP note above).
        // Pill bottom at the raw-geometry feet => controller-grounded pose
        // is exactly y=0.87 (LOCOMOTION NOTE).
        collider: {
          shape: 'pill',
          radius: PILL_RADIUS,
          height: PILL_HEIGHT,
          center: [0, PILL_CENTER_Y, 0],
        },
        'character-controller': {
          moveSpeed: MOVE_SPEED,
          slopeLimitDeg: 50,
          stepHeight: 0.35,
          snapDist: 0.3,
        },
        // The builtin driver, alone on the proxy (the move script lives on
        // the visual entity and steers this one by id).
        scripts: [{ name: 'controller' }],
      },
    },
    {
      id: 'wren',
      name: 'Wren (visual, parented to physics proxy)',
      parent: 'wren-physics',
      components: {
        transform: { x: 0, y: 0, z: 0, rot: { x: 0, y: 0, z: 0 } },
        // MANIFEST-ID FORM: bare model refs are removed by the engine —
        // references resolve against assets/manifest.json as "model/<id>"
        // (loud console.error + fallback box on a bare name, proven by probe).
        render: { modelName: 'model/wren', castShadow: true },
        // 'move' steers the proxy (intent by id) + smooth-turns THIS
        // entity's t.rot facing; no body here => the facing persists and
        // the world-cache reads it (LOCOMOTION NOTE).
        scripts: [
          { name: 'move', params: { turnRateDeg: TURN_RATE_DEG, proxy: 'wren-physics' } },
        ],
      },
    },
    {
      id: 'camera',
      name: 'camera (iso follow)',
      layer: 'camera',
      components: {
        transform: { x: 0, y: 0, z: 0 },
        camera: {
          fov: 50,
          near: 0.1,
          far: 300,
          mode: 'third-person-follow',
          focus: 'wren',
          active: true,
          yaw: 45,
          distance: 6,
          height: 7,
        },
      },
    },
    {
      id: 'hemi-light',
      name: 'day hemisphere',
      components: {
        transform: { x: 0, y: 40, z: 0 },
        light: { type: 'hemisphere', color: '#cfe4f5', groundColor: '#77694f', intensity: 1.0 },
      },
    },
    {
      id: 'sun',
      name: 'sun (day key)',
      components: {
        transform: { x: 40, y: 60, z: 20 },
        light: {
          type: 'directional',
          color: '#fff2dc',
          intensity: 2.6,
          castShadow: true,
          shadowMapSize: 2048,
          direction: [-20, -60, -15],
        },
      },
    },
    {
      id: 'crate-1',
      name: 'crate (0.7 m scale ref)',
      components: {
        transform: { x: 1.8, y: 0.35, z: -1.2, scale: [0.7, 0.7, 0.7] },
        render: { mesh: 'box', material: 'crate', castShadow: true, receiveShadow: true },
        collider: { shape: 'box', hx: 0.35, hy: 0.35, hz: 0.35 },
      },
    },
    {
      id: 'crate-2',
      name: 'crate (0.6 m scale ref)',
      components: {
        transform: { x: 2.5, y: 0.3, z: -0.5, scale: [0.6, 0.6, 0.6] },
        render: { mesh: 'box', material: 'crate', castShadow: true, receiveShadow: true },
        collider: { shape: 'box', hx: 0.3, hy: 0.3, hz: 0.3 },
      },
    },
    {
      id: 'slab-1',
      name: 'low slab (1.2 m scale ref)',
      components: {
        transform: { x: -1.7, y: 0.6, z: 0.9, scale: [0.3, 1.2, 2.4] },
        render: { mesh: 'box', material: 'slab', castShadow: true, receiveShadow: true },
        collider: { shape: 'box', hx: 0.15, hy: 0.6, hz: 1.2 },
      },
    },
  ],
}

const out = join(root, 'scenes', 'pipeline-test.json')
writeFileSync(out, JSON.stringify(scene, null, 1) + '\n')
console.log('wrote', out, '— entities:', scene.entities.length)