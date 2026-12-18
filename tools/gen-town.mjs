/**
 * Town scene generator — Aftergrove town hub.  DETERMINISTIC, fixed literals,
 * NO main-stream RNG (terrain uses the engine's seeded valueNoiseHeight, a pure
 * function of (x,z,seed) — not a placement draw).
 *
 * Scene-authoring law: scenes are GENERATED ONLY via tools/gen-*.mjs; never
 * hand-edit the JSON. Regenerate + rebuild each iteration.
 *
 * ── LAYOUT (roads & walkways FIRST, buildings SECOND, empty lots THIRD) ──────
 * A small dusty desert town on a FLAT SHELF carved out of rolling landscape:
 *   - A central paved PLAZA (the town square) at (20,20).
 *   - FOUR road stubs radiating N/S/E/W from the plaza edges (asphalt), each
 *     flanked by concrete SIDEWALKS. This is the street spine, laid first.
 *   - SEVEN Sculta buildings seated to FACE THE STREET they front: each facade
 *     points at the road it borders (~2 m back from that road's sidewalk), not
 *     at the camera. Buildings are render-only (no collider).
 *   - FIVE reserved EMPTY LOTS (graded concrete pads + corner survey stakes)
 *     for future Sculta builds. Each lot is a SQUARE pad; with ~1 m clearance
 *     each side an axis-aligned (street-facing) build fits up to (s-2) x (s-2).
 *     The lot schedule is printed at the end of this generator's run.
 *
 * ── TERRAIN ─────────────────────────────────══════════════════════════════════
 * A 220x220 heightfield (render-only, NO collider) uses the engine's own
 * terrain tool (valueNoiseHeight) for an interesting landscape: a flat walkable
 * shelf under the town, SE-weighted rolling hills, a dry wash carving the SE
 * backdrop, and a rim lift that hides the heightfield edge. Walkability does
 * NOT ride the heightfield (the built-in controller AABB-approximates terrain
 * to its MAX height) — a separate flat COLLIDER slab + 4 invisible walls keep
 * Wren on the shelf. The slab is collider-only (never drawn); the terrain is
 * render-only (never walked).
 *
 * ── GROUNDING ─────────────────────────────────════════════════════════════════
 * Instanced model draws render RAW geometry x baseScale and BYPASS
 * placeModelOnGround. Sculta building GLBs are baked seated (min y ~ -0.12,
 * their own concrete pad dipping below grade), so each sits at y=0. The gas
 * (yMin 0.00, no baked pad) gets a scene foundation pad. Wren: raw feet -0.435
 * x manifest scale 2 -> physics-proxy y=+0.87.
 *
 * ── ENTITY BUDGET (itemized; 336 total, under nextEntityId 600) ─────────────
 *   Spine (80): terrain 1 | floor slab 1 | walls 4 | plaza 1 | roads 4 |
 *     sidewalks 8 | buildings 12 (7 street + 5 hero lot fills) | gas foundation 1 |
 *     lot pads 5 | survey stakes 20 | streetlights 12 | clutter 6 | wren 2 |
 *     camera 1 | lights 2.
 *   Infill (59) — per-item record is the INFILL array: 4 plaza stalls x9 = 36 |
 *     water tower x15 | schoolyard 8.
 *   Wave 1 street life (83) — per-item record is the WAVE1 array: 5 vehicles
 *     x6 = 30 | 7 furniture (2 benches x4, 2 hydrants x2, 2 bins x1, mailbox
 *     x2) = 16 | 4 crossings x5 = 20 | 3 clutter clusters 6+6+5 = 17.
 *   Wave 2 districts & landmarks (50) — per-item record is the WAVE2 array:
 *     fountain 5 | tank farm 9 | 3 billboards x4 = 12 | 2 homesteads x12 = 24.
 *   Wave 3 perimeter wall (64) — per-item record is wave3Rendered: 4 sides x
 *     (2 runs x 7 segments + 1 gate) = 60 | 4 corner piers. Parametric Sculta
 *     kit; the fit is owned by tools/sculta/build-wall-kit.mjs.
 *   Wave 4 hero lot fills (5) — BUILDINGS tail: schoolhouse | woodwork | clinic |
 *     forge | cottage. Sculta CSG baked seated (yMin -0.12); bx/bz = glTF-local
 *     bbox centers so the assert rect is the true world footprint.
 *   Reserved margin: 600 - 336 = 264 numeric ids — wave 4 removed 63 provisional
 *     infill entities and added 5 hero builds (net -58).
 */
import { writeFileSync, mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
mkdirSync(join(root, 'scenes'), { recursive: true })

// Engine's own terrain tool (Node-safe deep import; terrain-gen.js pulls in
// only terrain-math.js + prng.js, no three/DOM). This is the "terrain tool".
const terrainGen = pathToFileURL(join(root, 'node_modules', 'lylla-engine', 'src', 'terrain', 'terrain-gen.js')).href
const { valueNoiseHeight } = await import(terrainGen)

// ════════════════════════════ CONSTANTS ════════════════════════════════════
const TOWN_CX = 20, TOWN_CZ = 20          // plaza / town centre
const WREN_SCALE = 2
const WREN_FEET_RAW = -0.435
const WREN_Y = -(WREN_FEET_RAW * WREN_SCALE)            // +0.87
const PILL_RADIUS = 0.35
const PILL_HEIGHT = 1.8
const PILL_CENTER_Y = WREN_FEET_RAW * WREN_SCALE + PILL_HEIGHT / 2  // +0.03
const MOVE_SPEED = 3.4
const TURN_RATE_DEG = 540

// Walkable slab extent (the town). Walls sit on these edges.
const SLAB_MIN = -32, SLAB_MAX = 72
const SLAB_C = (SLAB_MIN + SLAB_MAX) / 2               // 20
const SLAB_HALF = (SLAB_MAX - SLAB_MIN) / 2            // 52

// Terrain
const TERRAIN_SIZE = 220
const TERRAIN_SEGS = 100                 // ~2.2 m/quad (low-poly fits the pixelated look)
const TERRAIN_SEED = 1337
const SHELF_R = 55                       // flat shelf half-width about the town centre
const BLEND = 18                         // shelf -> hills blend width
// Facade orientations. A building model's native front faces +Z (south); rotY rotates
// it. Facade direction at rotY=th is (sin th, cos th) in (X,Z): 0=+Z(south), PI/2=+X(east),
// PI=-Z(north), -PI/2=-X(west). Buildings are seated to FACE THE STREET they front.
const FACE_S = 0
const FACE_E = Math.PI / 2
const FACE_N = Math.PI
const FACE_W = -Math.PI / 2

// ════════════════════════════ HELPERS ══════════════════════════════════════
const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x)
const smoothstep = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t) }

// A building entity: render-only (no collider) GLB model seated at y.
function building(id, name, modelName, x, z, rotY = FACE_S, scale = 1, materialParts = null, y = 0) {
  return {
    id, name,
    components: {
      transform: { x, y, z, scale: [scale, scale, scale], rot: { x: 0, y: rotY, z: 0 } },
      render: { modelName, castShadow: true, receiveShadow: true, ...(materialParts ? { materialParts } : {}) },
    },
  }
}
// A foundation pad: thin slab a little larger than the footprint, seats the base.
function foundation(id, x, z, sx, sz) {
  return {
    id, name: id + ' (foundation)',
    components: {
      transform: { x, y: 0.035, z, scale: [sx, 0.07, sz] },
      render: { mesh: 'box', material: 'concrete', castShadow: false, receiveShadow: true },
    },
  }
}
// A box prop (streetlight, crate, barrel, survey stake). y is the CENTER height.
function prop(id, name, x, y, z, sx, sy, sz, material, rotY = 0) {
  return {
    id, name,
    components: {
      transform: { x, y, z, scale: [sx, sy, sz], rot: { x: 0, y: rotY, z: 0 } },
      render: { mesh: 'box', material, castShadow: true, receiveShadow: true },
    },
  }
}
// A flat render overlay (plaza / road / sidewalk / lot pad). y = centre, th = thickness.
function slab(id, name, x, z, sx, sz, material, y, th) {
  return {
    id, name,
    components: {
      transform: { x, y, z, scale: [sx, th, sz] },
      render: { mesh: 'box', material, castShadow: false, receiveShadow: true },
    },
  }
}
// A collider-only entity (never drawn): the walkable floor + invisible walls.
function colliderOnly(id, name, x, y, z, shape, tags = []) {
  return { id, name, ...(tags.length ? { tags } : {}), components: { transform: { x, y, z, scale: [1, 1, 1] }, collider: shape } }
}

