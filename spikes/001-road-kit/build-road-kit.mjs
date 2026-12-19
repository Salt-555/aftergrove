#!/usr/bin/env node
// Throwaway modular road-kit spike. Generates exact-size Sculta sources and exports GLBs.
import { mkdirSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const modelsDir = join(here, 'models')
mkdirSync(modelsDir, { recursive: true })
const fmt = (n) => String(Math.round(n * 1e6) / 1e6)
const MAT = {
  asphalt: 'mat("asphalt", color=(0.20, 0.21, 0.22), roughness=0.98)',
  patch: 'mat("asphalt_patch", color=(0.105, 0.115, 0.125), roughness=1.0)',
  joint: 'mat("road_joint", color=(0.075, 0.085, 0.095), roughness=1.0)',
}
const header = (title) => `# ${title}\n# Spike 001: 6 m ring modules, Z-up metres.\nunits("m")\n`

function tile(prefix, cx, cy, variant) {
  const layouts = {
    corner: { px: 1.15, py: 0.85, cx: -1.15, cy: -0.75 },
    east: { px: -1.25, py: 0.85, cx: 1.15, cy: -0.75 },
    south: { px: 0.90, py: -1.00, cx: -1.10, cy: 0.80 },
  }
  const p = layouts[variant]
  const x = (v) => fmt(cx + v)
  const y = (v) => fmt(cy + v)
  return `${prefix}_base = box(6, 6, 0.06, at=(${fmt(cx)}, ${fmt(cy)}, 0.045))
  | cut(box(1.10, 0.75, 0.04, at=(${x(p.px)}, ${y(p.py)}, 0.065)))
  | cut(box(0.08, 2.00, 0.04, at=(${x(p.cx)}, ${y(p.cy)}, 0.065)))
  | ${MAT.asphalt}

${prefix}_pothole = box(1.00, 0.65, 0.02, at=(${x(p.px)}, ${y(p.py)}, 0.052))
  | ${MAT.patch}

${prefix}_crack = box(0.05, 1.85, 0.02, at=(${x(p.cx)}, ${y(p.cy)}, 0.052))
  | ${MAT.patch}
`
}

const jointEast = `east_joint = box(0.12, 6, 0.05, at=(3.04, 0, 0.04))
  | ${MAT.joint}
`
const jointSouth = `south_joint = box(6, 0.12, 0.05, at=(0, -3.04, 0.04))
  | ${MAT.joint}
`
const sources = {
  road_straight: header('Straight ring module') + tile('road', 0, 0, 'east'),
  road_corner: header('Corner ring module') + tile('corner', 0, 0, 'corner'),
  road_joint: header('Recessed ring joint') + `joint = box(0.12, 6, 0.05, at=(0, 0, 0.04))\n  | ${MAT.joint}\n`,
  road_seam_preview: header('Northwest corner seam preview') +
    tile('corner', 0, 0, 'corner') +
    tile('east', 6.08, 0, 'east') +
    tile('south', 0, -6.08, 'south') +
    jointEast + jointSouth,
}

for (const [name, source] of Object.entries(sources)) {
  writeFileSync(join(here, `${name}.sculta`), source)
}

const SCULTA = ['npx', ['-y', '-p', 'sculta-3d@0.4.7', 'sculta']]
function evaluate(name, view = 'iso') {
  const src = join(here, `${name}.sculta`)
  const glb = join(modelsDir, `${name}.glb`)
  const png = join(here, `${name}${view === 'quad' ? '' : `-${view}`}.png`)
  const out = execFileSync(SCULTA[0], [...SCULTA[1], 'eval', src, '--scene', '--strict', '--out', glb, '--render', png, '--view', view, '--size', '1024'], {
    cwd: here,
    encoding: 'utf8',
    timeout: 240000,
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  const wt = out.match(/WT=(\w+)/g) || []
  if (wt.some((w) => w !== 'WT=ok')) throw new Error(`${name}: ${wt.join(' ')}`)
  writeFileSync(join(here, `${name}-${view}.log`), out)
  console.log(`\n${name} [${view}]`)
  console.log(out.trim().split('\n').slice(-8).join('\n'))
}

for (const name of ['road_straight', 'road_corner', 'road_joint']) evaluate(name, 'iso')
evaluate('road_seam_preview', 'quad')
evaluate('road_seam_preview', 'iso')
evaluate('road_seam_preview', 'top')
console.log(`\nExported GLBs to ${modelsDir}`)
