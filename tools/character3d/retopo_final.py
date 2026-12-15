# Headless retopo FINAL: voxel remesh directly at target density -> clean closed all-quad mesh.
# Quadriflow was rejected repeatedly (strict manifold+normals acceptance it wouldn't satisfy even
# at 0 non-manifold edges), so we skip it. Voxel remesh always yields a closed manifold quad mesh;
# picking a coarser voxel size lands us near the target density in one robust pass.
# Usage: blender --background --python retopo_final.py -- <master.glb> <out.glb> [voxel]
import bpy, sys, time, os, bmesh
from mathutils import Vector

argv = sys.argv[sys.argv.index('--') + 1:]
master, outp = argv[0], argv[1]
voxel = float(argv[2]) if len(argv) > 2 else 0.005
T0 = time.time()

def log(m):
    print(f"[{time.time()-T0:7.1f}s] {m}", flush=True)

def cleanup(wp):
    bm = bmesh.new(); bm.from_mesh(wp.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.00002)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    le = [e for e in bm.edges if not e.link_faces]
    if le:
        bmesh.ops.delete(bm, geom=le, context='EDGES')
    lv = [v for v in bm.verts if not v.link_faces]
    if lv:
        bmesh.ops.delete(bm, geom=lv, context='VERTS')
    nm = sum(1 for e in bm.edges if not e.is_manifold)
    bnd = sum(1 for e in bm.edges if e.is_boundary)
    nmv = sum(1 for v in bm.verts if not v.is_manifold)
    bm.to_mesh(wp.data); wp.data.update(); bm.free()
    return nm, bnd, nmv

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=master)
meshes = [o for o in bpy.data.objects if o.type == 'MESH']
wp = max(meshes, key=lambda o: len(o.data.polygons))
for o in meshes:
    if o != wp:
        bpy.data.objects.remove(o, do_unlink=True)
wp.name = "CHAR_rig_retopo"
wp.data.name = "CHAR_rig_retopo"
log(f"LOADED faces={len(wp.data.polygons)}")
bpy.ops.object.select_all(action='DESELECT')
wp.select_set(True)
bpy.context.view_layer.objects.active = wp

def vpass(tag):
    mod = wp.modifiers.new(tag, 'REMESH')
    mod.mode = 'VOXEL'
    mod.voxel_size = voxel
    bpy.ops.object.modifier_apply(modifier=mod.name)
    log(f"{tag} faces={len(wp.data.polygons)}")

vpass("Voxel1")
nm, bnd, nmv = cleanup(wp)
log(f"pass1 non_manifold_e={nm} boundary={bnd} non_manifold_v={nmv}")
if nm > 0 or bnd > 0 or nmv > 0:
    vpass("Voxel2")
    nm, bnd, nmv = cleanup(wp)
    log(f"pass2 non_manifold_e={nm} boundary={bnd} non_manifold_v={nmv}")

quads = sum(1 for p in wp.data.polygons if len(p.vertices) == 4)
log(f"FINAL faces={len(wp.data.polygons)} quads={quads} ({100.0*quads/max(1,len(wp.data.polygons)):.0f}%)")
bb = wp.bound_box
dims = [round(max(c[i] for c in bb) - min(c[i] for c in bb), 3) for i in range(3)]
log(f"dims={dims}")
bpy.ops.object.select_all(action='DESELECT')
wp.select_set(True)
bpy.context.view_layer.objects.active = wp
bpy.ops.export_scene.gltf(filepath=outp, export_format='GLB', use_selection=True)
log(f"EXPORTED {outp} ({os.path.getsize(outp)} bytes)")
log("RETPO_DONE")