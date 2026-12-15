/**
 * Pre-build scene check (skill loop): import validateScene through the game's
 * OWN node_modules/lylla-engine symlink (never the repo clone), run it on
 * every scenes/*.json, print errors. Empty = VALID. Exit 1 on any failure.
 *
 * Deep-imports scene/scene.js (core-side, three-free) instead of the engine
 * barrel, so Node never touches browser-bound renderer modules.
 */
import { readFileSync, readdirSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const sceneMod = pathToFileURL(join(root, 'node_modules', 'lylla-engine', 'src', 'scene', 'scene.js')).href
const { validateScene } = await import(sceneMod)

let fail = 0
for (const f of readdirSync(join(root, 'scenes')).filter((x) => x.endsWith('.json')).sort()) {
  const scene = JSON.parse(readFileSync(join(root, 'scenes', f), 'utf8'))
  const res = await validateScene(scene)
  const errors = res && res.errors !== undefined ? res.errors : res
  const bad = Array.isArray(errors) ? errors.length > 0 : Boolean(errors && errors !== true)
  console.log(f, bad ? 'INVALID' : 'VALID')
  if (bad) {
    console.log(JSON.stringify(errors, null, 1))
    fail = 1
  }
}
process.exit(fail)