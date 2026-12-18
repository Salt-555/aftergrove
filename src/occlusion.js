/**
 * Camera occlusion cutout — the "see your character through walls" system.
 *
 * The engine has no built-in occlusion (verified 2026-12-17: no occlu/fade/
 * dither/xray anywhere in renderer.js). Its designed hide seam is the
 * per-entity `render.visible` flag: _isEffectivelyVisible() runs at every
 * collect path and entities are re-queried each frame, so a game-side flip
 * of `components.render.visible` hides a thing for exactly as long as it
 * stays flipped. No engine surgery, no material clones.
 *
 * Per frame, BEFORE renderer.render():
 *   1. Occluder list: every render entity with a world AABB taller than
 *      MIN_TOP (crates, barrels and road decals never block an iso view).
 *      Boxes come from three sources, in priority order:
 *        a. render.occBox — an exact world AABB emitted by the scene
 *           generator (model entities whose glTF origin is NOT the bbox
 *           center: the wave-4 hero fills with bx/bz offsets, the wave-5
 *           city). Static, cached on first resolve.
 *        b. transform scale — unit-box entities (props/slabs): scale = full
 *           dimensions, center at (x,y,z), rotY-aware AABB. Cached.
 *        c. api.modelBounds — model entities seated on their origin
 *           (wall-kit segments/gates/piers: symmetric, base y=0). Bounds
 *           resolve ASYNC with the GLB load; a null just skips the entity
 *           this frame and it retries once the renderer has measured it.
 *      Excluded: the terrain heightfield (components.terrain — not a box),
 *      wren herself (the focus), anything with no box story.
 *   2. Ray-test the camera -> focus-chest segment against every occluder
 *      (slab method; boxes inflated by MARGIN so the cutout starts slightly
 *      early and feels smooth). Boxes past the focus point stay visible.
 *   3. Diff against last frame's hidden set: flip render.visible on the
 *      deltas only. Everything is restored the moment it stops occluding.
 *
 * The camera pose is renderer.camera from the previous frame (the renderer
 * syncs the carrier pose during render) — one frame of lag, invisible at
 * these distances. Boxes are cached per entity id; the scene is static.
 */

const MARGIN = 0.3     // inflate occluder boxes so the cutout starts early
const END_PAD = 0.25   // don't hide boxes extending past the focus point
const MIN_TOP = 1.6    // shorter than this never blocks an iso view
const CHEST = 0.5      // focus target height above the physics-proxy origin

