# Decimate the Pixal3D Wren mesh to game-ready triangle budgets.
# Uses Decimate COLLAPSE only: it preserves UVs so the existing texture
# survives. (Voxel remesh / Quadriflow would re-unwrap and force the broken
# re-bake path, so they are deliberately NOT used here.)
# Usage: blender --background --python decimate_wren.py
import bpy, os

SRC = '/home/salt/CodingProjects/ComfyUI/output/3d/ComfyUI_00008.glb'
OUTDIR = '/home/salt/CodingProjects/games/lylla/games/aftergrove/tools/character3d/decim'
os.makedirs(OUTDIR, exist_ok=True)

def count_tris(me):
    return sum(len(p.vertices) - 2 for p in me.polygons)

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=SRC)

meshes = [o for o in bpy.data.objects if o.type == 'MESH']
src = meshes[0]
base = count_tris(src.data)
print(f'SOURCE object={src.name} tris={base}', flush=True)

# Target triangle budgets to show the quality/size curve.
targets = [30000, 12000, 4000]

for tgt in targets:
    tag = f'{tgt//1000}k'
    bpy.ops.object.select_all(action='DESELECT')
    src.select_set(True)
    bpy.context.view_layer.objects.active = src
    bpy.ops.object.duplicate()
    dup = bpy.context.active_object
    dup.name = f'Wren_decim_{tag}'
    if dup.data:
        dup.data.name = f'Wren_decim_{tag}'
    bpy.ops.object.select_all(action='DESELECT')
    dup.select_set(True)
    bpy.context.view_layer.objects.active = dup
    mod = dup.modifiers.new(name='Dec', type='DECIMATE')
    mod.decimate_type = 'COLLAPSE'
    mod.ratio = tgt / base
    mod.use_collapse_triangulate = True
    bpy.ops.object.modifier_apply(modifier=mod.name)
    actual = count_tris(dup.data)
    out_glb = os.path.join(OUTDIR, f'wren_decim_{tag}.glb')
    bpy.ops.object.select_all(action='DESELECT')
    dup.select_set(True)
    bpy.context.view_layer.objects.active = dup
    bpy.ops.export_scene.gltf(filepath=out_glb, export_format='GLB', use_selection=True)
    sz = os.path.getsize(out_glb)
    print(f'DECIM target={tgt} actual={actual} bytes={sz} file={out_glb}', flush=True)
    bpy.data.objects.remove(dup, do_unlink=True)

print('DECIM_DONE', flush=True)