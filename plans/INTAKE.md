# INTAKE — Aftergrove

The design source of truth lives at `docs/Aftergrove.md` (rendered mirror of
`docs/Aftergrove.odt`, the user's LibreOffice master). Read it before any
scene/script work. Its own rule: consult the user before changing it.

## Current spike

`scenes/pipeline-test.json` — the first end-to-end render test: Wren GLB via
the play-mode manifest path, iso follow camera (Fallout-2-ish), day lighting,
and the game-side pixelate composite (the design doc's render thesis).

The Wren GLB runtime copy (`assets/models/wren.glb`) is gitignored — the
tracked source of truth is `tools/character3d/decim/30k_smooth.glb`. After a
fresh clone:

```sh
cp tools/character3d/decim/30k_smooth.glb assets/models/wren.glb
```

Dev server: `node test/serve.js 8133` (engine + three resolve through the
`node_modules/lylla-engine` symlink into `~/CodingProjects/Hermes3JSForge`).