// ════════════════════════════ TERRAIN FIELD ═════════════════════════════════
// Deliberate landforms: distinct hills/mesas OUTSIDE the flat town shelf, so the
// landscape reads as varied desert badlands rather than one blob. [x, z, radius, height]
// Placed around the town (N/NE/E/SE/S/W/NW) at d>~60 so the t-mask keeps town flat.
const HILLS = [
  [92, 88, 26, 11],    // SE massif (dramatic backdrop)
  [76, 102, 18, 8],    // SE secondary peak (breaks the massif into a ridge)
  [102, 58, 16, 7],    // east ridge
  [16, -64, 22, 7],    // north hill
  [-50, 30, 20, 6],    // west mesa
  [30, 94, 20, 7],     // south hill
  [-42, -52, 18, 5],   // NW knoll
]
// Landscape height at world (wx,wz): 0 on the flat town shelf; distinct hills,
// base undulation and a steep-walled dry wash outside it; subtle rim at the edge.
function terrainHeight(wx, wz) {
  const lx = wx - TOWN_CX, lz = wz - TOWN_CZ
  const d = Math.max(Math.abs(lx), Math.abs(lz))          // square distance from town centre
  const t = smoothstep(SHELF_R, SHELF_R + BLEND, d)       // 0 on shelf -> 1 in the hills
  if (t <= 0) return 0
  const se = clamp01((lx + lz) / 130 + 0.5)
  // Base undulation (texture only; the hills + wash carry the character).
  const amp = 1.5 + 3.0 * se * se
  let h = valueNoiseHeight(wx, wz, {
    seed: TERRAIN_SEED, frequency: 0.02, amplitude: amp, octaves: 4,
    persistence: 0.5, lacunarity: 2.0, minAltitude: -amp, maxAltitude: amp,
  })
  h *= t
  // Distinct hills/mesas (Gaussian mounds), masked to stay off the town shelf.
  for (const [hx, hz, hr, hh] of HILLS) {
    const dx = wx - hx, dz = wz - hz
    h += hh * Math.exp(-(dx * dx + dz * dz) / (hr * hr)) * t
  }
  // Dry wash: a channel that CUTS to a flat bed (lerp toward bed level), so it reads
  // as a gully even where it crosses hill flanks. Meanders through the SE.
  const washC = 0.5 * lx + 40 + 9 * Math.sin(lx * 0.04)   // centreline lz for this lx
  const dw = Math.abs(lz - washC)
  if (dw < 12 && lx > 0 && lx < 108) {
    const m = (1 - smoothstep(4, 12, dw)) * t             // 1 on the bed -> 0 at the rims
    h = h * (1 - m) + (-1.5) * m
  }
  // Subtle rim lift near the terrain edge hides the heightfield boundary.
  const rim = smoothstep(92, 108, d)
  h += rim * (1.5 + 1.5 * se)
  return h
}
function buildTerrain() {
  const n = TERRAIN_SEGS + 1
  const step = TERRAIN_SIZE / TERRAIN_SEGS
  const heights = new Array(n * n)
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      // Row 0 = -size/2 Z edge, col 0 = -size/2 X edge (engine convention),
      // centred on the terrain entity's transform (TOWN_CX, TOWN_CZ).
      const wx = TOWN_CX - TERRAIN_SIZE / 2 + c * step
      const wz = TOWN_CZ - TERRAIN_SIZE / 2 + r * step
      heights[r * n + c] = Math.round(terrainHeight(wx, wz) * 1000) / 1000
    }
  }
  return { size: TERRAIN_SIZE, segments: TERRAIN_SEGS, heights }
}

// ════════════════════════════ LAYOUT DATA ═══════════════════════════════════
// Street spine (laid FIRST). Plaza + 4 radiating road stubs + flanking sidewalks.
const PLAZA = { x: TOWN_CX, z: TOWN_CZ, sx: 22, sz: 22 }               // X[9,31] Z[9,31]
const ROAD_W = 8, WALK_W = 2.5
const ROADS = [
  { id: 'road-n', x: TOWN_CX, z: -11.5, sx: ROAD_W, sz: 41 },          // X[16,24] Z[-32,9]
  { id: 'road-s', x: TOWN_CX, z: 51.5, sx: ROAD_W, sz: 41 },           // X[16,24] Z[31,72]
  { id: 'road-w', x: -11.5, z: TOWN_CZ, sx: 41, sz: ROAD_W },          // X[-32,9] Z[16,24]
  { id: 'road-e', x: 51.5, z: TOWN_CZ, sx: 41, sz: ROAD_W },           // X[31,72] Z[16,24]
]
const WALKS = [
  { id: 'walk-n-w', x: 14.75, z: -11.5, sx: WALK_W, sz: 41 },          // west side of road-n
  { id: 'walk-n-e', x: 25.25, z: -11.5, sx: WALK_W, sz: 41 },
  { id: 'walk-s-w', x: 14.75, z: 51.5, sx: WALK_W, sz: 41 },
  { id: 'walk-s-e', x: 25.25, z: 51.5, sx: WALK_W, sz: 41 },
  { id: 'walk-w-n', x: -11.5, z: 14.75, sx: 41, sz: WALK_W },          // north side of road-w
  { id: 'walk-w-s', x: -11.5, z: 25.25, sx: 41, sz: WALK_W },
  { id: 'walk-e-n', x: 51.5, z: 14.75, sx: 41, sz: WALK_W },
  { id: 'walk-e-s', x: 51.5, z: 25.25, sx: 41, sz: WALK_W },
]

// Buildings (placed SECOND), seated to FACE THE STREET they front. Each sits ~2 m
// back from its road's sidewalk, facade toward the asphalt. footprint fw/fd = measured
// model-space XZ (measure-footprints.mjs); native front is +Z, rotated by rotY.
// Street each faces: road-n/s run N-S (x 16..24), road-w/e run E-W (z 16..24).
const BUILDINGS = [
  // West side of road-n, facing east across the sidewalk.
  { id: 'b-radio',  name: 'radio station (Sculta CSG)',    model: 'model/radio_sculta',       x: 8,   z: -20, rotY: FACE_E, fw: 7.0,   fd: 7.0 },
  // North side of road-w, facing south across the sidewalk.
  { id: 'b-diner',  name: 'diner (Sculta CSG)',            model: 'model/diner_sculta',       x: -12, z: 5,   rotY: FACE_S, fw: 17.0,  fd: 13.0 },
  // North side of road-e, facing south across the sidewalk.
  { id: 'b-store',  name: 'general store (Sculta CSG)',    model: 'model/store_sculta',       x: 50,  z: 6,   rotY: FACE_S, fw: 11.25, fd: 10.41 },
  // East side of road-n (landmark), facing west across the sidewalk.
  { id: 'b-motel',  name: 'motel (Sculta CSG, landmark)',  model: 'model/motel_sculta',       x: 35,  z: -16, rotY: FACE_W, fw: 17.0,  fd: 13.5 },
  // South side of road-w, facing north across the sidewalk.
  { id: 'b-gas',    name: 'gas station (Sculta CSG)',      model: 'model/gas_station_sculta', x: -12, z: 34,  rotY: FACE_N, fw: 11.02, fd: 11.72 },
  // West side of road-s, facing east across the sidewalk.
  { id: 'b-bar',    name: 'bar / cantina (Sculta CSG)',    model: 'model/bar_sculta',         x: 5,   z: 55,  rotY: FACE_E, fw: 13.0,  fd: 12.5 },
  // South side of road-e, facing north across the sidewalk.
  { id: 'b-garage', name: 'Rustline Garage (Sculta CSG)',  model: 'model/fortified_garage',   x: 52,  z: 36,  rotY: FACE_N, fw: 17.0,  fd: 15.0 },
  // ── Wave 4: hero lot fills (Sculta CSG, baked seated at yMin -0.12). ──
  // bx/bz = the model's glTF-local bbox center, so the assert rect (localRect
  // branch below) is the TRUE world footprint; (x,z) is the model origin that
  // lands each bbox center on its lot. School is the exception: its porch front
  // sits 1.75 m from the yard-l fence (front z -11.65 -> z -18.9).
  { id: 'b-school',   name: 'schoolhouse (Sculta CSG)', model: 'model/schoolhouse_sculta', x: -20,    z: -18.9,  rotY: FACE_S, fw: 13.6, fd: 11.85, bx: 0,    bz: 1.325,  lot: 'lot-l' },
  { id: 'b-woodwork', name: 'woodwork (Sculta CSG)',    model: 'model/woodwork_sculta',    x: 49.45,  z: -20.95, rotY: FACE_S, fw: 12.5, fd: 9.3,   bx: 0.55, bz: 0.95,   lot: 'lot-m' },
  { id: 'b-clinic',   name: 'clinic (Sculta CSG)',      model: 'model/clinic_sculta',      x: 33.325, z: 52,     rotY: FACE_W, fw: 7.1,  fd: 8.45,  bx: 0,    bz: -1.175, lot: 'lot-m2' },
  { id: 'b-forge',    name: 'forge (Sculta CSG)',       model: 'model/forge_sculta',       x: 55,     z: 55.02,  rotY: FACE_N, fw: 6.6,  fd: 6.64,  bx: 0,    bz: 0.02,   lot: 'lot-s' },
  { id: 'b-cottage',  name: 'cottage (Sculta CSG)',     model: 'model/cottage_sculta',     x: 3,      z: 33.65,  rotY: FACE_N, fw: 6.5,  fd: 6.1,   bx: 0,    bz: 0.65,   lot: 'lot-xs' },
]
const GARAGE_PARTS = {
  shop_walls: 'stucco', shop_parapet: 'stucco', shop_patches: 'rust_metal', shop_roof: 'rust_metal',
  shop_ribs_front: 'rust_metal', shop_ribs_left: 'rust_metal', shop_ribs_right: 'rust_metal',
  rollup_door: 'rust_metal', shack_walls: 'wood_planks', shack_roof: 'rust_metal', shack_fascia: 'wood_planks',
  shack_trim: 'wood_planks', fence_panels: 'wood_planks', chimney: 'rust_metal', gutter: 'rust_metal', downspout: 'rust_metal',
}

// Lots (THIRD). All five pads are now occupied by the wave-4 hero Sculta builds
// (BUILDINGS tail); the pads stay as the graded apron under each build and the
// stakes mark the corners. Builds face the street (axis-aligned), so with ~1 m
// clearance/side a build fits up to (s-2) x (s-2). Positions verified clear of
// the re-seated buildings by the assertion.
const LOTS = [
  { id: 'lot-l',  x: -20,  z: -14, s: 20, cls: 'large',  note: 'max ~18x18' },
  { id: 'lot-m',  x: 50,   z: -20, s: 16, cls: 'medium', note: 'max ~14x14' },
  { id: 'lot-m2', x: 34.5, z: 52,  s: 15, cls: 'medium', note: 'max ~13x13' },
  { id: 'lot-s',  x: 55,   z: 55,  s: 13, cls: 'small',  note: 'max ~11x11' },
  { id: 'lot-xs', x: 3,    z: 33,  s: 11, cls: 'shack',  note: 'max ~9x9' },
]