export function createOcclusion({ renderer }) {
  const boxCache = new Map()   // id -> world AABB (resolved only; nulls retry)
  let hidden = new Set()

  function worldBox(api, rec, id) {
    if (boxCache.has(id)) return boxCache.get(id)
    const c = rec.components
    const t = c.transform || {}
    const th = (t.rot && t.rot.y) || 0
    const cth = Math.abs(Math.cos(th)), sth = Math.abs(Math.sin(th))
    let box = null
    const ob = c.render && c.render.occBox
    if (ob) {
      box = ob
    } else if (c.render && c.render.mesh === 'box') {
      const sc = t.scale || [1, 1, 1]
      const ex = (sc[0] * cth + sc[2] * sth) / 2
      const ez = (sc[0] * sth + sc[2] * cth) / 2
      const x = t.x || 0, y = t.y || 0, z = t.z || 0
      box = { x0: x - ex, x1: x + ex, y0: y - sc[1] / 2, y1: y + sc[1] / 2, z0: z - ez, z1: z + ez }
    } else if (c.render && c.render.modelName && typeof api.modelBounds === 'function') {
      // Model seated on its origin: horizontal center at (x,z), base at y.
      const mb = api.modelBounds(c.render.modelName)
      if (mb) {
        const ex = (mb.x * cth + mb.z * sth) / 2
        const ez = (mb.x * sth + mb.z * cth) / 2
        const x = t.x || 0, z = t.z || 0, y = t.y || 0
        box = { x0: x - ex, x1: x + ex, y0: y, y1: y + mb.y, z0: z - ez, z1: z + ez }
      }
    }
    if (box) boxCache.set(id, box)
    return box
  }

  function focusWorld(api) {
    let id = 'wren'
    const camRec = api.entity('camera')
    const cc = camRec && camRec.components && camRec.components.camera
    if (cc && typeof cc.focus === 'string') id = cc.focus
    let rec = api.entity(id)
    const seen = new Set([id])
    while (rec && rec.parent && !seen.has(rec.parent)) {
      seen.add(rec.parent)
      const p = api.entity(rec.parent)
      if (!p) break
      rec = p
    }
    const t = rec && rec.components && rec.components.transform
    if (!t) return null
    return { x: t.x || 0, y: (t.y || 0) + CHEST, z: t.z || 0 }
  }

  // Slab test: does segment [camera, camera+dir*limit] hit the inflated box?
  // Camera inside the box counts as a hit (tmin stays 0, tmax stays limit).
  function segmentHitsBox(cx, cy, cz, dx, dy, dz, box, limit) {
    const m = MARGIN
    let tmin = 0, tmax = limit
    if (Math.abs(dx) < 1e-9) { if (cx < box.x0 - m || cx > box.x1 + m) return false }
    else {
      let t1 = (box.x0 - m - cx) / dx, t2 = (box.x1 + m - cx) / dx
      if (t1 > t2) { const s = t1; t1 = t2; t2 = s }
      if (t1 > tmin) tmin = t1
      if (t2 < tmax) tmax = t2
      if (tmin > tmax) return false
    }
    if (Math.abs(dy) < 1e-9) { if (cy < box.y0 - m || cy > box.y1 + m) return false }
    else {
      let t1 = (box.y0 - m - cy) / dy, t2 = (box.y1 + m - cy) / dy
      if (t1 > t2) { const s = t1; t1 = t2; t2 = s }
      if (t1 > tmin) tmin = t1
      if (t2 < tmax) tmax = t2
      if (tmin > tmax) return false
    }
    if (Math.abs(dz) < 1e-9) { if (cz < box.z0 - m || cz > box.z1 + m) return false }
    else {
      let t1 = (box.z0 - m - cz) / dz, t2 = (box.z1 + m - cz) / dz
      if (t1 > t2) { const s = t1; t1 = t2; t2 = s }
      if (t1 > tmin) tmin = t1
      if (t2 < tmax) tmax = t2
      if (tmin > tmax) return false
    }
    return true
  }

  function setVis(api, id, v) {
    const rec = api.entity(id)
    if (rec && rec.components && rec.components.render) rec.components.render.visible = v
  }

  function update(api) {
    const cam = renderer.camera
    if (!cam || !cam.position) return
    const focus = focusWorld(api)
    if (!focus) return
    const cx = cam.position.x, cy = cam.position.y, cz = cam.position.z
    let dx = focus.x - cx, dy = focus.y - cy, dz = focus.z - cz
    const dist = Math.hypot(dx, dy, dz)
    if (!(dist > 1e-3)) return
    dx /= dist; dy /= dist; dz /= dist
    const limit = dist - END_PAD

    const next = new Set()
    const ids = api.query({ has: 'render' }) || []
    for (const id of ids) {
      if (id === 'wren') continue
      const rec = api.entity(id)
      if (!rec || !rec.components) continue
      if (rec.components.terrain) continue   // heightfield — not a box
      const box = worldBox(api, rec, id)
      if (!box || box.y1 <= MIN_TOP) continue
      if (segmentHitsBox(cx, cy, cz, dx, dy, dz, box, limit)) next.add(id)
    }
    for (const id of hidden) if (!next.has(id)) setVis(api, id, true)
    for (const id of next) if (!hidden.has(id)) setVis(api, id, false)
    hidden = next
  }

  return { update }
}
