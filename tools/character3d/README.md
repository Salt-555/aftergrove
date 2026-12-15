# Character 3D pipeline — A-pose → TRELLIS.2 → rig-ready

Validated end-to-end 2026-12-10/11. Makes a game character from a single ComfyUI-generated
A-pose image: image-to-3D reconstruction → clean quad retopo → texture bake → rig-ready GLB.
Salvaged from `~/.hermes/cache/scratch/` (prunes at 24h idle) on 2026-12-11.

## Pipeline

| Stage | Tool | Script / graph | Output |
|-------|------|----------------|--------|
| 1. A-pose image | ComfyUI + Qwen 2.1 turbo | `qwen_character_body.json` | `character_apose_*.png` |
| 2. Image-to-3D | ComfyUI TRELLIS.2 (native node) | `trellis2_build_api.py` → `trellis2_image_to_model_api.json` | `output/3d/ComfyUI_<n>.glb` |
| 3. Retopo | Blender voxel remesh | `retopo_final.py` | `CHAR_rig_retopo.glb` |
| 4. Bake + scale + export | Blender Cycles (CPU) | `bake_rigready.py` | `CHAR_rigready.glb` / `.blend` |
| 5. Render / QA | Blender | `render_glb.py`, `trellis2_render.py` | front / 3-4 / side / top PNGs |

### Stage 2 — the branch that matters
- Node `122` LoadImage: copy the A-pose PNG into ComfyUI `input/` first (LoadImage only reads there).
- Node `316` PrimitiveBoolean: `false` = Pixal3D (hard-surface / props), `true` = TRELLIS.2 (characters).
- **Characters → TRELLIS.2 (`316=true`).** It won the 2026-12-10 same-input A/B on face readability,
  hair, proportions and palette. Pixal3D flattens a character to desaturated beige/gray.
- Submit through the `:8188` gate, never `:8189` direct. TRELLIS.2 peaks ~50 GB VRAM — `POST /free`
  comfy's cache first if an LLM co-runs the Blackwell.

### Stage 3 — retopo
- Quadriflow was rejected repeatedly (strict manifold+normals acceptance it would not satisfy even
  at 0 non-manifold edges). Voxel remesh at target density yields a clean closed all-quad mesh in
  one robust pass.
- `blender --background --python retopo_final.py -- <master.glb> <out.glb> [voxel=0.005]`

### Stage 4 — bake
- `blender --background --python bake_rigready.py -- <retopo.glb> <master.glb> <outdir>`
- Smart-project UVs on the retopo, bake DIFFUSE/NORMAL/AO from the high-poly master
  (selected-to-active), scale to 1.75 m, ground feet, export GLB + .blend.
- **Master must be the RAW ComfyUI GLB**, not the Blender re-exported `_cleaned` version — the
  re-export can break the material so DIFFUSE/AO bake black (see status).

## Known issues / status (2026-12-11)
- One character done end-to-end (survivor woman). Geometry + retopo are solid; A-pose is clean.
- **Bake bug:** `CHAR_basecolor.png` / `CHAR_ao.png` baked ~80% black while `CHAR_normal.png`
  baked clean. Source albedo verified present and bound (raw GLB `images[0]`, dark-brown 4096²,
  0% black). Fix in flight: re-baking from the raw `ComfyUI_00006.glb`. If it is still black the
  DIFFUSE/COLOR pass is the culprit → wire the albedo into an Emission shader and bake EMIT instead.
- TRELLIS.2 ceiling (model priors, knobs do not fix): desaturated palette, stringy/melted hair from
  side/rear, fused mitten fingers, thin cardboard torso depth. The game's pixelation filter hides
  much of this at gameplay distance.

## Rules
- **Render the GLB before judging it.** Never present a flat texture-atlas bake as 3D evidence.
- Salt makes the final quality call — report honestly what melted and what held.
- Bake on CPU (`scene.cycles.device='CPU'`) so it never contends with the LLM on the Blackwell.

## Diagnostics kept
`inspect_mat.py` (GLB material/albedo check), `glb_stats.py`, `analyze_glbs.py`,
`check_character_glb.py`, `probe_bake.py`, `trellis2_verify.py`.