// ════════════════════════════ INFILL & VARIETY ═══════════════════════════════
// Procedural structures that fill out the town and add variety: market stalls on
// the square, adobe shacks/shops along the streets, a water tower, fenced yards,
// and provisional builds seated on the reserved lots (sized to fit, so a Sculta
// hero build can replace them later). Composed from box primitives with varied
// sizes/materials so the town reads lived-in, not cloned.

// local (lx,lz) -> world (wx,wz) for a structure anchored at (x,z), rotated rotY.
const lw = (x, z, lx, lz, rotY) => {
  const c = Math.cos(rotY), s = Math.sin(rotY)
  return [x + lx * c + lz * s, z - lx * s + lz * c]
}
// rotY that makes a structure's local +Z face the point (tx,tz) from (x,z).
const faceTo = (x, z, tx, tz) => Math.atan2(tx - x, tz - z)
// A box entity: structure at (x,z,rotY), local center (lx,ly,lz), size, material.
function ibox(id, name, x, z, rotY, lx, ly, lz, sx, sy, sz, material) {
  const [wx, wz] = lw(x, z, lx, lz, rotY)
  return prop(id, name, wx, ly, wz, sx, sy, sz, material, rotY)
}
// Axis-aligned world AABB of a local rect (cx,cz,w,d) rotated by rotY about (x,z).
function localRect(x, z, rotY, cx, cz, w, d) {
  const pts = [[-w / 2, -d / 2], [w / 2, -d / 2], [-w / 2, d / 2], [w / 2, d / 2]]
    .map(([lx, lz]) => lw(x, z, cx + lx, cz + lz, rotY))
  return { x0: Math.min(...pts.map((p) => p[0])), x1: Math.max(...pts.map((p) => p[0])),
           z0: Math.min(...pts.map((p) => p[1])), z1: Math.max(...pts.map((p) => p[1])) }
}

// Market stall: 4 posts + canopy + valance + counter + goods. Front faces local +Z.
function renderStall(p) {
  const { id, x, z, rotY, mat } = p
  const w = p.w ?? 3.4, d = p.d ?? 2.6, h = 2.7
  const ents = []
  const px = w / 2 - 0.15, pz = d / 2 - 0.15
  ;[[-px, -pz], [px, -pz], [-px, pz], [px, pz]].forEach(([lx, lz], i) =>
    ents.push(ibox(`${id}-post${i}`, 'market stall post', x, z, rotY, lx, h / 2, lz, 0.16, h, 0.16, 'wood')))
  ents.push(ibox(`${id}-canopy`, 'market stall canopy', x, z, rotY, 0, h + 0.08, 0, w + 0.7, 0.14, d + 0.7, mat))
  ents.push(ibox(`${id}-valance`, 'market stall valance', x, z, rotY, 0, h - 0.3, d / 2 + 0.32, w + 0.7, 0.55, 0.08, mat))
  ents.push(ibox(`${id}-counter`, 'market stall counter', x, z, rotY, 0, 0.5, d / 2 - 0.45, w - 0.5, 1.0, 0.7, 'wood_planks'))
  ents.push(ibox(`${id}-goods1`, 'stall goods', x, z, rotY, -w / 4, 1.15, d / 2 - 0.45, 0.5, 0.3, 0.4, 'rust'))
  ents.push(ibox(`${id}-goods2`, 'stall goods', x, z, rotY, w / 4, 1.1, d / 2 - 0.45, 0.4, 0.26, 0.5, 'wood'))
  return { ents, rects: [localRect(x, z, rotY, 0, 0, w + 0.7, d + 0.7)] }
}

// Adobe shack: walls + flat roof + parapet + door + window; optional front awning.
// Front (door/window) faces local +Z.
function renderShack(p) {
  const { id, x, z, rotY, w, d, h } = p
  const wall = p.wall ?? 'adobe', roof = p.roof ?? 'rust_metal'
  const ents = []
  ents.push(ibox(`${id}-walls`, p.name ?? 'shack walls', x, z, rotY, 0, h / 2, 0, w, h, d, wall))
  ents.push(ibox(`${id}-roof`, 'flat roof', x, z, rotY, 0, h + 0.1, 0, w + 0.5, 0.2, d + 0.5, roof))
  ents.push(ibox(`${id}-parapet`, 'roof parapet', x, z, rotY, 0, h + 0.42, -d / 2 - 0.17, w + 0.5, 0.45, 0.16, wall))
  ents.push(ibox(`${id}-door`, 'door', x, z, rotY, 0, 1.0, d / 2 + 0.03, 1.0, 2.0, 0.1, 'dark_wood'))
  ents.push(ibox(`${id}-win`, 'window', x, z, rotY, w / 3, 1.6, d / 2 + 0.03, 0.8, 0.8, 0.1, 'pole'))
  let rectD = d + 0.5, rectZ = 0
  if (p.awning) {
    const aw = w * 0.8, ad = 1.6, ah = 2.4
    ;[[-aw / 2, d / 2 + ad], [aw / 2, d / 2 + ad]].forEach(([lx, lz], i) =>
      ents.push(ibox(`${id}-awpost${i}`, 'awning post', x, z, rotY, lx, ah / 2, lz, 0.14, ah, 0.14, 'wood')))
    ents.push(ibox(`${id}-awning`, 'awning', x, z, rotY, 0, ah, d / 2 + ad / 2, aw + 0.4, 0.1, ad + 0.3, p.awning))
    rectD += 1.9; rectZ += 0.95
  }
  return { ents, rects: [localRect(x, z, rotY, 0, rectZ, w + 0.5, rectD)] }
}

// Water tower: 4 legs + bands + tank + spout. Height variety / desert landmark.
function renderWaterTower(p) {
  const { id, x, z } = p
  const b = 4.5, H = 9, lx = b / 2 - 0.35
  const ents = []
  ;[[-lx, -lx], [lx, -lx], [-lx, lx], [lx, lx]].forEach(([ax, az], i) =>
    ents.push(ibox(`${id}-leg${i}`, 'tower leg', x, z, 0, ax, H / 2, az, 0.3, H, 0.3, 'wood')))
  for (const [j, y] of [[0, H * 0.4], [1, H * 0.75]].entries()) {
    ents.push(ibox(`${id}-bn${j}`, 'tower band', x, z, 0, 0, y, -lx, b, 0.14, 0.14, 'wood'))
    ents.push(ibox(`${id}-bs${j}`, 'tower band', x, z, 0, 0, y, lx, b, 0.14, 0.14, 'wood'))
    ents.push(ibox(`${id}-bw${j}`, 'tower band', x, z, 0, -lx, y, 0, 0.14, 0.14, b, 'wood'))
    ents.push(ibox(`${id}-be${j}`, 'tower band', x, z, 0, lx, y, 0, 0.14, 0.14, b, 'wood'))
  }
  ents.push(ibox(`${id}-tank`, 'water tank', x, z, 0, 0, H + 1.1, 0, b + 0.6, 2.2, b + 0.6, 'rust_metal'))
  ents.push(ibox(`${id}-cap`, 'tank cap', x, z, 0, 0, H + 2.35, 0, b - 1.2, 0.35, b - 1.2, 'rust'))
  ents.push(ibox(`${id}-spout`, 'spout', x, z, 0, 0, H - 0.5, b / 2 + 0.4, 0.25, 0.25, 1.2, 'rust'))
  return { ents, rects: [localRect(x, z, 0, 0, 0, b + 0.6, b + 0.6)] }
}

// Fenced yard: perimeter fence panels (gate gap on +Z) + crates/barrels.
function renderYard(p) {
  const { id, x, z, rotY, w, d } = p
  const ft = 0.12, fh = 1.4, gw = 2.6
  const ents = []
  ents.push(ibox(`${id}-fn`, 'fence', x, z, rotY, 0, fh / 2, -d / 2, w, fh, ft, 'wood_planks'))
  const segW = (w - gw) / 2
  ents.push(ibox(`${id}-fs1`, 'fence', x, z, rotY, -(gw / 2 + segW / 2), fh / 2, d / 2, segW, fh, ft, 'wood_planks'))
  ents.push(ibox(`${id}-fs2`, 'fence', x, z, rotY, (gw / 2 + segW / 2), fh / 2, d / 2, segW, fh, ft, 'wood_planks'))
  ents.push(ibox(`${id}-fe`, 'fence', x, z, rotY, w / 2, fh / 2, 0, ft, fh, d, 'wood_planks'))
  ents.push(ibox(`${id}-fw`, 'fence', x, z, rotY, -w / 2, fh / 2, 0, ft, fh, d, 'wood_planks'))
  ents.push(ibox(`${id}-crate1`, 'crate', x, z, rotY, -w / 4, 0.45, -d / 6, 0.9, 0.9, 0.9, 'wood'))
  ents.push(ibox(`${id}-crate2`, 'crate', x, z, rotY, -w / 4 + 1.0, 0.4, -d / 6 + 0.9, 0.8, 0.8, 0.8, 'wood'))
  ents.push(ibox(`${id}-barrel1`, 'barrel', x, z, rotY, w / 4, 0.5, d / 6, 0.7, 1.0, 0.7, 'rust'))
  return { ents, rects: [localRect(x, z, rotY, 0, 0, w + 0.3, d + 0.3)] }
}

