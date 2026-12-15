# Headless rig-ready finish: UV unwrap + bake high->low + real-world scale + export.
# Usage: blender --background --python bake_rigready.py -- <retopo.glb> <master.glb> <outdir>
import bpy, sys, math, os, time
import numpy as np
from mathutils import Vector

argv = sys.argv[sys.argv.index('--') + 1:]
retopo_glb, master_glb, outdir = argv[0], argv[1], argv[2]
os.makedirs(outdir, exist_ok=True)
T0 = time.time()

def log(msg):
    print(f"[{time.time()-T0:7.1f}s] {msg}", flush=True)

def world_bbox(obj):
    pts = [obj.matrix_world @ Vector(c) for c in obj.bound_box]
    mn = Vector((min(p[i] for p in pts) for i in range(3)))
    mx = Vector((max(p[i] for p in pts) for i in range(3)))
    return mn, mx

bpy.ops.wm.read_factory_settings(use_empty=True)

# --- import low-poly (retopo result) ---
bpy.ops.import_scene.gltf(filepath=retopo_glb)
meshes = [o for o in bpy.data.objects if o.type == 'MESH']
low = max(meshes, key=lambda o: len(o.data.polygons))
for o in meshes:
    if o != low:
        bpy.data.objects.remove(o, do_unlink=True)
low.name = "CHAR_rigready"
low.data.name = "CHAR_rigready"
log(f"LOW imported: {len(low.data.polygons)} faces, {len(low.data.vertices)} verts")

# --- import high-poly master ---
before = set(bpy.data.objects)
bpy.ops.import_scene.gltf(filepath=master_glb)
highs = [o for o in bpy.data.objects if o not in before and o.type == 'MESH']
high = max(highs, key=lambda o: len(o.data.polygons))
log(f"HIGH imported: {len(high.data.polygons)} faces")

# --- alignment check (both come from the same source space; verify + auto-align) ---
hmn, hmx = world_bbox(high)
lmn, lmx = world_bbox(low)
hcenter = (hmn + hmx) / 2
lcenter = (lmn + lmx) / 2
delta = hcenter - lcenter
log(f"centers high={tuple(round(v,4) for v in hcenter)} low={tuple(round(v,4) for v in lcenter)} delta={tuple(round(v,4) for v in delta)}")
if delta.length > 0.001:
    low.location = low.location + delta
    log("aligned low to high via location offset")

# --- UV unwrap ---
bpy.ops.object.select_all(action='DESELECT')
low.select_set(True)
bpy.context.view_layer.objects.active = low
bpy.ops.object.mode_set(mode='EDIT')
bpy.ops.mesh.select_all(action='SELECT')
try:
    bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0.003)
except TypeError:
    bpy.ops.uv.smart_project(angle_limit=math.radians(66))
bpy.ops.object.mode_set(mode='OBJECT')
log(f"UV done, layers: {[l.name for l in low.data.uv_layers]}")

# --- smooth shading ---
try:
    bpy.ops.object.shade_smooth_by_angle(angle=math.radians(45))
except Exception:
    bpy.ops.object.shade_smooth()
log("smooth shading applied")

# --- bake material + target images ---
mat = bpy.data.materials.new("CHAR_rigready_mat")
mat.use_nodes = True
low.data.materials.clear()
low.data.materials.append(mat)
nt = mat.node_tree
bsdf = nt.nodes.get('Principled BSDF')

def make_bake_target(name, size, colorspace):
    img = bpy.data.images.new(name, size, size, alpha=False)
    img.colorspace_settings.name = colorspace
    node = nt.nodes.new('ShaderNodeTexImage')
    node.image = img
    node.location = (-700, 300)
    return img, node

SIZE = 2048
img_col, node_col = make_bake_target("CHAR_basecolor", SIZE, 'sRGB')
img_nrm, node_nrm = make_bake_target("CHAR_normal", SIZE, 'Non-Color')
img_ao, node_ao = make_bake_target("CHAR_ao", 1024, 'Non-Color')

