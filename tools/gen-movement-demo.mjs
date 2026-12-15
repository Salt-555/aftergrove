/**
 * Movement-demo scene generator — deterministic, fixed literals, NO RNG.
 * (Scene-authoring law: scenes are GENERATED ONLY via tools/gen-*.mjs; never
 * hand-edit the JSON. Regenerate + rebuild each iteration.)
 *
 * Emits scenes/movement-demo.json — a purpose-built playground for FEELING the
 * isometric locomotion (phase 2), distinct from the minimal pipeline-test:
 *   - a wide open field with a CLEAR SPAWN RADIUS (>= ~7 m) so the headless
 *     control probe's short walks (W/S/D, <= ~4 m) never clip an obstacle and
 *     the displacement checks stay clean
 *   - obstacles beyond that radius in every direction: crates, pillars, two
 *     low walls forming a corner (sweep-and-slide reference), and a three-riser
 *     staircase climbing to a 0.6 m platform (step-up reference; every riser is
 *     0.2 m, under the controller's 0.35 m stepHeight, so it is climbable)
 *   - Wren as a VISUAL entity parented to an invisible PHYSICS PROXY (the
 *     engine's intended character pattern — see scripts/move.js header)
 *   - the same pinned-yaw iso third-person-follow camera (yaw 45, distance 6,
 *     height 7, fov 50 -> ~49° down-look) and day hemisphere + sun as
 *     pipeline-test, so the two scenes read identically apart from content
 *
 * GROUNDING (unchanged from pipeline-test): the instanced model draw path
 * renders RAW geometry x baseScale and BYPASSES placeModelOnGround centering.
 * Wren's raw GLB feet sit at y=-0.435; manifest scale 2 -> entity y=+0.87.
 *
 * PROXY (unchanged): 'wren-physics' carries NO render component — a parent's
 * visible:false would hide the visual child via ancestor-visibility
 * propagation; a collider-only entity is never drawn.
 */
import { writeFileSync, mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
mkdirSync(join(root, 'scenes'), { recursive: true })

const WREN_SCALE = 2
const WREN_FEET_RAW = -0.435
const WREN_Y = -(WREN_FEET_RAW * WREN_SCALE) // +0.87

// Locomotion constants (tunables live on the scene components/scripts).
const PILL_RADIUS = 0.35
const PILL_HEIGHT = 1.8
const PILL_CENTER_Y = WREN_FEET_RAW * WREN_SCALE + PILL_HEIGHT / 2 // +0.03
const MOVE_SPEED = 3.4
const TURN_RATE_DEG = 540

// A box entity helper: render mesh + a matching world-unit box collider.
// Analytic collider dims are UNSCALED world units (transform.scale sizes only
// the render mesh), so hx/hy/hz = the full half-extents in world space.
function box(id, name, x, y, z, sx, sy, sz, material, opts = {}) {
  return {
    id,
    name,
    components: {
      transform: { x, y, z, scale: [sx, sy, sz] },
      render: { mesh: 'box', material, castShadow: opts.castShadow !== false, receiveShadow: true },
      collider: { shape: 'box', hx: sx / 2, hy: sy / 2, hz: sz / 2 },
    },
  }
}

const scene = {
  version: 3,
  nextEntityId: 100,
  materials: {
    ground: { type: 'standard', color: '#77804f', roughness: 0.95, metalness: 0 },
    crate: { type: 'standard', color: '#8a6b45', roughness: 0.85, metalness: 0 },
    pillar: { type: 'standard', color: '#6f6a5e', roughness: 0.7, metalness: 0.1 },
    wall: { type: 'standard', color: '#9a958a', roughness: 0.9, metalness: 0 },
    step: { type: 'standard', color: '#a8a294', roughness: 0.9, metalness: 0 },
  },
  physics: { gravity: { x: 0, y: -20, z: 0 } },
  entities: [
    {
      id: 'ground',
      name: 'ground (60 m demo field)',
      tags: ['floor'],
      components: {
        transform: { x: 0, y: -0.05, z: 0, scale: [60, 0.1, 60] },
        render: { mesh: 'box', material: 'ground', castShadow: false, receiveShadow: true },
        collider: { shape: 'box', hx: 30, hy: 0.05, hz: 30 },
      },
    },
    {
      id: 'wren-physics',
      name: 'Wren physics proxy (collider-only, never drawn)',
      components: {
        transform: { x: 0, y: WREN_Y, z: 0 },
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
        scripts: [{ name: 'controller' }],
      },
    },
    {
      id: 'wren',
      name: 'Wren (visual, parented to physics proxy)',
      parent: 'wren-physics',
      components: {
        transform: { x: 0, y: 0, z: 0, rot: { x: 0, y: 0, z: 0 } },
        render: { modelName: 'model/wren', castShadow: true },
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
          // The engine default directional frustum is ±256 world units — at 2048
          // that is ~0.25 m/shadow-texel, so object shadows render as chunky
          // blurred blobs that shimmer (crawl) as the PCF taps shift while the
          // character walks. Tighten the frustum to the caster field: ±24 over
          // 2048 = ~0.023 m/texel (~11x denser) — the engine's own documented
          // shimmer/crawling-edge fix. A tighter filter radius keeps the edges
          // crisp so they pixelate cleanly at the locked 640x360 instead of
          // smearing into a low-res gradient.
          shadowExtent: 24,
          shadowRadius: 0.5,
          direction: [-20, -60, -15],
        },
      },
    },

    // --- Crates (scale + slide reference), spread beyond the spawn radius ---
    box('crate-1', 'crate 0.7 m (NE)', 7, 0.35, -3, 0.7, 0.7, 0.7, 'crate'),
    box('crate-2', 'crate 0.6 m (NW)', -6, 0.3, 5, 0.6, 0.6, 0.6, 'crate'),
    box('crate-3', 'crate 0.8 m (SW)', -8, 0.4, -5, 0.8, 0.8, 0.8, 'crate'),
    box('crate-4', 'crate 0.65 m (N)', 3, 0.325, 9, 0.65, 0.65, 0.65, 'crate'),

    // --- Pillars (tall slide reference) ---
    box('pillar-1', 'pillar (W)', -9, 0.9, -1, 0.4, 1.8, 0.4, 'pillar'),
    box('pillar-2', 'pillar (E)', 9, 0.9, 4, 0.4, 1.8, 0.4, 'pillar'),

    // --- Two low walls forming an open corner (slide-along reference) ---
    box('wall-n', 'low wall (N)', 0, 0.4, -10, 4, 0.8, 0.3, 'wall'),
    box('wall-w', 'low wall (W)', -10, 0.4, 0, 0.3, 0.8, 4, 'wall'),

    // --- Staircase climbing to a 0.6 m platform (step-up reference). ---
    // Three 0.2 m risers (under the 0.35 m stepHeight) -> climbable.
    box('stair-1', 'stair riser 1 (0.2 m)', 7, 0.1, 9, 1.6, 0.2, 1.0, 'step'),
    box('stair-2', 'stair riser 2 (0.4 m)', 7, 0.2, 7.8, 1.6, 0.4, 1.0, 'step'),
    box('platform', 'platform (0.6 m top)', 7, 0.3, 6.3, 2.4, 0.6, 2.0, 'step'),
  ],
}

const out = join(root, 'scenes', 'movement-demo.json')
writeFileSync(out, JSON.stringify(scene, null, 1) + '\n')
console.log('wrote', out, '— entities:', scene.entities.length)