function renderInfill(p) {
  switch (p.type) {
    case 'stall': return renderStall(p)
    case 'shack': return renderShack(p)
    case 'watertower': return renderWaterTower(p)
    case 'yard': return renderYard(p)
    default: throw new Error('unknown infill type: ' + p.type)
  }
}

// Infill placements. Stalls face the square; lot builds face their nearest street.
const INFILL = [
  // ── Plaza market: stalls in the four corner pockets, fronts to the square ──
  { type: 'stall', id: 'stall-nw', x: 12.5, z: 12.5, rotY: faceTo(12.5, 12.5, 20, 20), mat: 'canvas_red' },
  { type: 'stall', id: 'stall-ne', x: 27.5, z: 12.5, rotY: faceTo(27.5, 12.5, 20, 20), mat: 'canvas_teal' },
  { type: 'stall', id: 'stall-sw', x: 12.5, z: 27.5, rotY: faceTo(12.5, 27.5, 20, 20), mat: 'canvas_tan' },
  { type: 'stall', id: 'stall-se', x: 27.5, z: 27.5, rotY: faceTo(27.5, 27.5, 20, 20), mat: 'canvas_red' },

  // ── Water tower: SW industrial cluster beside the gas ──
  { type: 'watertower', id: 'wtower', x: -24, z: 44 },

  // ── Schoolyard for b-school — the only provisional build that survived wave 4.
  // Every other lot build was replaced by its Sculta hero (see BUILDINGS tail).
  { type: 'yard', id: 'yard-l', x: -20, z: -7, rotY: 0, w: 14, d: 5.5 },
]
const infillRendered = INFILL.map((p) => ({ id: p.id, ...renderInfill(p) }))

// ════════════════════════════ WAVE 1 — STREET LIFE ════════════════════════════
// Ground-level density so the streets read as streets: parked vehicles, street
// furniture, zebra crossings at the plaza junctions, and dense clutter clusters.
// Box-composed from the infill primitives; fixed literals, no RNG.

// Parked vehicle, front toward local +Z. type 'car' or default 'truck'.
function renderVehicle(p) {
  const { id, x, z, rotY } = p
  const car = p.kind === 'car'
  const col = p.color ?? 'rust'
  const ents = []
  const wx = car ? 0.85 : 1.0, wz = car ? 1.3 : 1.7
  const wy = car ? 0.3 : 0.4, ws = car ? 0.25 : 0.3, wh = car ? 0.6 : 0.8
  ;[[-wx, wz], [wx, wz], [-wx, -wz], [wx, -wz]].forEach(([lx, lz], i) =>
    ents.push(ibox(`${id}-wh${i}`, 'wheel', x, z, rotY, lx, wy, lz, ws, wh, ws, 'pole')))
  if (car) {
    ents.push(ibox(`${id}-body`, 'car', x, z, rotY, 0, 0.65, 0, 1.8, 0.8, 4.0, col))
    ents.push(ibox(`${id}-cab`, 'car cabin', x, z, rotY, 0, 1.3, -0.2, 1.6, 0.65, 2.0, 'pole'))
    return { ents, rects: [localRect(x, z, rotY, 0, 0, 2.0, 4.2)] }
  }
  ents.push(ibox(`${id}-body`, 'truck cargo', x, z, rotY, 0, 1.35, -0.7, 2.2, 1.9, 3.4, col))
  ents.push(ibox(`${id}-cab`, 'truck cab', x, z, rotY, 0, 1.0, 1.8, 2.1, 1.4, 1.6, col))
  return { ents, rects: [localRect(x, z, rotY, 0, 0, 2.4, 5.6)] }
}

// Street furniture: bench / hydrant / bin / mailbox. Compact box compositions.
function renderFurniture(p) {
  const { id, x, z, rotY } = p
  const ents = []
  if (p.kind === 'bench') {
    ents.push(ibox(`${id}-seat`, 'bench seat', x, z, rotY, 0, 0.45, 0, 1.6, 0.1, 0.5, 'wood'))
    ents.push(ibox(`${id}-back`, 'bench back', x, z, rotY, 0, 0.75, -0.22, 1.6, 0.5, 0.08, 'wood'))
    ents.push(ibox(`${id}-l1`, 'bench leg', x, z, rotY, -0.7, 0.22, 0, 0.1, 0.45, 0.45, 'pole'))
    ents.push(ibox(`${id}-l2`, 'bench leg', x, z, rotY, 0.7, 0.22, 0, 0.1, 0.45, 0.45, 'pole'))
    return { ents, rects: [localRect(x, z, rotY, 0, 0, 1.7, 0.7)] }
  }
  if (p.kind === 'hydrant') {
    ents.push(ibox(`${id}-body`, 'hydrant', x, z, rotY, 0, 0.35, 0, 0.3, 0.7, 0.3, 'canvas_red'))
    ents.push(ibox(`${id}-cap`, 'hydrant cap', x, z, rotY, 0, 0.75, 0, 0.2, 0.15, 0.2, 'rust'))
    return { ents, rects: [localRect(x, z, rotY, 0, 0, 0.5, 0.5)] }
  }
  if (p.kind === 'bin') {
    ents.push(ibox(`${id}-body`, 'trash bin', x, z, rotY, 0, 0.4, 0, 0.55, 0.8, 0.55, 'pole'))
    return { ents, rects: [localRect(x, z, rotY, 0, 0, 0.6, 0.6)] }
  }
  ents.push(ibox(`${id}-post`, 'mailbox post', x, z, rotY, 0, 0.5, 0, 0.12, 1.0, 0.12, 'pole'))
  ents.push(ibox(`${id}-box`, 'mailbox', x, z, rotY, 0, 1.05, 0, 0.45, 0.3, 0.3, 'rust'))
  return { ents, rects: [localRect(x, z, rotY, 0, 0, 0.5, 0.5)] }
}

// Zebra crossing: rungs perpendicular to travel, arrayed across the road width.
// axis 'ns' = road runs N-S (rungs long in X, stacked along Z); 'ew' = road E-W.
// Road decal at stripe height; carries no layout rect (it belongs ON the road).
function renderCrosswalk(p) {
  const { id, x, z, axis } = p
  const ents = []
  const n = 5, band = 3.0, rung = 7.0
  for (let i = 0; i < n; i++) {
    const off = -band / 2 + (i + 0.5) * (band / n)
    if (axis === 'ns') ents.push(prop(`${id}-s${i}`, 'crosswalk', x, 0.085, z + off, rung, 0.02, 0.5, 'stripe'))
    else ents.push(prop(`${id}-s${i}`, 'crosswalk', x + off, 0.085, z, 0.5, 0.02, rung, 'stripe'))
  }
  return { ents, rects: [] }
}

// Dense clutter cluster (dense reads better than scattered singles at iso range).
// Fixed scatter offsets, no RNG.
function renderCluster(p) {
  const { id, x, z } = p
  const ents = []
  const n = p.n ?? 6
  const offs = [[0, 0], [1.1, 0.3], [-0.9, 0.6], [0.4, -1.0], [-0.5, -0.7], [1.3, -0.5], [0.2, 1.1]]
  for (let i = 0; i < n; i++) {
    const [ox, oz] = offs[i % offs.length]
    if (i % 2 === 0) { const s = 0.9; ents.push(prop(`${id}-c${i}`, 'crate', x + ox, s / 2, z + oz, s, s, s, 'wood', (i * 0.7) % 1.5)) }
    else ents.push(prop(`${id}-b${i}`, 'barrel', x + ox, 0.5, z + oz, 0.7, 1.0, 0.7, 'rust'))
  }
  return { ents, rects: [localRect(x, z, 0, 0, 0, 3.6, 3.6)] }
}

function renderWave1(p) {
  switch (p.type) {
    case 'vehicle': return renderVehicle(p)
    case 'furniture': return renderFurniture(p)
    case 'crosswalk': return renderCrosswalk(p)
    case 'cluster': return renderCluster(p)
    default: throw new Error('unknown wave1 type: ' + p.type)
  }
}

const WAVE1 = [
  // ── Zebra crossings just outside the four plaza-road junctions (road decals) ──
  { type: 'crosswalk', id: 'cw-n', x: 20, z: 6.5, axis: 'ns' },
  { type: 'crosswalk', id: 'cw-s', x: 20, z: 33.5, axis: 'ns' },
  { type: 'crosswalk', id: 'cw-w', x: 6.5, z: 20, axis: 'ew' },
  { type: 'crosswalk', id: 'cw-e', x: 33.5, z: 20, axis: 'ew' },

  // ── Parked vehicles in open dirt by the streets (clear of pads + foundations) ──
  { type: 'vehicle', id: 'veh-gas', x: -22, z: 28, rotY: 0, color: 'rust' },
  { type: 'vehicle', id: 'veh-diner', x: -24, z: 8, rotY: Math.PI / 2, kind: 'car', color: 'canvas_teal' },
  { type: 'vehicle', id: 'veh-garage', x: 44, z: 47, rotY: Math.PI, color: 'concrete' },
  { type: 'vehicle', id: 'veh-store', x: 58, z: 10, rotY: 0, kind: 'car', color: 'canvas_red' },
  { type: 'vehicle', id: 'veh-e', x: 35, z: 30, rotY: 0, color: 'wood' },

  // ── Street furniture ringed around the square (clear of the corner stalls) ──
  { type: 'furniture', id: 'fn-bench1', kind: 'bench', x: 13, z: 17, rotY: Math.PI / 2 },
  { type: 'furniture', id: 'fn-bench2', kind: 'bench', x: 27, z: 23, rotY: -Math.PI / 2 },
  { type: 'furniture', id: 'fn-bin1', kind: 'bin', x: 17, z: 13, rotY: 0 },
  { type: 'furniture', id: 'fn-bin2', kind: 'bin', x: 23, z: 27, rotY: 0 },
  { type: 'furniture', id: 'fn-hyd1', kind: 'hydrant', x: 13, z: 23, rotY: 0 },
  { type: 'furniture', id: 'fn-hyd2', kind: 'hydrant', x: 27, z: 17, rotY: 0 },
  { type: 'furniture', id: 'fn-mail', kind: 'mailbox', x: 20, z: 13, rotY: 0 },

  // ── Dense clutter clusters in open work dirt ──
  { type: 'cluster', id: 'clu-1', x: -25, z: 3, n: 6 },
  { type: 'cluster', id: 'clu-2', x: 40, z: 30, n: 6 },
  { type: 'cluster', id: 'clu-3', x: -22, z: 38, n: 5 },
]
const wave1Rendered = WAVE1.map((p) => ({ id: p.id, ...renderWave1(p) }))

