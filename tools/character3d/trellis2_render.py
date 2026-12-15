import bpy, sys, os, math
from mathutils import Vector

GLB = "/home/salt/CodingProjects/ComfyUI/output/3d/ComfyUI_00002.glb"
OUT = "/home/salt/.hermes/cache/scratch/trellis2_render"
os.makedirs(OUT, exist_ok=True)

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=GLB)

objs = [o for o in bpy.context.scene.objects if o.type == 'MESH']
mins = Vector((1e9,)*3); maxs = Vector((-1e9,)*3)
for o in objs:
    for c in o.bound_box:
        wc = o.matrix_world @ Vector(c)
        mins = Vector(map(min, mins, wc)); maxs = Vector(map(max, maxs, wc))
center = (mins + maxs) / 2
size = max((maxs - mins))
print("MESHES", len(objs), "center", tuple(center), "size", size, file=sys.stderr)

scn = bpy.context.scene
cam_data = bpy.data.cameras.new("Cam"); cam = bpy.data.objects.new("Cam", cam_data)
scn.collection.objects.link(cam); scn.camera = cam; cam_data.lens = 50

sun = bpy.data.objects.new("Sun", bpy.data.lights.new("Sun", 'SUN')); scn.collection.objects.link(sun)
sun.data.energy = 4.0; sun.rotation_euler = (math.radians(55), 0, math.radians(35))
fill = bpy.data.objects.new("Fill", bpy.data.lights.new("Fill", 'AREA')); scn.collection.objects.link(fill)
fill.data.energy = 800; fill.data.size = size*3
fill.location = center + Vector((size, -size, size))
rim = bpy.data.objects.new("Rim", bpy.data.lights.new("Rim", 'AREA')); scn.collection.objects.link(rim)
rim.data.energy = 600; rim.data.size = size*2
rim.location = center + Vector((-size, size, size*0.5))

world = bpy.data.worlds.new("W"); scn.world = world; world.use_nodes = True
world.node_tree.nodes["Background"].inputs[0].default_value = (0.04,0.04,0.05,1)

scn.render.resolution_x = 720; scn.render.resolution_y = 720
try:
    scn.eevee.taa_render_samples = 64
except Exception:
    pass

dist = size * 1.7
views = {"front":(0,5), "three_quarter":(38,20), "side":(90,5), "top":(0,80)}
for name,(az,el) in views.items():
    a, e = math.radians(az), math.radians(el)
    cam.location = center + Vector((dist*math.cos(e)*math.sin(a), -dist*math.cos(e)*math.cos(a), dist*math.sin(e)))
    cam.rotation_euler = (Vector(center) - cam.location).to_track_quat('-Z','Y').to_euler()
    scn.render.filepath = os.path.join(OUT, name + ".png")
    bpy.ops.render.render(write_still=True)
    print("rendered", name, file=sys.stderr)
print("DONE", file=sys.stderr)