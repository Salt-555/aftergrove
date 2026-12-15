/**
 * Pipeline-test scene generator — deterministic, fixed literals, NO RNG
 * (scaffold law: scenes are GENERATED ONLY; regenerate + rebuild each
 * iteration, never hand-edit the JSON).
 *
 * Emits scenes/pipeline-test.json:
 *   - 60 m ground field
 *   - Wren via the play-mode manifest path (render.modelName: 'wren')
 *   - iso third-person-follow camera (yaw 45, distance 6, height 7 -> ~49°
 *     down-look; fov 50 keeps perspective mild = Fallout-2-ish iso read)
 *   - day hemisphere + directional sun (zone-shaped light entities)
 *   - crates + a slab as human-scale references next to Wren (~1.77 m)
 *
 * GROUNDING NOTE: the instanced model draw path renders RAW geometry x
 * baseScale and BYPASSES placeModelOnGround centering (renderer.js
 * modelMesh docs, proven 2026-11-03). Wren's raw GLB feet sit at y=-0.435;
 * manifest scale 2 puts them at -0.87, so the entity transform carries
 * y=+0.87 to stand her on the ground.
 */
import { writeFileSync, mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
mkdirSync(join(root, 'scenes'), { recursive: true })

const WREN_SCALE = 2
const WREN_FEET_RAW = -0.435
const WREN_Y = -(WREN_FEET_RAW * WREN_SCALE) // +0.87

const scene = {
  version: 3,
  nextEntityId: 100,
  materials: {
    ground: { type: 'standard', color: '#77804f', roughness: 0.95, metalness: 0 },
    crate: { type: 'standard', color: '#8a6b45', roughness: 0.85, metalness: 0 },
    slab: { type: 'standard', color: '#9a958a', roughness: 0.9, metalness: 0 },
  },
  entities: [
    {
      id: 'ground',
      name: 'ground (60 m test field)',
      tags: ['floor'],
      components: {
        transform: { x: 0, y: -0.05, z: 0, scale: [60, 0.1, 60] },
        render: { mesh: 'box', material: 'ground', castShadow: false, receiveShadow: true },
      },
    },
    {
      id: 'wren',
      name: 'Wren (pipeline test)',
      components: {
        transform: { x: 0, y: WREN_Y, z: 0 },
        // MANIFEST-ID FORM: bare model refs are removed by the engine —
        // references resolve against assets/manifest.json as "model/<id>"
        // (loud console.error + fallback box on a bare name, proven by probe).
        render: { modelName: 'model/wren', castShadow: true },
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
      },
    },
    {
      id: 'crate-2',
      name: 'crate (0.6 m scale ref)',
      components: {
        transform: { x: 2.5, y: 0.3, z: -0.5, scale: [0.6, 0.6, 0.6] },
        render: { mesh: 'box', material: 'crate', castShadow: true, receiveShadow: true },
      },
    },
    {
      id: 'slab-1',
      name: 'low slab (1.2 m scale ref)',
      components: {
        transform: { x: -1.7, y: 0.6, z: 0.9, scale: [0.3, 1.2, 2.4] },
        render: { mesh: 'box', material: 'slab', castShadow: true, receiveShadow: true },
      },
    },
  ],
}

const out = join(root, 'scenes', 'pipeline-test.json')
writeFileSync(out, JSON.stringify(scene, null, 1) + '\n')
console.log('wrote', out, '— entities:', scene.entities.length)