// ════════════════════════════ WAVE 2 — DISTRICTS & LANDMARKS ═════════════════
// Give each district an identity: a fountain anchoring the square, a tank farm +
// pipe rack for the industrial cluster by the gas/water tower, roadside
// billboards facing the streets, and homestead fence runs + clotheslines by the
// shacks. Box-composed; fixed literals, no RNG.

// Plaza fountain: basin + water + pillar + top basin. Low, walk-around anchor.
function renderFountain(p) {
  const { id, x, z } = p
  const ents = []
  ents.push(ibox(`${id}-basin`, 'fountain basin', x, z, 0, 0, 0.3, 0, 5.0, 0.6, 5.0, 'stone'))
  ents.push(ibox(`${id}-water`, 'fountain water', x, z, 0, 0, 0.62, 0, 4.2, 0.1, 4.2, 'water'))
  ents.push(ibox(`${id}-pillar`, 'fountain pillar', x, z, 0, 0, 1.1, 0, 0.6, 1.6, 0.6, 'stone'))
  ents.push(ibox(`${id}-top`, 'fountain top basin', x, z, 0, 0, 1.9, 0, 1.6, 0.3, 1.6, 'stone'))
  ents.push(ibox(`${id}-spout`, 'fountain spout', x, z, 0, 0, 2.25, 0, 0.2, 0.5, 0.2, 'water'))
  return { ents, rects: [localRect(x, z, 0, 0, 0, 5.2, 5.2)] }
}

// Tank farm: 3 storage tanks + a pipe rack. Industrial-cluster identity.
function renderTankFarm(p) {
  const { id, x, z } = p
  const ents = []
  const tank = (tx, tz, i) => {
    ents.push(ibox(`${id}-tank${i}`, 'storage tank', x, z, 0, tx, 1.5, tz, 2.4, 3.0, 2.4, 'rust_metal'))
    ents.push(ibox(`${id}-cap${i}`, 'tank cap', x, z, 0, tx, 3.15, tz, 1.6, 0.3, 1.6, 'rust'))
  }
  tank(-2.2, -1.2, 0); tank(0.6, -1.2, 1); tank(-0.8, 1.6, 2)
  ents.push(ibox(`${id}-pipe1`, 'pipe', x, z, 0, -0.8, 2.3, 0.2, 5.5, 0.25, 0.25, 'rust'))
  ents.push(ibox(`${id}-post1`, 'pipe post', x, z, 0, -2.2, 1.15, 0.2, 0.15, 2.3, 0.15, 'pole'))
  ents.push(ibox(`${id}-post2`, 'pipe post', x, z, 0, 0.6, 1.15, 0.2, 0.15, 2.3, 0.15, 'pole'))
  return { ents, rects: [localRect(x, z, 0, 0, 0, 7.0, 5.5)] }
}

// Billboard: 2 posts + sign face + frame. Sign faces local +Z.
function renderBillboard(p) {
  const { id, x, z, rotY } = p
  const ents = []
  ents.push(ibox(`${id}-post1`, 'billboard post', x, z, rotY, -1.4, 1.5, 0, 0.2, 3.0, 0.2, 'pole'))
  ents.push(ibox(`${id}-post2`, 'billboard post', x, z, rotY, 1.4, 1.5, 0, 0.2, 3.0, 0.2, 'pole'))
  ents.push(ibox(`${id}-frame`, 'billboard frame', x, z, rotY, 0, 3.2, -0.1, 3.6, 2.0, 0.1, 'dark_wood'))
  ents.push(ibox(`${id}-sign`, 'billboard', x, z, rotY, 0, 3.2, 0, 3.4, 1.8, 0.15, 'canvas_tan'))
  return { ents, rects: [localRect(x, z, rotY, 0, 0, 3.6, 0.6)] }
}

// Homestead: fence run (posts + 2 rails) + a clothesline with laundry.
// Run lies along local X; the clothesline hangs off the +X end.
function renderHomestead(p) {
  const { id, x, z, rotY, w } = p
  const ents = []
  const fh = 1.3
  const nPosts = Math.max(2, Math.round(w / 2) + 1)
  for (let i = 0; i < nPosts; i++) {
    const px = -w / 2 + (i * w) / (nPosts - 1)
    ents.push(ibox(`${id}-fp${i}`, 'fence post', x, z, rotY, px, fh / 2, 0, 0.12, fh, 0.12, 'wood'))
  }
  ents.push(ibox(`${id}-rail1`, 'fence rail', x, z, rotY, 0, fh * 0.7, 0, w, 0.08, 0.08, 'wood'))
  ents.push(ibox(`${id}-rail2`, 'fence rail', x, z, rotY, 0, fh * 0.35, 0, w, 0.08, 0.08, 'wood'))
  ents.push(ibox(`${id}-cl1`, 'clothesline post', x, z, rotY, w / 2 + 1.5, 0.9, 1.0, 0.1, 1.8, 0.1, 'wood'))
  ents.push(ibox(`${id}-cl2`, 'clothesline post', x, z, rotY, w / 2 + 4.5, 0.9, 1.0, 0.1, 1.8, 0.1, 'wood'))
  ents.push(ibox(`${id}-line`, 'clothesline', x, z, rotY, w / 2 + 3.0, 1.6, 1.0, 3.0, 0.04, 0.04, 'stripe'))
  ents.push(ibox(`${id}-cloth1`, 'laundry', x, z, rotY, w / 2 + 2.2, 1.3, 1.0, 0.5, 0.6, 0.05, 'canvas_red'))
  ents.push(ibox(`${id}-cloth2`, 'laundry', x, z, rotY, w / 2 + 3.6, 1.3, 1.0, 0.5, 0.6, 0.05, 'canvas_teal'))
  return { ents, rects: [localRect(x, z, rotY, w / 2 + 1.5, 0.5, w + 6, 2.6)] }
}

function renderWave2(p) {
  switch (p.type) {
    case 'fountain': return renderFountain(p)
    case 'tankfarm': return renderTankFarm(p)
    case 'billboard': return renderBillboard(p)
    case 'homestead': return renderHomestead(p)
    default: throw new Error('unknown wave2 type: ' + p.type)
  }
}

const WAVE2 = [
  // ── Plaza fountain: the square's anchor (low, walk-around) ──
  { type: 'fountain', id: 'fountain', x: 20, z: 20 },
  // ── Tank farm + pipe rack: industrial cluster west of the gas ──
  { type: 'tankfarm', id: 'tanks', x: -27, z: 30 },
  // ── Roadside billboards in the dirt strips, signs facing their street ──
  { type: 'billboard', id: 'bb-n', x: 27, z: -12, rotY: faceTo(27, -12, 20, -12) },
  { type: 'billboard', id: 'bb-s', x: 13, z: 45, rotY: faceTo(13, 45, 20, 45) },
  { type: 'billboard', id: 'bb-e', x: 40, z: 13, rotY: faceTo(40, 13, 40, 20) },
  // ── Homesteads: fence + clothesline by the two shacks (residential flavor) ──
  { type: 'homestead', id: 'hs-xs', x: 1, z: 40, rotY: 0, w: 7 },
  { type: 'homestead', id: 'hs-s', x: 52, z: 63, rotY: 0, w: 8 },
]
const wave2Rendered = WAVE2.map((p) => ({ id: p.id, ...renderWave2(p) }))