# --- bake settings (CPU: never contend with the LLM on the Blackwell) ---
scene = bpy.context.scene
scene.render.engine = 'CYCLES'
scene.cycles.device = 'CPU'
bk = scene.render.bake
bk.use_selected_to_active = True
bk.cage_extrusion = 0.025
bk.max_ray_distance = 0.1
bk.margin = 16

def bake_to(img, node, btype, samples, **kwargs):
    node.image = img
    for n in nt.nodes:
        n.select = False
    node.select = True
    nt.nodes.active = node
    scene.cycles.samples = samples
    bpy.ops.object.select_all(action='DESELECT')
    high.select_set(True)
    low.select_set(True)
    bpy.context.view_layer.objects.active = low
    bpy.ops.object.bake(type=btype, cage_extrusion=0.025, max_ray_distance=0.1, **kwargs)
    log(f"baked {btype} -> {img.name} ({samples} samples)")

bake_to(img_col, node_col, 'DIFFUSE', 8, pass_filter={'COLOR'})
bake_to(img_nrm, node_nrm, 'NORMAL', 8)
bake_to(img_ao, node_ao, 'AO', 16)

# --- coverage smoke check ---
px = np.array(img_col.pixels[:]).reshape(-1, 4)
black = int(((px[:, 0] < 1e-6) & (px[:, 1] < 1e-6) & (px[:, 2] < 1e-6)).sum())
log(f"basecolor pure-black pixels: {black}/{len(px)} ({100.0*black/len(px):.1f}%)")

# --- wire final material: basecolor + normal ---
tex_col = nt.nodes.new('ShaderNodeTexImage'); tex_col.image = img_col; tex_col.location = (-350, 250)
nt.links.new(tex_col.outputs['Color'], bsdf.inputs['Base Color'])
tex_nrm = nt.nodes.new('ShaderNodeTexImage'); tex_nrm.image = img_nrm; tex_nrm.location = (-600, -250)
nmap = nt.nodes.new('ShaderNodeNormalMap'); nmap.location = (-280, -250)
nt.links.new(tex_nrm.outputs['Color'], nmap.inputs['Color'])
nt.links.new(nmap.outputs['Normal'], bsdf.inputs['Normal'])
for n in (node_col, node_nrm, node_ao):
    nt.nodes.remove(n)

# --- save PNG maps ---
for img, fname in ((img_col, 'CHAR_basecolor.png'), (img_nrm, 'CHAR_normal.png'), (img_ao, 'CHAR_ao.png')):
    img.filepath_raw = os.path.join(outdir, fname)
    img.file_format = 'PNG'
    img.save()
    log(f"saved {fname}")

# --- scale to real world (1.75 m tall), ground feet, center XY ---
lmn, lmx = world_bbox(low)
s = 1.75 / (lmx[2] - lmn[2])
low.scale = (s, s, s)
bpy.ops.object.select_all(action='DESELECT')
low.select_set(True)
bpy.context.view_layer.objects.active = low
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
lmn, lmx = world_bbox(low)
low.location = (-(lmn[0] + lmx[0]) / 2, -(lmn[1] + lmx[1]) / 2, -lmn[2])
bpy.ops.object.transform_apply(location=True, rotation=False, scale=False)
lmn, lmx = world_bbox(low)
log(f"final dims={tuple(round(lmx[i]-lmn[i],3) for i in range(3))} minz={round(lmn[2],4)} scale_applied={s:.3f}")

# --- export ---
bpy.ops.object.select_all(action='DESELECT')
low.select_set(True)
bpy.context.view_layer.objects.active = low
glb_path = os.path.join(outdir, 'CHAR_rigready.glb')
bpy.ops.export_scene.gltf(filepath=glb_path, export_format='GLB', use_selection=True)
log(f"exported {glb_path} ({os.path.getsize(glb_path)} bytes)")
blend_path = os.path.join(outdir, 'CHAR_rigready.blend')
bpy.ops.wm.save_as_mainfile(filepath=blend_path)
log(f"saved {blend_path}")
log("BAKE_DONE")