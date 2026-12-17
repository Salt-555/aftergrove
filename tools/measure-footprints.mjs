#!/usr/bin/env node
// measure-footprints.mjs — XZ footprint + height of every installed building GLB.
// The city layout reserves empty lots sized to these footprints "like a glove",
// so the numbers here are the source of truth for lot dimensions.
// Parses GLB directly (no deps): JSON chunk + BIN chunk, POSITION accessors,
// node transforms applied (TRS per node, scene root included).
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const MODELS = join(process.argv[2] || '/home/salt/CodingProjects/games/lylla/games/aftergrove/assets/models')
const NAMES = process.argv.slice(3).length
  ? process.argv.slice(3)
  : ['gas_station_sculta', 'diner_sculta', 'store_sculta', 'motel_sculta', 'bar_sculta', 'radio_sculta', 'fortified_garage']

const CT = { 5120: ['i8', 1], 5121: ['u8', 1], 5122: ['i16', 2], 5123: ['u16', 2], 5125: ['u32', 4], 5126: ['f32', 4] }

function matMul(a, b) { // 4x4 column-major (glTF), a*b
  const o = new Array(16)
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
    let s = 0
    for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]
    o[c * 4 + r] = s
  }
  return o
}
function matTRS(t, m, s) { // T * R * S (glTF node compose order)
  let M = [1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1]
  if (t) M = matMul(M, [1,0,0,0, 0,1,0,0, 0,0,1,0, t[0],t[1],t[2],1])
  if (m) M = matMul(M, m)
  if (s) M = matMul(M, [s[0],0,0,0, 0,s[1],0,0, 0,0,s[2],0, 0,0,0,1])
  return M
}
function applyM(m, p) {
  return [
    m[0]*p[0] + m[4]*p[1] + m[8]*p[2] + m[12],
    m[1]*p[0] + m[5]*p[1] + m[9]*p[2] + m[13],
    m[2]*p[0] + m[6]*p[1] + m[10]*p[2] + m[14],
  ]
}

for (const name of NAMES) {
  const file = join(MODELS, name + '.glb')
  let buf
  try { buf = readFileSync(file) } catch { console.log(name.padEnd(22), 'MISSING'); continue }
  if (buf.readUInt32LE(0) !== 0x46546c67) { console.log(name.padEnd(22), 'NOT A GLB'); continue }
  const jl = buf.readUInt32LE(12)
  const j = JSON.parse(buf.subarray(20, 20 + jl).toString('utf8'))
  const off = 20 + jl
  const bl = buf.readUInt32LE(off)
  const bin = buf.subarray(off + 8, off + 8 + bl)

  // world matrix per node
  const world = new Array(j.nodes.length).fill(null)
  const visit = (ni, parent) => {
    const n = j.nodes[ni]
    let M = parent
    if (n.matrix) M = matMul(parent, n.matrix)
    else M = matMul(parent, matTRS(n.translation, n.rotation, n.scale))
    world[ni] = M
    for (const c of n.children || []) visit(c, M)
  }
  const roots = j.scenes?.[j.scene || 0]?.nodes || j.nodes.map((_, i) => i).filter(i => !(j.nodes.some(n => (n.children||[]).includes(i))))
  for (const r of roots) if (world[r] === null) visit(r, [1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1])

  // bbox over all POSITION accessors reachable from meshes
  let minX = Infinity, minY = Infinity, minZ = Infinity, maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity
  let tris = 0
  const meshNodes = []
  j.nodes.forEach((n, i) => { if (n.mesh !== undefined) meshNodes.push(i) })
  for (const ni of meshNodes) {
    const mesh = j.meshes[j.nodes[ni].mesh]
    for (const prim of mesh.primitives) {
      const acc = j.accessors[prim.attributes.POSITION]
      if (acc.min && acc.max) {
        // accessor min/max are in mesh-local space; apply node world matrix to the 8 corners
        const [mn, mx] = [acc.min, acc.max]
        for (const x of [mn[0], mx[0]]) for (const y of [mn[1], mx[1]]) for (const z of [mn[2], mx[2]]) {
          const p = applyM(world[ni], [x, y, z])
          minX = Math.min(minX, p[0]); maxX = Math.max(maxX, p[0])
          minY = Math.min(minY, p[1]); maxY = Math.max(maxY, p[1])
          minZ = Math.min(minZ, p[2]); maxZ = Math.max(maxZ, p[2])
        }
      }
      if (prim.indices !== undefined) tris += j.accessors[prim.indices].count / 3
    }
  }
  const w = maxX - minX, d = maxZ - minZ, h = maxY - minY
  console.log(
    name.padEnd(22),
    `XZ ${w.toFixed(2)} x ${d.toFixed(2)} m`,
    `H ${h.toFixed(2)} m`,
    `yMin ${minY.toFixed(2)} yMax ${maxY.toFixed(2)}`,
    `tris ${Math.round(tris)}`,
  )
}