// ════════════════════════ WAVE 3: PERIMETER WALL (parametric Sculta kit) ════
// Fit is owned by tools/sculta/build-wall-kit.mjs: it computes the segment
// length so 7 segments + 0.15 m joint embeds fill each run exactly between
// corner piers and gate pylons, bakes wall-seg-{a,b} / wall-pier / wall-gate
// GLBs, and prints the literals below. Re-run the driver after ANY change to
// slab bounds, road width, or wall params; the fit gate below fails loud on
// drift. Variant A/B alternate along each run so no two neighbours share a
// plane (the 0.15 m joint overlap would z-fight coplanar faces otherwise).
const WALL_OUT = 0.4 // ring centreline sits this far OUTSIDE the slab edge
const WALL_OV = 0.15 // joint embed: segment ends sink into pier/pylon/neighbour
const WALL_NSEG = 7 // segments per run between pier and gate
const WALL_PIER_W = 1.6
const WALL_PYLON_W = 1.4
const WALL_GATE_OPEN = ROAD_W + 0.6 // 8.6 m: road + 0.3 clearance a side
const SEG_L = 6.728571 // baked into wall-seg-{a,b}.glb by the driver
const SEG_PITCH = SEG_L - WALL_OV
const RING_LO = SLAB_MIN - WALL_OUT // -32.4 (N / W ring lines)
const RING_HI = SLAB_MAX + WALL_OUT //  72.4 (S / E ring lines)
const WALL_PYLON_OFF = WALL_GATE_OPEN / 2 + WALL_PYLON_W / 2 // 5.0 from road centreline
const RUN_START = [
  RING_LO + WALL_PIER_W / 2 - WALL_OV, // -31.75: pier face -> near pylon
  TOWN_CX + WALL_PYLON_OFF + WALL_PYLON_W / 2 - WALL_OV, // 25.55: far pylon -> pier
]
// Fit gate: recompute the segment length from town constants; it must match
// the baked GLBs or the runs no longer fill pier-to-pylon. Re-run the driver.
{
  const nearPylonOuter = TOWN_CX - WALL_PYLON_OFF - WALL_PYLON_W / 2 // 14.3
  const farPylonOuter = TOWN_CX + WALL_PYLON_OFF + WALL_PYLON_W / 2 // 25.7
  const spanA = nearPylonOuter + WALL_OV - (RING_LO + WALL_PIER_W / 2 - WALL_OV)
  const spanB = RING_HI - WALL_PIER_W / 2 + WALL_OV - (farPylonOuter - WALL_OV)
  const expectL = (spanA + (WALL_NSEG - 1) * WALL_OV) / WALL_NSEG
  if (Math.abs(spanA - spanB) > 1e-9 || Math.abs(expectL - SEG_L) > 1e-4) {
    console.error(`WALL-FIT-DRIFT: town constants imply SEG_L=${expectL.toFixed(6)} (spans ${spanA}/${spanB}) but wall-seg GLBs baked ${SEG_L} — re-run node tools/sculta/build-wall-kit.mjs and update the literals`)
    process.exit(1)
  }
}
// Sides: segments run along local X; gates face town (facade +Z after bake).
const WALL_SIDES = [
  { id: 'n', axis: 'x', fixed: RING_LO, rotY: FACE_S }, // road-n stub ends here
  { id: 's', axis: 'x', fixed: RING_HI, rotY: FACE_N },
  { id: 'w', axis: 'z', fixed: RING_LO, rotY: FACE_E },
  { id: 'e', axis: 'z', fixed: RING_HI, rotY: FACE_W },
]
const wave3Rendered = []
for (const side of WALL_SIDES) {
  for (let r = 0; r < 2; r++) {
    for (let i = 0; i < WALL_NSEG; i++) {
      const g = r * WALL_NSEG + i // segment index along the side -> variant parity
      const along = RUN_START[r] + SEG_L / 2 + i * SEG_PITCH
      const x = side.axis === 'x' ? along : side.fixed
      const z = side.axis === 'z' ? along : side.fixed
      const id = `wall-${side.id}-seg${g}`
      wave3Rendered.push({
        id, side: side.id, fixed: side.fixed, band: 0.55,
        ent: building(id, 'perimeter wall (sculta kit)', g % 2 === 0 ? 'model/wall-seg-a' : 'model/wall-seg-b', x, z, side.rotY),
        rect: localRect(x, z, side.rotY, 0, 0, SEG_L, 0.9),
      })
    }
  }
  // Gate centred on the road stub it guards, doors closed (the invisible
  // boundary colliders still hold the line; the gate is the readable one).
  const gx = side.axis === 'x' ? TOWN_CX : side.fixed
  const gz = side.axis === 'z' ? TOWN_CX : side.fixed
  const gid = `wall-${side.id}-gate`
  wave3Rendered.push({
    id: gid, side: side.id, fixed: side.fixed, band: 0.95,
    ent: building(gid, 'town gate (sculta kit)', 'model/wall-gate', gx, gz, side.rotY),
    rect: localRect(gx, gz, side.rotY, 0, 0, 2 * WALL_PYLON_OFF + WALL_PYLON_W, 1.7),
  })
}
// Corner piers close the ring where two sides meet.
for (const [px, pz] of [[RING_LO, RING_LO], [RING_HI, RING_LO], [RING_LO, RING_HI], [RING_HI, RING_HI]]) {
  const pid = `pier-${pz === RING_LO ? 'n' : 's'}${px === RING_LO ? 'w' : 'e'}`
  wave3Rendered.push({
    id: pid, side: null, fixed: 0, band: 0,
    ent: building(pid, 'corner pier (sculta kit)', 'model/wall-pier', px, pz, 0),
    rect: localRect(px, pz, 0, 0, 0, 1.9, 1.9),
  })
}

