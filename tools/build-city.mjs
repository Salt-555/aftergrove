#!/usr/bin/env node
/**
 * build-city.mjs — generates tools/city-data.mjs: the literal layout of the
 * city ring beyond the town walls (wave 5). Run: node tools/build-city.mjs
 *
 * Deterministic by law (generator law: fixed literals, no RNG): index-
 * arithmetic patterns only. Layout, in world coords about the town centre
 * (20,20), distances Chebyshev (the terrain's flat metric):
 *
 *   - URBAN BAND d 55..85 — terrain is flat at y=0 out to d=85 (CITY_R).
 *   - 4 AVENUES (width 8, 'road'): continue the town road stubs through the
 *     four gates from the slab edge to the band edge (d 52..84).
 *   - RING ROAD (d=70 square, width 6, 'concrete') + INNER SERVICE ROAD
 *     (d=59 square, width 4, 'concrete'). Avenues layer 0.013 above them
 *     at the crossings (no z-fight).
 *   - 3 BUILDING ROWS per arm, facades facing the town:
 *       A shops   d 61..67   (depth 6,   h 4.2..6.8)
 *       B houses  d 73.5..80.5 (depth 7, h 5.2..8.2, rooftop-tank landmark
 *                     every 9th slot)
 *       F fringe  d 81..84.5 (depth 3.5, h 3..4.2, sparse shacks)
 *     Alleys (skipped slot + 2.5 m) every 7th slot on rows A/B; avenue
 *     strips (width 8 + 0.5 clearance) cut every row.
 *
 * Self-checks mirror gen-town's CITY asserts (band containment, pairwise
 * overlap, street clearance) so a bad layout fails HERE, not at generation.
 */
import { writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = dirname(dirname(fileURLToPath(import.meta.url))) // games/aftergrove
const CX = 20, CZ = 20
const BAND_IN = 55, BAND_OUT = 85
const round2 = (v) => Math.round(v * 100) / 100

// ── Streets ────────────────────────────────────────────────────────────────
const STREETS = [
  // avenues: slab edge -> band edge, through the gates (y layered above ring/inner)
  { id: 'city-ave-n', kind: 'avenue', x: 20, z: -48, sx: 8, sz: 32, y: 0.058, mat: 'road' },
  { id: 'city-ave-s', kind: 'avenue', x: 20, z: 88, sx: 8, sz: 32, y: 0.058, mat: 'road' },
  { id: 'city-ave-w', kind: 'avenue', x: -48, z: 20, sx: 32, sz: 8, y: 0.058, mat: 'road' },
  { id: 'city-ave-e', kind: 'avenue', x: 88, z: 20, sx: 32, sz: 8, y: 0.058, mat: 'road' },
  // ring road: d=70 square, width 6
  { id: 'city-ring-n', kind: 'ring', x: 20, z: -50, sx: 146, sz: 6, y: 0.042, mat: 'concrete' },
  { id: 'city-ring-s', kind: 'ring', x: 20, z: 90, sx: 146, sz: 6, y: 0.042, mat: 'concrete' },
  { id: 'city-ring-w', kind: 'ring', x: -50, z: 20, sx: 6, sz: 146, y: 0.042, mat: 'concrete' },
  { id: 'city-ring-e', kind: 'ring', x: 90, z: 20, sx: 6, sz: 146, y: 0.042, mat: 'concrete' },
  // inner service road: d=59 square, width 4 (legs stop 0.5 m short of the
  // building rows; corners join the N/S legs)
  { id: 'city-inner-n', kind: 'inner', x: 20, z: -39, sx: 122, sz: 4, y: 0.042, mat: 'concrete' },
  { id: 'city-inner-s', kind: 'inner', x: 20, z: 79, sx: 122, sz: 4, y: 0.042, mat: 'concrete' },
  { id: 'city-inner-w', kind: 'inner', x: -39, z: 20, sx: 4, sz: 122, y: 0.042, mat: 'concrete' },
  { id: 'city-inner-e', kind: 'inner', x: 79, z: 20, sx: 4, sz: 122, y: 0.042, mat: 'concrete' },
]

// ── Rows ───────────────────────────────────────────────────────────────────
// axis: the along-row world axis; fixed(d): the row's cross-axis centre for a
// band distance d; cut: the avenue strip [lo,hi] along the row axis to skip.
const ARM_DEFS = [
  // N/S rows own the full ring-square width (incl. corners); W/E rows yield
  // 0.5 m to them. Every row keeps >= 0.5 m off the ring/inner/avenue slabs.
  { arm: 'n', axis: 'x', rotY: 0, from: -46.5, to: 86.5, cut: [15.5, 24.5], fixed: (d) => ({ z: CZ - d }) },
  { arm: 's', axis: 'x', rotY: Math.PI, from: -46.5, to: 86.5, cut: [15.5, 24.5], fixed: (d) => ({ z: CZ + d }) },
  { arm: 'w', axis: 'z', rotY: Math.PI / 2, from: -41, to: 81, cut: [15.5, 24.5], fixed: (d) => ({ x: CX - d }) },
  { arm: 'e', axis: 'z', rotY: -Math.PI / 2, from: -41, to: 81, cut: [15.5, 24.5], fixed: (d) => ({ x: CX + d }) },
]
const ROW_DEFS = [
  { row: 'A', d: 64, depth: 5, widths: [5.5, 6.5, 5, 7, 6], heights: [4.5, 5.5, 4.2, 6.2, 5, 6.8, 4.8], gap: 1.0 },
  { row: 'B', d: 77, depth: 7, widths: [5.5, 7, 6, 7.5, 6.5], heights: [5.2, 6.5, 5.8, 7.5, 6.2, 8.2, 5.5, 7], gap: 1.0 },
  { row: 'F', d: 82.75, depth: 3.5, widths: [4.5, 5, 4, 5.5], heights: [3.2, 3.8, 3, 4.2], gap: 3.0 },
]
// City body palette: LIGHT variants only for concrete/slate — the default
// iso camera (yaw 45) sees the shadow sides of every building, and dark
// albedos (#675f51/#5d666e) crush to near-black under hemi 0.75 on faces
// turned from the sun. city_stone/city_slate lift shadow faces to a visible
// grey-brown. (Town materials untouched; concrete stays for streets/roofs.)
const BODIES = ['stucco', 'adobe', 'city_stone', 'brick', 'city_slate', 'sandstone', 'wood_planks']
const ROOFS = ['rust_metal', 'concrete', 'oilcloth', 'rust', 'wood_planks']

const BUILDINGS = []
for (const [ri, arm] of ARM_DEFS.entries()) {
  for (const rd of ROW_DEFS) {
    const { z, x } = arm.fixed(rd.d)
    let cur = arm.from
    let i = 0
    while (true) {
      const w = rd.widths[i % rd.widths.length]
      if (cur + w > arm.to) break
      const inCut = cur < arm.cut[1] && cur + w > arm.cut[0]
      const isAlley = rd.row !== 'F' && i % 7 === 6
      if (!inCut && !isAlley) {
        const c = cur + w / 2
        const landmark = rd.row === 'B' && i % 9 === 4
        BUILDINGS.push({
          id: `city-${arm.arm}${rd.row}-${String(i).padStart(2, '0')}`,
          x: round2(arm.axis === 'x' ? c : x),
          z: round2(arm.axis === 'x' ? z : c),
          rotY: arm.rotY,
          w: round2(w),
          d: round2(rd.depth),
          h: round2(landmark ? 9.5 + (i % 3) * 0.7 : rd.heights[i % rd.heights.length]),
          body: BODIES[(i * 3 + ri) % BODIES.length],
          roof: ROOFS[(i * 2 + ri + 1) % ROOFS.length],
          tank: landmark,
        })
      }
      cur += w + rd.gap + (isAlley ? 2.5 : 0)
      i++
    }
  }
}

// ── Self-checks (mirror gen-town's CITY asserts) ───────────────────────────
const errs = []
const dOf = (px, pz) => Math.max(Math.abs(px - CX), Math.abs(pz - CZ))
const swapWD = (b) => (Math.abs(Math.abs(b.rotY) - Math.PI / 2) < 1e-9 ? [b.d, b.w] : [b.w, b.d])
const rectOf = (b) => {
  const [wx, wz] = swapWD(b)
  return { x0: b.x - wx / 2, x1: b.x + wx / 2, z0: b.z - wz / 2, z1: b.z + wz / 2 }
}
const overlap = (a, b) => a.x0 < b.x1 && a.x1 > b.x0 && a.z0 < b.z1 && a.z1 > b.z0
const inflate = (r, m) => ({ x0: r.x0 - m, x1: r.x1 + m, z0: r.z0 - m, z1: r.z1 + m })

for (const b of BUILDINGS) {
  const r = rectOf(b)
  for (const [px, pz] of [[r.x0, r.z0], [r.x1, r.z0], [r.x0, r.z1], [r.x1, r.z1]]) {
    const d = dOf(px, pz)
    if (d < BAND_IN - 0.5 || d > BAND_OUT + 0.5) errs.push(`CITY-BAND ${b.id} corner d=${d.toFixed(2)}`)
  }
}
for (let i = 0; i < BUILDINGS.length; i++) {
  for (let j = i + 1; j < BUILDINGS.length; j++) {
    if (overlap(rectOf(BUILDINGS[i]), rectOf(BUILDINGS[j]))) errs.push(`CITY-OVERLAP ${BUILDINGS[i].id} x ${BUILDINGS[j].id}`)
  }
}
for (const b of BUILDINGS) {
  const r = inflate(rectOf(b), 0.2)
  for (const s of STREETS) {
    const sr = { x0: s.x - s.sx / 2, x1: s.x + s.sx / 2, z0: s.z - s.sz / 2, z1: s.z + s.sz / 2 }
    if (overlap(r, sr)) errs.push(`CITY-HITS-STREET ${b.id} x ${s.id}`)
  }
}
for (const s of STREETS) {
  const sr = { x0: s.x - s.sx / 2, x1: s.x + s.sx / 2, z0: s.z - s.sz / 2, z1: s.z + s.sz / 2 }
  for (const [px, pz] of [[sr.x0, sr.z0], [sr.x1, sr.z0], [sr.x0, sr.z1], [sr.x1, sr.z1]]) {
    const d = dOf(px, pz)
    if (d < 51.5 || d > BAND_OUT + 0.5) errs.push(`STREET-BAND ${s.id} corner d=${d.toFixed(2)}`)
  }
}

if (errs.length) {
  console.error('CITY LAYOUT ERRORS:\n  ' + errs.join('\n  '))
  process.exit(1)
}

// ── Emit ───────────────────────────────────────────────────────────────────
const fmt = (o) => JSON.stringify(o)
const body =
  '// GENERATED by tools/build-city.mjs — do not edit by hand; re-run the driver.\n' +
  '// Literal city-ring layout (wave 5): streets + buildings beyond the walls.\n' +
  `// ${BUILDINGS.length} buildings, ${STREETS.length} street slabs. Deterministic: no RNG.\n\n` +
  'export const CITY_STREETS = [\n' + STREETS.map((s) => '  ' + fmt(s)).join(',\n') + ',\n]\n\n' +
  'export const CITY_BUILDINGS = [\n' + BUILDINGS.map((b) => '  ' + fmt(b)).join(',\n') + ',\n]\n'
writeFileSync(join(root, 'tools', 'city-data.mjs'), body)
const tanks = BUILDINGS.filter((b) => b.tank).length
console.log(`city-data.mjs written — ${BUILDINGS.length} buildings (${tanks} tank landmarks), ${STREETS.length} streets; all self-checks pass`)
