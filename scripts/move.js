/**
 * scripts/move.js — isometric character control: steering intent + facing.
 * Attached to the VISUAL entity ('wren'), which is parented to the invisible
 * physics proxy ('wren-physics': collider + character-controller + builtin
 * controller script). The proxy's kinematic body owns position; the engine's
 * world-cache composes the child's world transform from the parent every
 * frame (dirty-set expands down childrenOf chains), so the model follows the
 * body with zero copy code and zero lag.
 *
 * GAME-FORM script (5-arg update => registered through wrapGameScript, which
 * owns per-entity state: init on attach, gone on detach — no hand-rolled
 * state Map). Scene reference:
 *   components.scripts: [{ name: 'move', params: { turnRateDeg: 540, proxy: 'wren-physics' } }]
 *
 * THE CHAIN (all engine seams, zero hand-rolled movement):
 *   input.json 'move' (vector2: WASD composite + left stick)
 *     -> api.input.worldVector('move')   [input rotated into world space by
 *        the LIVE render camera yaw — screen-relative WASD for free; the
 *        Renderer stamps the camera pose every frame, zero host wiring]
 *     -> api.physics.setControllerIntent(proxyId, { moveX, moveZ })
 *        [FIRST-CLASS verb, persisted on the physics handle; FINDING-38: the
 *        old api.controllerIntent map form dies between calls]
 *     -> builtin 'controller' sweeps the proxy body; write-back syncs its
 *        transform; world-cache parents the visual entity onto it
 *
 * WHY FACING LIVES ON THE VISUAL ENTITY (engine gap, proven 2026-12-14):
 *   For a controller-driven entity there is NO working live facing seam:
 *   `t.rot` is stomped to scalar 0 every step by the physics write-back
 *   (rapier-backend.js writeBack — a controller body never rotates, so its
 *   rotation always snaps to zero), and the `t.rotation` alternate key —
 *   honored by the renderer's _rotation() — is IGNORED by the world-cache
 *   (world-cache.js reads `transform.rot` only, HARD CUT audit F24), which
 *   is the per-frame source for instanced model transforms. So the model
 *   never rotated from either key. The visual/proxy split dodges it: the
 *   visual entity carries NO body, so its `t.rot` persists, and world-cache
 *   reads `t.rot` — facing lands in the instance matrix through the normal
 *   path. (Engine-PR candidates: world-cache honoring `t.rotation`, or a
 *   controller-facing seam.)
 *
 * FACING MATH: smooth shortest-arc turn toward the movement direction at
 * turnRateDeg/s. Model forward is assumed +Z (three.js rotation.y convention
 * == forwardFromYaw's (sin, cos) convention); if a model turns out to be
 * -Z-forward, add PI to `target` (probe-verifiable: walk-toward-camera shot
 * shows face vs back).
 */
const TAU = Math.PI * 2

export default {
  params: {
    proxy: {
      type: 'string',
      default: 'wren-physics',
      label: 'Physics proxy entity',
      description: 'Entity id carrying the collider + character-controller this script steers.',
    },
    turnRateDeg: {
      type: 'number',
      default: 540,
      label: 'Turn rate (deg/s)',
      description: 'How fast the character rotates to face its movement direction.',
    },
    deadzone: {
      type: 'number',
      default: 0.01,
      min: 0,
      max: 0.5,
      label: 'Deadzone',
      description: 'Input magnitude below this counts as stand-still (stick drift guard).',
    },
  },

  update(state, dt, api, entityId, p) {
    if (!api || !api.physics || !api.input) return
    const rec = api.entity ? api.entity(entityId) : null
    const t = rec && rec.components && rec.components.transform
    if (!t) return

    const proxyId = p.proxy || 'wren-physics'
    const v = api.input.worldVector('move')
    const wx = v && v.length ? (v[0] || 0) : 0
    const wz = v && v.length ? (v[1] || 0) : 0
    const mag = Math.hypot(wx, wz)

    if (mag > (p.deadzone ?? 0.01)) {
      // Steering: world-space intent for the proxy's controller builtin.
      api.physics.setControllerIntent(proxyId, { moveX: wx, moveZ: wz })

      // Facing: shortest arc toward the movement direction, on the VISUAL
      // entity's t.rot (no body => no write-back stomp => world-cache reads it).
      const target = Math.atan2(wx, wz)
      if (state.yaw === undefined) {
        state.yaw = t.rot && typeof t.rot === 'object' ? (t.rot.y || 0) : 0
      }
      let d = (target - state.yaw) % TAU
      if (d > Math.PI) d -= TAU
      if (d < -Math.PI) d += TAU
      const maxStep = (((p.turnRateDeg ?? 540) * Math.PI) / 180) * dt
      state.yaw += Math.max(-maxStep, Math.min(maxStep, d))
      if (!t.rot || typeof t.rot !== 'object') t.rot = { x: 0, y: 0, z: 0 }
      t.rot.y = state.yaw
    } else {
      // Released: zero the intent so the controller stops this step.
      api.physics.setControllerIntent(proxyId, { moveX: 0, moveZ: 0 })
    }
  },
}