// ════════════════════════════ LAYOUT ASSERTION ══════════════════════════════
// Catch overlaps / out-of-bounds BEFORE writing. Reports every violation.
function assertLayout() {
  const errs = []
  const rect = (cx, cz, sx, sz) => ({ x0: cx - sx / 2, x1: cx + sx / 2, z0: cz - sz / 2, z1: cz + sz / 2 })
  const overlap = (a, b) => a.x0 < b.x1 && b.x0 < a.x1 && a.z0 < b.z1 && b.z0 < a.z1
  // World AABB of a model-space fw x fd box rotated by rotY about Y (native front +Z).
  const aabb = (fw, fd, rotY) => ({
    sx: fw * Math.abs(Math.cos(rotY)) + fd * Math.abs(Math.sin(rotY)),
    sz: fw * Math.abs(Math.sin(rotY)) + fd * Math.abs(Math.cos(rotY)),
  })

  // Building + lot footprints as world rects.
  const brects = BUILDINGS.map((b) => {
    // Hero fills carry their glTF-local bbox center (bx,bz): localRect makes the
    // assert rect the true world footprint. Legacy entries are origin-centered,
    // where rect(x,z) with the rotated fw/fd AABB is exact.
    if (b.bx !== undefined) return { id: b.id, r: localRect(b.x, b.z, b.rotY, b.bx, b.bz, b.fw, b.fd) }
    const a = aabb(b.fw, b.fd, b.rotY)
    return { id: b.id, r: rect(b.x, b.z, a.sx, a.sz) }
  })
  const lrects = LOTS.map((l) => ({ id: l.id, r: rect(l.x, l.z, l.s, l.s) }))
  const staticRects = [
    { id: 'plaza', r: rect(PLAZA.x, PLAZA.z, PLAZA.sx, PLAZA.sz) },
    ...ROADS.map((r) => ({ id: r.id, r: rect(r.x, r.z, r.sx, r.sz) })),
    ...WALKS.map((w) => ({ id: w.id, r: rect(w.x, w.z, w.sx, w.sz) })),
  ]
  const all = [...brects, ...lrects, ...staticRects]
  for (let i = 0; i < all.length; i++) {
    for (let j = i + 1; j < all.length; j++) {
      // A hero fill legitimately covers its own lot pad (the pad is its apron).
      const aLot = BUILDINGS.find((b) => b.id === all[i].id)?.lot
      const bLot = BUILDINGS.find((b) => b.id === all[j].id)?.lot
      if ((aLot && aLot === all[j].id) || (bLot && bLot === all[i].id)) continue
      if (overlap(all[i].r, all[j].r)) errs.push(`OVERLAP ${all[i].id} x ${all[j].id}`)
    }
  }
  // Bounds: everything inside the walkable slab and on the flat shelf.
  const inSlab = (r) => r.x0 >= SLAB_MIN && r.x1 <= SLAB_MAX && r.z0 >= SLAB_MIN && r.z1 <= SLAB_MAX
  for (const a of [...brects, ...lrects]) {
    if (!inSlab(a.r)) errs.push(`OUT-OF-BOUNDS ${a.id} rect=${JSON.stringify(a.r)}`)
    for (const [cx, cz] of [[a.r.x0, a.r.z0], [a.r.x1, a.r.z0], [a.r.x0, a.r.z1], [a.r.x1, a.r.z1]]) {
      const dd = Math.max(Math.abs(cx - TOWN_CX), Math.abs(cz - TOWN_CZ))
      if (dd > SHELF_R) { errs.push(`OFF-SHELF ${a.id} corner(${cx},${cz}) d=${dd.toFixed(1)} > ${SHELF_R}`); break }
    }
  }
  // Infill structures: MAY sit on the plaza or a lot pad, but must not overlap a
  // building, another infill, or block a road/sidewalk; must stay in bounds + on shelf.
  const streetRects = staticRects.filter((s) => s.id.startsWith('road') || s.id.startsWith('walk'))
  const irects = infillRendered.flatMap((r) => r.rects.map((rc) => ({ id: r.id, r: rc })))
  for (let i = 0; i < irects.length; i++) {
    for (let j = i + 1; j < irects.length; j++) {
      if (overlap(irects[i].r, irects[j].r)) errs.push(`OVERLAP ${irects[i].id} x ${irects[j].id}`)
    }
    for (const b of brects) if (overlap(irects[i].r, b.r)) errs.push(`OVERLAP ${irects[i].id} x ${b.id}`)
    for (const s of streetRects) if (overlap(irects[i].r, s.r)) errs.push(`INFILL-BLOCKS-STREET ${irects[i].id} x ${s.id}`)
    if (!inSlab(irects[i].r)) errs.push(`INFILL-OUT-OF-BOUNDS ${irects[i].id} rect=${JSON.stringify(irects[i].r)}`)
    for (const [cx, cz] of [[irects[i].r.x0, irects[i].r.z0], [irects[i].r.x1, irects[i].r.z0], [irects[i].r.x0, irects[i].r.z1], [irects[i].r.x1, irects[i].r.z1]]) {
      const dd = Math.max(Math.abs(cx - TOWN_CX), Math.abs(cz - TOWN_CZ))
      if (dd > SHELF_R) { errs.push(`INFILL-OFF-SHELF ${irects[i].id} corner(${cx},${cz}) d=${dd.toFixed(1)} > ${SHELF_R}`); break }
    }
  }
  // Wave 1 street props: may sit on the plaza / sidewalk / lot pads; crosswalks
  // are road decals (no rect, skipped). Must not overlap a building, an infill
  // structure, or another prop, must not sit on a road carriageway, and must
  // stay in bounds + on the shelf.
  const roadRects = staticRects.filter((s) => s.id.startsWith('road'))
  const w1rects = wave1Rendered.flatMap((r) => r.rects.map((rc) => ({ id: r.id, r: rc })))
  for (let i = 0; i < w1rects.length; i++) {
    for (let j = i + 1; j < w1rects.length; j++) {
      if (overlap(w1rects[i].r, w1rects[j].r)) errs.push(`OVERLAP ${w1rects[i].id} x ${w1rects[j].id}`)
    }
    for (const b of brects) if (overlap(w1rects[i].r, b.r)) errs.push(`OVERLAP ${w1rects[i].id} x ${b.id}`)
    for (const ir of irects) if (overlap(w1rects[i].r, ir.r)) errs.push(`OVERLAP ${w1rects[i].id} x ${ir.id}`)
    for (const s of roadRects) if (overlap(w1rects[i].r, s.r)) errs.push(`WAVE1-ON-ROAD ${w1rects[i].id} x ${s.id}`)
    if (!inSlab(w1rects[i].r)) errs.push(`WAVE1-OUT-OF-BOUNDS ${w1rects[i].id} rect=${JSON.stringify(w1rects[i].r)}`)
    for (const [cx, cz] of [[w1rects[i].r.x0, w1rects[i].r.z0], [w1rects[i].r.x1, w1rects[i].r.z0], [w1rects[i].r.x0, w1rects[i].r.z1], [w1rects[i].r.x1, w1rects[i].r.z1]]) {
      const dd = Math.max(Math.abs(cx - TOWN_CX), Math.abs(cz - TOWN_CZ))
      if (dd > SHELF_R) { errs.push(`WAVE1-OFF-SHELF ${w1rects[i].id} corner(${cx},${cz}) d=${dd.toFixed(1)} > ${SHELF_R}`); break }
    }
  }
  // Wave 2 districts & landmarks: may sit on the plaza / sidewalk / lot pads
  // (the fountain anchors the square). Must not overlap a building, an infill
  // structure, a wave-1 prop, or another wave-2 structure, must not sit on a
  // road carriageway, and must stay in bounds + on the shelf.
  const w2rects = wave2Rendered.flatMap((r) => r.rects.map((rc) => ({ id: r.id, r: rc })))
  for (let i = 0; i < w2rects.length; i++) {
    for (let j = i + 1; j < w2rects.length; j++) {
      if (overlap(w2rects[i].r, w2rects[j].r)) errs.push(`OVERLAP ${w2rects[i].id} x ${w2rects[j].id}`)
    }
    for (const b of brects) if (overlap(w2rects[i].r, b.r)) errs.push(`OVERLAP ${w2rects[i].id} x ${b.id}`)
    for (const ir of irects) if (overlap(w2rects[i].r, ir.r)) errs.push(`OVERLAP ${w2rects[i].id} x ${ir.id}`)
    for (const p of w1rects) if (overlap(w2rects[i].r, p.r)) errs.push(`OVERLAP ${w2rects[i].id} x ${p.id}`)
    for (const s of roadRects) if (overlap(w2rects[i].r, s.r)) errs.push(`WAVE2-ON-ROAD ${w2rects[i].id} x ${s.id}`)
    if (!inSlab(w2rects[i].r)) errs.push(`WAVE2-OUT-OF-BOUNDS ${w2rects[i].id} rect=${JSON.stringify(w2rects[i].r)}`)
    for (const [cx, cz] of [[w2rects[i].r.x0, w2rects[i].r.z0], [w2rects[i].r.x1, w2rects[i].r.z0], [w2rects[i].r.x0, w2rects[i].r.z1], [w2rects[i].r.x1, w2rects[i].r.z1]]) {
      const dd = Math.max(Math.abs(cx - TOWN_CX), Math.abs(cz - TOWN_CZ))
      if (dd > SHELF_R) { errs.push(`WAVE2-OFF-SHELF ${w2rects[i].id} corner(${cx},${cz}) d=${dd.toFixed(1)} > ${SHELF_R}`); break }
    }
  }
  // Wave 3 perimeter wall: ring infrastructure ON the slab boundary. Segment
  // ends embed 0.15 m into piers/pylons/neighbours by design (parametric fit,
  // gated at generation time), so there is NO pairwise wall-overlap check.
  // What IS checked: walls must not hit interior content (buildings, infill,
  // wave 1, wave 2), each side piece must hug its ring line, gates must cover
  // the road stub they guard, and everything must stay on the shelf.
  for (const w of wave3Rendered) {
    for (const b of brects) if (overlap(w.rect, b.r)) errs.push(`WALL-HITS-BUILDING ${w.id} x ${b.id}`)
    for (const ir of irects) if (overlap(w.rect, ir.r)) errs.push(`WALL-HITS-INFILL ${w.id} x ${ir.id}`)
    for (const p of w1rects) if (overlap(w.rect, p.r)) errs.push(`WALL-HITS-WAVE1 ${w.id} x ${p.id}`)
    for (const p of w2rects) if (overlap(w.rect, p.r)) errs.push(`WALL-HITS-WAVE2 ${w.id} x ${p.id}`)
    if (w.side) {
      const band = w.side === 'n' || w.side === 's' ? [w.rect.z0, w.rect.z1] : [w.rect.x0, w.rect.x1]
      if (band[0] < w.fixed - w.band || band[1] > w.fixed + w.band) {
        errs.push(`WALL-OFF-BAND ${w.id} rect=${JSON.stringify(w.rect)} ring=${w.fixed}±${w.band}`)
      }
    }
    for (const [cx, cz] of [[w.rect.x0, w.rect.z0], [w.rect.x1, w.rect.z0], [w.rect.x0, w.rect.z1], [w.rect.x1, w.rect.z1]]) {
      const dd = Math.max(Math.abs(cx - TOWN_CX), Math.abs(cz - TOWN_CZ))
      if (dd > SHELF_R) { errs.push(`WALL-OFF-SHELF ${w.id} corner(${cx},${cz}) d=${dd.toFixed(1)} > ${SHELF_R}`); break }
    }
  }
  // Gate openings must cover the road carriageway they guard.
  for (const rd of ROADS) {
    const gid = 'wall-' + rd.id.slice(-1) + '-gate'
    const w = wave3Rendered.find((r) => r.id === gid)
    if (!w) { errs.push(`GATE-MISSING ${gid}`); continue }
    const covered = rd.id === 'road-n' || rd.id === 'road-s'
      ? w.rect.x0 <= rd.x - rd.sx / 2 && w.rect.x1 >= rd.x + rd.sx / 2
      : w.rect.z0 <= rd.z - rd.sz / 2 && w.rect.z1 >= rd.z + rd.sz / 2
    if (!covered) errs.push(`GATE-DOES-NOT-COVER-ROAD ${gid} x ${rd.id}`)
  }
  // Wave 4: every hero fill sits inside its reserved lot pad.
  for (const b of BUILDINGS) {
    if (!b.lot) continue
    const l = LOTS.find((q) => q.id === b.lot)
    const br = brects.find((q) => q.id === b.id).r
    const pad = rect(l.x, l.z, l.s, l.s)
    if (br.x0 < pad.x0 || br.x1 > pad.x1 || br.z0 < pad.z0 || br.z1 > pad.z1)
      errs.push(`FILL-OFF-LOT ${b.id} rect=${JSON.stringify(br)} lot=${b.lot} pad=${JSON.stringify(pad)}`)
  }
  if (errs.length) { console.error('LAYOUT ERRORS:\n  ' + errs.join('\n  ')); process.exit(1) }
  console.log('layout assertion: OK (' + (all.length + irects.length + w1rects.length + w2rects.length + wave3Rendered.length) + ' rects, no overlaps, all in bounds)')
}
assertLayout()

// ════════════════════════════ SCENE ASSEMBLY ════════════════════════════════
const entities = []

// --- Terrain (render-only heightfield; NOT walked — the slab below is) ---
entities.push({
  id: 'terrain',
  name: 'landscape (render-only heightfield)',
  components: {
    transform: { x: TOWN_CX, y: 0, z: TOWN_CZ, scale: [1, 1, 1] },
    terrain: buildTerrain(),
    render: { mesh: 'box', material: 'ground', castShadow: false, receiveShadow: true },
  },
})

// --- Walkable floor: flat collider slab (collider-only, never drawn) + 4 walls ---
entities.push(colliderOnly('floor-slab', 'walkable floor (flat slab, top y=0)', SLAB_C, -0.5, SLAB_C,
  { shape: 'box', hx: SLAB_HALF, hy: 0.5, hz: SLAB_HALF }, ['floor']))
// Invisible walls at the slab edges keep Wren on the shelf.
entities.push(colliderOnly('wall-w', 'invisible boundary', SLAB_MIN - 0.5, 1.5, SLAB_C, { shape: 'box', hx: 0.5, hy: 2, hz: SLAB_HALF }))
entities.push(colliderOnly('wall-e', 'invisible boundary', SLAB_MAX + 0.5, 1.5, SLAB_C, { shape: 'box', hx: 0.5, hy: 2, hz: SLAB_HALF }))
entities.push(colliderOnly('wall-n', 'invisible boundary', SLAB_C, 1.5, SLAB_MIN - 0.5, { shape: 'box', hx: SLAB_HALF, hy: 2, hz: 0.5 }))
entities.push(colliderOnly('wall-s', 'invisible boundary', SLAB_C, 1.5, SLAB_MAX + 0.5, { shape: 'box', hx: SLAB_HALF, hy: 2, hz: 0.5 }))

