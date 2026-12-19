#!/usr/bin/env node
/**
 * Parametric modular road overlays for Aftergrove.
 *
 * The existing road slabs remain as layout substrate. This driver bakes one
 * exact-fit Sculta assembly per ROADS/RING_ROADS rectangle. Shared junctions
 * stay clean; the visible surface gets irregular pothole pockets, branching
 * cracks, layered wheel-track wear, and shallow broken-edge chips.
 * Generated placement data is consumed by tools/gen-town.mjs; its fit gate
 * fails if the mirrored town constants drift.
 *
 * Usage: node tools/sculta/build-road-kit.mjs [--no-install] [--only=road-n]
 */
import { mkdirSync, writeFileSync, copyFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const root = join(here, '..', '..')
const kitDir = join(here, 'road_kit')
const modelsDir = join(root, 'assets', 'models')
const dataPath = join(root, 'tools', 'road-kit-data.mjs')
const doInstall = !process.argv.includes('--no-install')
const onlyArg = process.argv.find((arg) => arg.startsWith('--only='))
mkdirSync(kitDir, { recursive: true })
mkdirSync(modelsDir, { recursive: true })

const TOP = 0.096
const BOTTOM = 0.076
const POTHOLE_FLOOR = 0.079
const CRACK_FLOOR = 0.087
const EDGE_FLOOR = 0.083
const CUT_TH = 0.02
const WEAR_BOTTOM = TOP - 0.001
const WEAR_TOP = TOP + 0.0012
const WEAR_INNER_BOTTOM = TOP + 0.0007
const WEAR_INNER_TOP = TOP + 0.0016
const fmt = (n) => String(Math.round(n * 1e6) / 1e6)
const MAT = {
  asphalt: 'mat("asphalt", color=(0.20, 0.21, 0.22), roughness=0.98)',
  pothole: 'mat("pothole_floor", color=(0.045, 0.050, 0.055), roughness=1.0)',
  crack: 'mat("crack_floor", color=(0.025, 0.030, 0.035), roughness=1.0)',
  edge: 'mat("edge_spall", color=(0.115, 0.105, 0.090), roughness=1.0)',
  wearDark: 'mat("wear_dark", color=(0.145, 0.155, 0.165), roughness=1.0)',
  wearLight: 'mat("wear_light", color=(0.245, 0.235, 0.215), roughness=1.0)',
  rubble: 'mat("rubble", color=(0.30, 0.29, 0.27), roughness=1.0)',
}

const ROADS = [
  { id: 'road-n', x: 20, z: -14.5, sx: 8, sz: 35, axis: 'z', modules: 6 },
  { id: 'road-s', x: 20, z: 54.5, sx: 8, sz: 35, axis: 'z', modules: 6 },
  { id: 'road-w', x: -14.5, z: 20, sx: 35, sz: 8, axis: 'x', modules: 6 },
  { id: 'road-e', x: 54.5, z: 20, sx: 35, sz: 8, axis: 'x', modules: 6 },
]
const RING_ROADS = [
  { id: 'ring-n', x: 20, z: 6, sx: 22, sz: 6, axis: 'x', modules: 4 },
  { id: 'ring-s', x: 20, z: 34, sx: 22, sz: 6, axis: 'x', modules: 4 },
  { id: 'ring-w', x: 6, z: 20, sx: 6, sz: 22, axis: 'z', modules: 4 },
  { id: 'ring-e', x: 34, z: 20, sx: 6, sz: 22, axis: 'z', modules: 4 },
  { id: 'ring-nw', x: 6, z: 6, sx: 6, sz: 6, axis: 'corner', modules: 1 },
  { id: 'ring-ne', x: 34, z: 6, sx: 6, sz: 6, axis: 'corner', modules: 1 },
  { id: 'ring-sw', x: 6, z: 34, sx: 6, sz: 6, axis: 'corner', modules: 1 },
  { id: 'ring-se', x: 34, z: 34, sx: 6, sz: 6, axis: 'corner', modules: 1 },
]
const ALL = [...ROADS, ...RING_ROADS]
const selected = onlyArg ? ALL.filter((r) => r.id === onlyArg.slice(7)) : ALL
if (onlyArg && selected.length !== 1) throw new Error(`Unknown --only road: ${onlyArg.slice(7)}`)
const byId = new Map(ALL.map((r) => [r.id, r]))
const rect = (r) => ({ x0: r.x - r.sx / 2, x1: r.x + r.sx / 2, z0: r.z - r.sz / 2, z1: r.z + r.sz / 2 })
const connections = [
  { a: 'ring-nw', b: 'ring-n', x: 9, z: 6, tangent: 'z', width: 6, owner: 'ring-nw' },
  { a: 'ring-nw', b: 'ring-w', x: 6, z: 9, tangent: 'x', width: 6, owner: 'ring-nw' },
  { a: 'ring-ne', b: 'ring-n', x: 31, z: 6, tangent: 'z', width: 6, owner: 'ring-ne' },
  { a: 'ring-ne', b: 'ring-e', x: 34, z: 9, tangent: 'x', width: 6, owner: 'ring-ne' },
  { a: 'ring-sw', b: 'ring-s', x: 9, z: 34, tangent: 'z', width: 6, owner: 'ring-sw' },
  { a: 'ring-sw', b: 'ring-w', x: 6, z: 31, tangent: 'x', width: 6, owner: 'ring-sw' },
  { a: 'ring-se', b: 'ring-s', x: 31, z: 34, tangent: 'z', width: 6, owner: 'ring-se' },
  { a: 'ring-se', b: 'ring-e', x: 34, z: 31, tangent: 'x', width: 6, owner: 'ring-se' },
  { a: 'road-n', b: 'ring-n', x: 20, z: 3, tangent: 'x', width: 8, owner: 'ring-n' },
  { a: 'road-s', b: 'ring-s', x: 20, z: 37, tangent: 'x', width: 8, owner: 'ring-s' },
  { a: 'road-w', b: 'ring-w', x: 3, z: 20, tangent: 'z', width: 8, owner: 'ring-w' },
  { a: 'road-e', b: 'ring-e', x: 37, z: 20, tangent: 'z', width: 8, owner: 'ring-e' },
]
const eps = 1e-6
for (const c of connections) {
  const a = byId.get(c.a), b = byId.get(c.b)
  if (!a || !b || c.owner !== c.a && c.owner !== c.b) throw new Error(`bad connection ${c.a}/${c.b}`)
  const ra = rect(a), rb = rect(b)
  const touches = (r) => c.tangent === 'x'
    ? Math.abs(r.z0 - c.z) < eps || Math.abs(r.z1 - c.z) < eps
    : Math.abs(r.x0 - c.x) < eps || Math.abs(r.x1 - c.x) < eps
  if (!touches(ra) || !touches(rb)) throw new Error(`connection does not touch shared edge ${c.a}/${c.b}`)
  const overlap = c.tangent === 'x'
    ? [Math.max(ra.x0, rb.x0), Math.min(ra.x1, rb.x1)]
    : [Math.max(ra.z0, rb.z0), Math.min(ra.z1, rb.z1)]
  const center = c.tangent === 'x' ? c.x : c.z
  if (center - c.width / 2 < overlap[0] - eps || center + c.width / 2 > overlap[1] + eps)
    throw new Error(`connection width outside shared edge ${c.a}/${c.b}`)
}

function makeRng(seed) {
  let h = 2166136261
  for (const ch of seed) h = Math.imul(h ^ ch.charCodeAt(0), 16777619)
  return () => {
    h += 0x6D2B79F5
    let t = h
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const header = (r) => `# Aftergrove modular road overlay: ${r.id}\n` +
  `# GENERATED by tools/sculta/build-road-kit.mjs — do not hand-edit.\n` +
  `# Exact rectangle ${fmt(r.sx)} x ${fmt(r.sz)} m; Z-up metres.\n` +
  `# Visible top y=${TOP}; substrate top y=0.075; shared joints remain exact.\n` +
  `units("m")\n`
const boxWorld = (r, x, z, sx, sz, centerZ, th) =>
  `box(${fmt(sx)}, ${fmt(sz)}, ${fmt(th)}, at=(${fmt(x - r.x)}, ${fmt(-(z - r.z))}, ${fmt(centerZ)}))`

function sourceFor(r) {
  const prefix = r.id.replace(/-/g, '_')
  const axis = r.axis === 'corner' ? 'x' : r.axis
  const longSize = axis === 'x' ? r.sx : r.sz
  const shortSize = axis === 'x' ? r.sz : r.sx
  const rng = makeRng(r.id)
  const rand = (a, b) => a + (b - a) * rng()
  const toLocal = (p) => axis === 'x' ? { x: p.u, y: -p.v } : { x: p.v, y: -p.u }
  const polygon = (points) => {
    const pts = points.map((p) => toLocal(p))
    let area = 0
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length]
      area += a.x * b.y - b.x * a.y
    }
    if (area < 0) pts.reverse()
    return `[${pts.map((p) => `(${fmt(p.x)}, ${fmt(p.y)})`).join(', ')}]`
  }
  const extrude = (points, z0, z1) => `extrude2d(${polygon(points)}, ${fmt(z0)}, ${fmt(z1)})`
  const combine = (exprs) => exprs.length
    ? exprs[0] + exprs.slice(1).map((expr) => `\n  | add(${expr})`).join('')
    : null
  const cutAll = (expr, cuts) => cuts.reduce((out, cut) => `${out}\n  | cut(${cut})`, expr)
  const finish = (expr, material) => `${expr}\n  | unwrap()\n  | ${material}`
  const scalePoly = (points, cx, cy, scale) => points.map((p) => ({
    u: cx + (p.u - cx) * scale,
    v: cy + (p.v - cy) * scale,
  }))
  const clampPoly = (points) => points.map((p) => ({
    u: Math.max(-longSize / 2 + 0.005, Math.min(longSize / 2 - 0.005, p.u)),
    v: Math.max(-shortSize / 2 + 0.005, Math.min(shortSize / 2 - 0.005, p.v)),
  }))
  const blob = (cx, cy, rx, ry, segments = 14, rough = 0.25) => {
    const pts = []
    const phase = rand(0, Math.PI * 2)
    const notch = Math.floor(rand(0, segments))
    for (let k = 0; k < segments; k++) {
      const step = Math.PI * 2 / segments
      const a = phase + k * step + rand(-0.12, 0.12) * step
      let f = 1 + rand(-rough, rough)
      if (k === notch) f *= rand(0.62, 0.82)
      pts.push({ u: cx + Math.cos(a) * rx * f, v: cy + Math.sin(a) * ry * f })
    }
    return pts
  }
  const ribbon = (points, width) => {
    const left = [], right = []
    for (let i = 0; i < points.length; i++) {
      const prev = points[Math.max(0, i - 1)]
      const next = points[Math.min(points.length - 1, i + 1)]
      const dx = next.u - prev.u, dy = next.v - prev.v
      const len = Math.max(0.0001, Math.hypot(dx, dy))
      const nx = -dy / len, ny = dx / len
      const taper = 1 - 0.68 * i / Math.max(1, points.length - 1)
      const w = width * taper * rand(0.82, 1.18) * 0.5
      left.push({ u: points[i].u + nx * w, v: points[i].v + ny * w })
      right.push({ u: points[i].u - nx * w, v: points[i].v - ny * w })
    }
    return [...left, ...right.reverse()]
  }

  const potholeCutters = []
  const crackCutters = []
  const edgeCutters = []
  const rimOuter = []
  const potholeFloors = []
  const crackFloors = []
  const edgeFloors = []
  const rocks = []
  const potholeData = []
  const parts = []

  const addCrack = (points, width) => {
    if (points.length < 3) return
    const poly = ribbon(points, width)
    crackCutters.push(extrude(poly, CRACK_FLOOR, TOP + 0.02))
    crackFloors.push(poly)
  }
  const makeCrack = (start, angle, length, width, steps) => {
    const points = [start]
    let a = angle
    for (let i = 0; i < steps; i++) {
      a += rand(-0.38, 0.38)
      const step = length / steps * rand(0.72, 1.28)
      const last = points[points.length - 1]
      const next = { u: last.u + Math.cos(a) * step, v: last.v + Math.sin(a) * step }
      if (Math.abs(next.u) > longSize / 2 - 0.18 || Math.abs(next.v) > shortSize / 2 - 0.18) break
      points.push(next)
    }
    if (points.length >= 3) addCrack(points, width)
    return points
  }

  // Shared edges are exact-fit butt joints. No recessed strip or protruding
  // connection part: either would shift the model bbox center and make a dark
  // straight seam. Damage is kept clear of these junctions separately.

  // Pothole pockets are seeded irregular polygons. Each has a ragged spall
  // rim, a recessed dark floor, and a small aggregate chunk in the bottom.
  const potholeCount = r.axis === 'corner' ? 1 : Math.max(1, Math.round(longSize / 7))
  const cornerScale = r.axis === 'corner' ? 0.68 : 1
  for (let i = 0; i < potholeCount; i++) {
    const usable = Math.max(0.5, longSize - 2.4)
    let u = -longSize / 2 + 1.2 + (i + 0.5) * usable / potholeCount + rand(-0.55, 0.55)
    let v = (i % 2 === 0 ? -1 : 1) * shortSize * 0.20 + rand(-0.18, 0.18)
    if (r.axis === 'corner') {
      u = rand(-0.35, 0.35)
      v = rand(-0.35, 0.35)
    }
    let rx = rand(0.78, 1.35) * cornerScale
    let ry = rand(0.48, 0.82) * cornerScale
    rx = Math.min(rx, longSize / 2 - Math.abs(u) - 0.42)
    ry = Math.min(ry, shortSize / 2 - Math.abs(v) - 0.34)
    if (rx < 0.28 || ry < 0.24) continue
    const inner = blob(u, v, rx, ry, 14, 0.28)
    const outer = blob(u, v, rx + 0.14, ry + 0.14, 16, 0.34)
    potholeData.push({ u, v, rx, ry })
    potholeCutters.push(extrude(inner, POTHOLE_FLOOR, TOP + 0.02))
    rimOuter.push(outer)
    potholeFloors.push(scalePoly(inner, u, v, 0.94))

    const rockR = rand(0.018, 0.028) * cornerScale
    const rockAt = toLocal({ u: u + rand(-0.25, 0.25) * rx, v: v + rand(-0.25, 0.25) * ry })
    rocks.push(`icosphere(${fmt(rockR)}, subdiv=0, at=(${fmt(rockAt.x)}, ${fmt(rockAt.y)}, ${fmt(POTHOLE_FLOOR + rockR * 0.90)}))`)

    // Main fissure starts inside the pocket so it joins the rim cleanly.
    const a = rand(0, Math.PI * 2)
    const start = { u: u + Math.cos(a) * rx * 0.90, v: v + Math.sin(a) * ry * 0.90 }
    const width = rand(0.075, 0.125) * cornerScale
    const main = makeCrack(start, a + rand(-0.35, 0.35), rand(1.2, 2.8) * cornerScale, width, 5 + Math.floor(rand(0, 3)))
    if (main.length >= 3) {
      const branches = rng() < 0.65 ? 2 : 3
      for (let b = 0; b < branches; b++) {
        const index = Math.min(main.length - 2, 1 + Math.floor(rand(0, main.length - 2)))
        const p = main[index]
        const prev = main[index - 1], next = main[index + 1]
        const direction = Math.atan2(next.v - prev.v, next.u - prev.u)
        const branchAngle = direction + (rng() < 0.5 ? -1 : 1) * rand(0.65, 1.15)
        makeCrack(p, branchAngle, rand(0.55, 1.35) * cornerScale, width * rand(0.42, 0.62), 3 + Math.floor(rand(0, 2)))
      }
    }
  }

  // Shallow edge chips remove only the top asphalt layer. Their cutters overrun
  // the edge slightly, while their dark floors stay inside the road envelope.
  const cornerEdges = {
    'ring-nw': [{ fixed: 'u', value: -longSize / 2 }, { fixed: 'v', value: -shortSize / 2 }],
    'ring-ne': [{ fixed: 'u', value: longSize / 2 }, { fixed: 'v', value: -shortSize / 2 }],
    'ring-sw': [{ fixed: 'u', value: -longSize / 2 }, { fixed: 'v', value: shortSize / 2 }],
    'ring-se': [{ fixed: 'u', value: longSize / 2 }, { fixed: 'v', value: shortSize / 2 }],
  }
  const edges = r.axis === 'corner' ? cornerEdges[r.id] : [
    { fixed: 'v', value: -shortSize / 2 },
    { fixed: 'v', value: shortSize / 2 },
  ]
  for (const edge of edges) {
    const sign = Math.sign(edge.value)
    const variableSize = edge.fixed === 'v' ? longSize : shortSize
    const chipCount = r.axis === 'corner' ? 2 : Math.max(2, Math.round(variableSize / 9))
    const edgePoint = (along, outward) => edge.fixed === 'v'
      ? { u: along, v: edge.value + sign * outward }
      : { u: edge.value + sign * outward, v: along }
    for (let j = 0; j < chipCount; j++) {
      const usable = variableSize - 1.6
      const pos = -variableSize / 2 + 0.8 + (j + 0.5) * usable / chipCount + rand(-0.35, 0.35)
      if (r.id.startsWith('ring-') && r.axis !== 'corner' && Math.abs(pos) < 1.5) continue
      const w = rand(0.48, 1.10) * (r.axis === 'corner' ? 0.75 : 1)
      const d = rand(0.18, 0.42) * (r.axis === 'corner' ? 0.75 : 1)
      const chip = [
        edgePoint(pos - w / 2, 0.10),
        edgePoint(pos - w / 2, 0),
        edgePoint(pos - w * 0.30, -d * 0.35),
        edgePoint(pos - w * 0.10, -d),
        edgePoint(pos + w * 0.15, -d * 0.65),
        edgePoint(pos + w * 0.35, -d * 0.20),
        edgePoint(pos + w / 2, 0),
        edgePoint(pos + w / 2, 0.10),
      ]
      edgeCutters.push(extrude(chip, EDGE_FLOOR, TOP + 0.02))
      edgeFloors.push(clampPoly(chip))
      const inward = edge.fixed === 'v'
        ? (sign > 0 ? -Math.PI / 2 : Math.PI / 2)
        : (sign > 0 ? Math.PI : 0)
      makeCrack(edgePoint(pos, -d * 0.85), inward + rand(-0.45, 0.45), rand(0.75, 1.65), rand(0.045, 0.075), 4)
    }
  }

  // Broad, low-contrast wear follows the wheel tracks. Two nested irregular
  // layers give it a worn center without introducing rectangular patches.
  const wearOuter = [], wearInner = []
  const wearCount = r.axis === 'corner' ? 1 : Math.max(1, Math.round(longSize / 12))
  const insideBase = (points, margin = 0.04) => points.every((p) =>
    Math.abs(p.u) <= longSize / 2 - margin && Math.abs(p.v) <= shortSize / 2 - margin)
  for (let j = 0; j < wearCount; j++) {
    let placed = false
    for (let attempt = 0; attempt < 30 && !placed; attempt++) {
      const u = rand(-longSize / 2 + 1.0, longSize / 2 - 1.0)
      const v = (j % 2 === 0 ? -1 : 1) * shortSize * rand(0.10, 0.20)
      const rx = Math.min(2.6, longSize * 0.11) * rand(0.75, 1.20)
      const ry = shortSize * rand(0.07, 0.12)
      if (Math.abs(v) + ry > shortSize / 2 - 0.35) continue
      const hitsPothole = potholeData.some((p) => {
        const du = (u - p.u) / (rx + p.rx + 0.20)
        const dv = (v - p.v) / (ry + p.ry + 0.20)
        return du * du + dv * dv < 1
      })
      if (hitsPothole) continue
      const outer = blob(u, v, rx, ry, 20, 0.30)
      const inner = blob(u + rand(-0.15, 0.15), v + rand(-0.10, 0.10), rx * 0.62, ry * 0.62, 16, 0.34)
      if (!insideBase(outer) || !insideBase(inner)) continue
      wearOuter.push(outer)
      wearInner.push(inner)
      placed = true
    }
  }

  const damageCuts = [...potholeCutters, ...crackCutters, ...edgeCutters]
  let base = `box(${fmt(r.sx)}, ${fmt(r.sz)}, ${fmt(TOP - BOTTOM)}, at=(0, 0, ${fmt((TOP + BOTTOM) / 2)}))`
  base = cutAll(base, damageCuts)
  parts.unshift(`${prefix}_base = ${finish(base, MAT.asphalt)}`)
  if (potholeFloors.length) parts.push(`${prefix}_pothole_floors = ${finish(combine(potholeFloors.map((p) => extrude(p, POTHOLE_FLOOR - 0.0008, POTHOLE_FLOOR + 0.0002))), MAT.pothole)}`)
  if (crackFloors.length) parts.push(`${prefix}_crack_floors = ${finish(combine(crackFloors.map((p) => extrude(p, CRACK_FLOOR - 0.0008, CRACK_FLOOR + 0.0002))), MAT.crack)}`)
  if (edgeFloors.length) parts.push(`${prefix}_edge_floors = ${finish(combine(edgeFloors.map((p) => extrude(p, EDGE_FLOOR - 0.0008, EDGE_FLOOR + 0.0002))), MAT.edge)}`)
  if (rimOuter.length) {
    const rims = cutAll(combine(rimOuter.map((p) => extrude(p, TOP - 0.001, TOP + 0.0012))), [...potholeCutters, ...crackCutters])
    parts.push(`${prefix}_spall_rims = ${finish(rims, MAT.edge)}`)
  }
  if (wearOuter.length) {
    const outer = cutAll(combine(wearOuter.map((p) => extrude(p, WEAR_BOTTOM, WEAR_TOP))), damageCuts)
    const inner = cutAll(combine(wearInner.map((p) => extrude(p, WEAR_INNER_BOTTOM, WEAR_INNER_TOP))), damageCuts)
    parts.push(`${prefix}_wear_outer = ${finish(outer, MAT.wearDark)}`)
    parts.push(`${prefix}_wear_inner = ${finish(inner, MAT.wearLight)}`)
  }
  if (rocks.length) parts.push(`${prefix}_rubble = ${finish(combine(rocks), MAT.rubble)}`)

  return header(r) + `\n${parts.join('\n\n')}\n`
}

const entries = ALL.map((r) => ({ id: r.id, model: `model/${r.id}-kit`, x: r.x, z: r.z, sx: r.sx, sz: r.sz }))
writeFileSync(dataPath, `// GENERATED by tools/sculta/build-road-kit.mjs — do not hand-edit.\n` +
  `export const ROAD_SURFACE_Y = ${TOP}\n` +
  `export const ROAD_KIT_BOTTOM_Y = ${BOTTOM}\n` +
  `export const ROAD_KIT = ${JSON.stringify(entries, null, 2)}\n`)
for (const r of selected) writeFileSync(join(kitDir, `${r.id}-kit.sculta`), sourceFor(r))

const SCULTA = ['npx', ['-y', '-p', 'sculta-3d@0.4.7', 'sculta']]
for (const r of selected) {
  const name = `${r.id}-kit`
  const src = join(kitDir, `${name}.sculta`)
  const glb = join(kitDir, `${name}.glb`)
  const png = join(kitDir, `${name}.png`)
  const out = execFileSync(SCULTA[0], [...SCULTA[1], 'eval', src, '--scene', '--strict', '--out', glb, '--render', png, '--view', 'iso', '--size', '1024'], {
    cwd: kitDir, encoding: 'utf8', timeout: 240000, stdio: ['ignore', 'pipe', 'pipe'],
  })
  const wt = out.match(/WT=(\w+)/g) || []
  if (wt.some((w) => w !== 'WT=ok')) throw new Error(`${name}: ${wt.join(' ')}`)
  writeFileSync(join(kitDir, `${name}.log`), out)
  if (doInstall) copyFileSync(glb, join(modelsDir, `${name}.glb`))
  const base = out.split('\n').find((line) => line.includes(`${r.id.replace(/-/g, '_')}_base:`))
  console.log(`${name}: ${base || 'base bbox missing'}`)
}
const topNames = new Set(selected.map((r) => `${r.id}-kit`))
for (const name of ['ring-n-kit', 'road-n-kit', 'ring-nw-kit'].filter((name) => topNames.has(name))) {
  const src = join(kitDir, `${name}.sculta`)
  const out = execFileSync(SCULTA[0], [...SCULTA[1], 'eval', src, '--scene', '--strict', '--out', join(kitDir, `${name}.glb`), '--render', join(kitDir, `${name}-top.png`), '--view', 'top', '--size', '1024'], {
    cwd: kitDir, encoding: 'utf8', timeout: 240000, stdio: ['ignore', 'pipe', 'pipe'],
  })
  writeFileSync(join(kitDir, `${name}-top.log`), out)
}
console.log(`\nGenerated ${selected.length} road assemblies; installed=${doInstall}`)
console.log(`Placement data: ${dataPath}`)
console.log(entries.map((e) => `${e.id}: ${e.model} at (${e.x}, ${e.z}) ${e.sx}x${e.sz}`).join('\n'))
