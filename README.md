# Aftergrove

A cozy post-apocalyptic game about people born *after* the world ended,
living quiet lives among the ruins of the old world. The apocalypse is long
over; the old world is folklore and misread relics, not trauma.

Built on the **Lylla** engine — a Three.js ECS with declarative JSON scenes.

## Status

Early development. The character art pipeline is established; gameplay has
not started yet.

## Layout

- `assets/portraits/` — Wren's dialogue portraits (dark-90s-anime style,
  generated and background-removed).
- `assets/characters/wren/` — Wren's hand-built low-poly mesh and face texture.
- `tools/blender/` — procedural Blender build script for Wren.
- `tools/character3d/` — the generate-then-refine character pipeline and its
  QA renders.
- `tools/portraits/` — portrait generation driver.
- `docs/` — the Aftergrove high-level design source of truth (`Aftergrove.odt`,
  with a rendered `Aftergrove.md` mirror).

## Character pipeline (Wren)

1. Portrait reference, generated in ComfyUI.
2. Full-body A-pose generated from the portrait.
3. Image-to-3D via **Pixal3D**, which preserves identity (auburn hair, round
   glasses, striped scarf).
4. Decimate to 30K triangles and recompute normals in Blender.
5. Rigging — planned.

The canonical Wren mesh is `tools/character3d/decim/30k_smooth.glb`.