// --- Plaza + roads + sidewalks (the street spine, FIRST) ---
entities.push(slab('plaza', 'town plaza (paved square)', PLAZA.x, PLAZA.z, PLAZA.sx, PLAZA.sz, 'plaza', 0.03, 0.06))
for (const r of ROADS) entities.push(slab(r.id, r.id + ' (asphalt)', r.x, r.z, r.sx, r.sz, 'road', 0.045, 0.06))
for (const w of WALKS) entities.push(slab(w.id, w.id + ' (sidewalk)', w.x, w.z, w.sx, w.sz, 'concrete', 0.05, 0.10))

// --- Buildings (SECOND), in the quadrant blocks, facades to their street ---
for (const b of BUILDINGS) {
  const parts = b.id === 'b-garage' ? GARAGE_PARTS : null
  entities.push(building(b.id, b.name, b.model, b.x, b.z, b.rotY, 1.0, parts))
}
// Gas has no baked pad (yMin 0.00) -> a scene foundation seats it.
entities.push(foundation('fnd-gas', -12, 34, 12.5, 13))

// --- Empty lots (THIRD): graded pad + 4 corner survey stakes ---
for (const l of LOTS) {
  entities.push(slab(l.id, `reserved lot (${l.cls}, ${l.s}x${l.s})`, l.x, l.z, l.s, l.s, 'concrete', 0.03, 0.06))
  const h = l.s / 2 - 0.4
  entities.push(prop(l.id + '-st1', 'survey stake', l.x - h, 0.66, l.z - h, 0.16, 1.2, 0.16, 'wood'))
  entities.push(prop(l.id + '-st2', 'survey stake', l.x + h, 0.66, l.z - h, 0.16, 1.2, 0.16, 'wood'))
  entities.push(prop(l.id + '-st3', 'survey stake', l.x - h, 0.66, l.z + h, 0.16, 1.2, 0.16, 'wood'))
  entities.push(prop(l.id + '-st4', 'survey stake', l.x + h, 0.66, l.z + h, 0.16, 1.2, 0.16, 'wood'))
}

// --- Infill & variety (FOURTH): stalls, shacks, shops, water tower, yards ---
for (const r of infillRendered) for (const e of r.ents) entities.push(e)

// --- Wave 1: street life (vehicles, furniture, crossings, clutter) ---
for (const r of wave1Rendered) for (const e of r.ents) entities.push(e)

// --- Wave 2: districts & landmarks (fountain, tank farm, billboards, homesteads) ---
for (const r of wave2Rendered) for (const e of r.ents) entities.push(e)

// --- Wave 3: perimeter wall (parametric Sculta kit; fit owned by build-wall-kit.mjs) ---
for (const r of wave3Rendered) entities.push(r.ent)

// --- Streetlights lining the stubs (vertical rhythm + scale) ---
const LAMPS = [
  [14.75, -24], [14.75, -4], [25.25, -24], [25.25, -4],       // road-n
  [14.75, 38], [25.25, 38], [14.75, 62], [25.25, 62],         // road-s
  [-24, 14.75], [-4, 14.75],                                   // road-w
  [38, 14.75], [62, 14.75],                                    // road-e
]
LAMPS.forEach(([x, z], i) => entities.push(prop('lamp-' + (i + 1), 'streetlight', x, 1.9, z, 0.18, 3.8, 0.18, 'pole')))

// --- Clutter (delivery clusters, ground life) ---
entities.push(prop('crate-1', 'crate', 12.4, 0.45, 12.6, 0.9, 0.9, 0.9, 'wood', 0.3))
entities.push(prop('crate-2', 'crate', 13.3, 0.45, 13.1, 0.8, 0.8, 0.8, 'wood', 0.8))
entities.push(prop('crate-3', 'crate', 26.6, 0.45, 26.8, 0.9, 0.9, 0.9, 'wood', 0.5))
entities.push(prop('barrel-1', 'barrel', 17.5, 0.5, 26.5, 0.7, 1.0, 0.7, 'rust'))
entities.push(prop('barrel-2', 'barrel', 50.5, 0.5, 13.5, 0.7, 1.0, 0.7, 'rust'))
entities.push(prop('barrel-3', 'barrel', 13.5, 0.5, 50.5, 0.7, 1.0, 0.7, 'rust'))

// --- Wren (visual + physics proxy) on the plaza, for scale ---
entities.push({
  id: 'wren-physics',
  name: 'Wren physics proxy (collider-only, never drawn)',
  components: {
    transform: { x: TOWN_CX - 3, y: WREN_Y, z: TOWN_CZ + 2 },
    collider: { shape: 'pill', radius: PILL_RADIUS, height: PILL_HEIGHT, center: [0, PILL_CENTER_Y, 0] },
    'character-controller': { moveSpeed: MOVE_SPEED, slopeLimitDeg: 50, stepHeight: 0.35, snapDist: 0.3 },
    scripts: [{ name: 'controller' }],
  },
})
entities.push({
  id: 'wren',
  name: 'Wren (visual, parented to physics proxy)',
  parent: 'wren-physics',
  components: {
    transform: { x: 0, y: 0, z: 0, rot: { x: 0, y: 0, z: 0 } },
    render: { modelName: 'model/wren', castShadow: true },
    scripts: [{ name: 'move', params: { turnRateDeg: TURN_RATE_DEG, proxy: 'wren-physics' } }],
  },
})

// --- Camera: iso follow over the square ---
entities.push({
  id: 'camera', name: 'camera (iso follow)', layer: 'camera',
  components: {
    transform: { x: 0, y: 0, z: 0 },
    camera: { fov: 58, near: 0.1, far: 500, mode: 'third-person-follow', focus: 'wren', active: true, yaw: 45, distance: 28, height: 18 },
  },
})

// --- Lights (day rig) ---
entities.push({
  id: 'hemi-light', name: 'day hemisphere',
  components: { transform: { x: TOWN_CX, y: 40, z: TOWN_CZ }, light: { type: 'hemisphere', color: '#e8dcc8', groundColor: '#7a6a4a', intensity: 0.75 } },
})
entities.push({
  id: 'sun', name: 'sun (day key)',
  components: {
    transform: { x: TOWN_CX + 20, y: 60, z: TOWN_CZ + 10 },
    light: { type: 'directional', color: '#ffe0b0', intensity: 3.0, castShadow: true, shadowMapSize: 2048, shadowExtent: 64, shadowRadius: 0.5, direction: [-32, -42, -18] },
  },
})

// ════════════════════════════ SCENE + WRITE ═════════════════════════════════
const scene = {
  version: 3,
  nextEntityId: 600,
  materials: {
    ground: { type: 'standard', color: '#ffffff', map: 'texture/dirt', uvRepeat: [40, 40], uvWrapS: 'repeat', uvWrapT: 'repeat', roughness: 0.97, metalness:0 },
    plaza: { type: 'standard', color: '#ffffff', map: 'texture/concrete', uvRepeat: [8, 8], uvWrapS: 'repeat', uvWrapT: 'repeat', roughness: 0.95, metalness: 0 },
    road: { type: 'standard', color: '#ffffff', map: 'texture/asphalt', uvRepeat: [8, 8], uvWrapS: 'repeat', uvWrapT: 'repeat', roughness: 0.9, metalness: 0 },
    concrete: { type: 'standard', color: '#675f51', roughness: 0.95, metalness: 0 },
    pole: { type: 'standard', color: '#33302b', roughness: 0.7, metalness: 0.2 },
    wood: { type: 'standard', color: '#6b5334', roughness: 0.9, metalness: 0 },
    rust: { type: 'standard', color: '#7a4a3a', roughness: 0.85, metalness: 0.1 },
    stucco: { type: 'standard', color: '#ffffff', map: 'texture/stucco', roughness: 0.95, metalness: 0 },
    rust_metal: { type: 'standard', color: '#ffffff', map: 'texture/rust_metal', roughness: 0.85, metalness: 0.1 },
    wood_planks: { type: 'standard', color: '#ffffff', map: 'texture/wood_planks', roughness: 0.9, metalness: 0 },
    adobe: { type: 'standard', color: '#d9c49c', roughness: 0.95, metalness: 0 },
    dark_wood: { type: 'standard', color: '#4a3a28', roughness: 0.9, metalness: 0 },
    canvas_red: { type: 'standard', color: '#a83a32', roughness: 0.9, metalness: 0 },
    canvas_teal: { type: 'standard', color: '#2e7a6c', roughness: 0.9, metalness: 0 },
    canvas_tan: { type: 'standard', color: '#c9b18a', roughness: 0.9, metalness: 0 },
    stripe: { type: 'standard', color: '#e8e4da', roughness: 0.9, metalness: 0 },
    stone: { type: 'standard', color: '#8d8779', roughness: 0.95, metalness: 0 },
    water: { type: 'standard', color: '#4a7a85', roughness: 0.25, metalness: 0.1 },
  },
  physics: { gravity: { x: 0, y: 20, z: 0 } },
  entities,
}

const out = join(root, 'scenes', 'town.json')
writeFileSync(out, JSON.stringify(scene, null, 1) + '\n')
console.log('wrote', out, '— entities:', scene.entities.length)

// --- LOT SCHEDULE: measured pads; all five are now filled by the wave-4 heroes ---
console.log('\nLOT SCHEDULE — pads now occupied by wave-4 hero builds (b-school, b-woodwork, b-clinic, b-forge, b-cottage):')
console.log('  A lot pad is s x s m. With ~1 m clearance each side an axis-aligned build fits up to (s-2) x (s-2).')
console.log('  Design the footprint to the lot, seat it facade-to-street at y=0.\n')
for (const l of LOTS) {
  const max = l.s - 2
  console.log(`  ${l.id.padEnd(6)} centre (${l.x},${l.z})  pad ${l.s}x${l.s} m  class ${l.cls.padEnd(6)}  max footprint ${max}x${max} m  (${l.note})`)
}