"""Aftergrove — 'Diner' building blockout (clean low-poly hard-surface).

Run inside Blender: live via MCP (exec this file's source) or headless
    blender -b -P build_diner.py
Idempotent: a previous Diner build (collection + Diner_* materials) is removed first.
Builds a two-story post-apocalyptic 50s diner from clean box/cylinder primitives,
flat-shades everything, parents to a Diner_Root empty, exports diner.glb.
Assigns a `result` dict for MCP.

Target reference: aftergrove_diner_clean_00001 — the square two-storey ATOMIC/
DINER derelict (yellow neon on red panels, round portholes, huge flat overhanging
roof with exposed rafters, rust-over-cream cladding).

Coordinates: Blender Z-up, metres. Near-square two-storey box centred on the
origin. Front facade = the -Y plane (ATOMIC sign + large 8-pane window + lower
porthole). Side facade = the +X plane (DINER sign + two portholes + door).
Recessed ground-floor plinth, a projecting mid-ledge at the floor line, the upper
block, and a big flat roof slab (~1.2 m overhang) with deep fascia + rafters.
Built around the origin so the GLB root sits at the building's base centre.

Rev 2 (retarget from the 00004 corner diner to the ATOMIC/DINER square box):
plinth + ledge + upper massing, flat roof + fascia + side rafters, yellow neon
signs on red panels, 8-pane upper front window with mullions, two upper side
portholes, lower front porthole in a square frame, side door with gauge. Colors
per the brief: rust-red upper front, pale cream-green sides/lower, dark-red roof,
cream ledge/trim/frames, red sign panels, yellow emissive neon, teal glass.
Deferred to later revs: brace struts, board-and-batten / rust-streak texture,
overgrowth (vines + weeds at roof edge, ledge, base), ground mound, interior
window glow, cracked-glass and porthole-spoke detail.
"""
import bpy, math, os
from mathutils import Vector

P = {
    "origin": (0.0, 0.0, 0.0),
    "export_glb": True,
    "out_dir": "/home/salt/CodingProjects/games/lylla/games/aftergrove/assets/models",
}
D = math.radians

# ---------------------------------------------------------------- idempotent clean
_old = bpy.data.collections.get("Diner")
if _old is not None:
    for _o in list(_old.all_objects):
        bpy.data.objects.remove(_o, do_unlink=True)
    bpy.data.collections.remove(_old)
for _m in list(bpy.data.materials):
    if _m.name.startswith("Diner_"):
        bpy.data.materials.remove(_m)
try:
    bpy.data.orphans_purge(do_local_ids=True, do_linked_ids=True, do_recursive=True)
except Exception:
    pass

# name -> (rgba, metallic, roughness, emission_rgba, emission_strength)
PAL = {
    "redrust":    ((0.42, 0.16, 0.11, 1), 0.00, 0.85, (0, 0, 0, 1), 0.0),   # upper front facade — rust red
    "creamgreen": ((0.72, 0.74, 0.58, 1), 0.00, 0.80, (0, 0, 0, 1), 0.0),   # side + lower facades — pale cream-green
    "cream":      ((0.87, 0.83, 0.70, 1), 0.00, 0.70, (0, 0, 0, 1), 0.0),   # mid-ledge, trim, mullions, window frames
    "darkred":    ((0.30, 0.12, 0.09, 1), 0.00, 0.80, (0, 0, 0, 1), 0.0),   # roof slab + fascia + rafters
    "red":        ((0.58, 0.17, 0.12, 1), 0.00, 0.75, (0, 0, 0, 1), 0.0),   # sign backing panels
    "yellow":     ((1.00, 0.80, 0.20, 1), 0.00, 0.40, (1.00, 0.80, 0.20, 1), 1.8),  # neon lettering — yellow emissive
    "glass":      ((0.16, 0.42, 0.38, 1), 0.40, 0.15, (0, 0, 0, 1), 0.0),   # teal-green glazing
    "dark":       ((0.13, 0.12, 0.12, 1), 0.00, 0.80, (0, 0, 0, 1), 0.0),   # door leaf
    "chrome":     ((0.62, 0.64, 0.66, 1), 0.90, 0.25, (0, 0, 0, 1), 0.0),   # door gauge
}

_mats = {}
def mat(key):
    if key not in _mats:
        c, met, rough, em, emstr = PAL[key]
        m = bpy.data.materials.new("Diner_mat_" + key)
        m.use_nodes = True
        m.diffuse_color = c                       # viewport solid / Workbench / glTF read
        bsdf = m.node_tree.nodes.get("Principled BSDF")
        if bsdf is not None:
            bsdf.inputs["Base Color"].default_value = c
            bsdf.inputs["Metallic"].default_value = met
            bsdf.inputs["Roughness"].default_value = rough
            if emstr > 0:
                ec = bsdf.inputs.get("Emission Color") or bsdf.inputs.get("Emission")
                if ec is not None:
                    ec.default_value = em
                es = bsdf.inputs.get("Emission Strength")
                if es is not None:
                    es.default_value = emstr
        _mats[key] = m
    return _mats[key]

scene = bpy.context.scene
col = bpy.data.collections.get("Diner")
if col is None:
    col = bpy.data.collections.new("Diner")
    scene.collection.children.link(col)

root = bpy.data.objects.new("Diner_Root", None)
root.empty_display_size = 0.5
col.objects.link(root)

created = []
errors = []
created.append(root)   # root must be in `created` or the selection export drops it

def _flat(obj):
    if obj.type == 'MESH':
        for pg in obj.data.polygons:
            pg.use_smooth = False

def add(kind, name, mkey, loc, rot=(0, 0, 0), scale=(1, 1, 1), **kw):
    try:
        if kind == "box":
            bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, 0))
        elif kind == "cyl":
            bpy.ops.mesh.primitive_cylinder_add(radius=kw.get("r", 0.05), depth=kw.get("d", 0.1),
                                                vertices=kw.get("v", 8), location=(0, 0, 0))
        else:
            raise ValueError("unknown kind " + kind)
        o = bpy.context.object
        o.name = "Diner_" + name
        for c in list(o.users_collection):
            c.objects.unlink(o)
        col.objects.link(o)
        o.data.materials.clear()
        o.data.materials.append(mat(mkey))
        o.location = loc
        o.rotation_euler = rot
        o.scale = scale
        _flat(o)
        o.parent = root
        created.append(o)
        return o
    except Exception as e:
        errors.append("%s: %s" % (name, e))
        return None

# ---------------------------------------------------------------- parts list
# Target: the ATOMIC/DINER derelict (aftergrove_diner_clean_00001). Near-square
# two-storey box: recessed ground-floor plinth, projecting mid-ledge at the floor
# line, upper block, huge flat roof + deep fascia + exposed rafters. Front facade
# = -Y (ATOMIC sign + big window + lower porthole). Side = +X (DINER sign + two
# portholes + door). Z-up, metres, centred on origin.
# --- massing: recessed plinth + projecting ledge + upper block ---
add("box", "plinth", "creamgreen", (0, 0, 1.45), scale=(5, 4, 2.9))            # X[-2.5,2.5] Y[-2,2] Z[0,2.9] recessed ground floor
add("box", "ledge", "cream", (0, 0, 3.05), scale=(6.6, 5.6, 0.34))             # X[-3.3,3.3] Y[-2.8,2.8] Z[2.88,3.22] projecting band
add("box", "upper", "creamgreen", (0, 0, 4.6), scale=(6, 5, 2.8))              # X[-3,3] Y[-2.5,2.5] Z[3.2,6] upper block
add("box", "upper_front", "redrust", (0, -2.52, 4.6), scale=(6, 0.06, 2.8))    # rust-red front facade panel, proud of creamgreen core

# --- roof: big flat overhang + deep fascia + exposed rafters under the +X eave ---
add("box", "roof", "darkred", (0, 0, 6.2), scale=(8.4, 7.4, 0.4))              # X[-4.2,4.2] Y[-3.7,3.7] Z[6,6.4] ~1.2m overhang, 0.4m fascia
for _i, _ry in enumerate([-1.6, -0.8, 0.0, 0.8, 1.6]):                         # 5 rafter ends, 0.8m spacing
    add("box", "rafter_%d" % _i, "darkred", (3.6, _ry, 5.88), scale=(1.2, 0.12, 0.14))

# --- neon signage: ATOMIC (front upper-left) + DINER (side mid-upper), yellow on red ---
add("box", "sign_atomic_panel", "red", (-1.5, -2.60, 5.3), scale=(3.0, 0.10, 0.7))
add("box", "sign_atomic_neon", "yellow", (-1.5, -2.67, 5.3), scale=(2.6, 0.06, 0.42))
add("box", "sign_diner_panel", "red", (3.05, 0, 4.55), scale=(0.10, 2.0, 0.6))
add("box", "sign_diner_neon", "yellow", (3.12, 0, 4.55), scale=(0.06, 1.7, 0.36))

# --- upper front window: large 8-pane (4 col x 2 row) — frame + glass + mullion grid ---
add("box", "win_frame", "cream", (-1.5, -2.56, 4.1), scale=(2.6, 0.08, 1.6))
add("box", "win_glass", "glass", (-1.5, -2.60, 4.1), scale=(2.4, 0.05, 1.4))
for _i, _mx in enumerate([-2.1, -1.5, -0.9]):                                  # 3 vertical mullions -> 4 columns
    add("box", "mull_v_%d" % _i, "cream", (_mx, -2.62, 4.1), scale=(0.06, 0.05, 1.4))
add("box", "mull_h", "cream", (-1.5, -2.62, 4.1), scale=(2.4, 0.05, 0.06))     # 1 horizontal -> 2 rows

# --- upper side portholes: two small round windows near the top of the +X facade ---
add("cyl", "port_side_f1", "cream", (3.02, -0.6, 5.3), r=0.30, d=0.06, v=14, rot=(0, D(90), 0))
add("cyl", "port_side_g1", "glass", (3.05, -0.6, 5.3), r=0.24, d=0.06, v=14, rot=(0, D(90), 0))
add("cyl", "port_side_f2", "cream", (3.02, 0.6, 5.3), r=0.30, d=0.06, v=14, rot=(0, D(90), 0))
add("cyl", "port_side_g2", "glass", (3.05, 0.6, 5.3), r=0.24, d=0.06, v=14, rot=(0, D(90), 0))

# --- lower front porthole: round window in a square frame, centred on the recessed wall ---
add("box", "port_front_frame", "cream", (0, -2.03, 1.5), scale=(1.3, 0.10, 1.3))
add("cyl", "port_front_glass", "glass", (0, -2.09, 1.5), r=0.5, d=0.08, v=16, rot=(D(90), 0, 0))

# --- door: side (+X) facade, ground floor, toward the front corner, with gauge ---
add("box", "door_frame", "cream", (2.52, -1.0, 1.05), scale=(0.08, 1.2, 2.2))
add("box", "door_leaf", "dark", (2.55, -1.0, 1.05), scale=(0.06, 1.0, 2.0))
add("cyl", "door_gauge", "chrome", (2.60, -1.0, 1.6), r=0.15, d=0.05, v=12, rot=(0, D(90), 0))

# ---------------------------------------------------------------- triangle count
tris = 0
for o in created:
    if o.type == 'MESH':
        try:
            o.data.calc_loop_triangles()
            tris += len(o.data.loop_triangles)
        except Exception:
            tris += len(o.data.polygons)

# ---------------------------------------------------------------- GLB export
def export_glb():
    fp = os.path.join(P["out_dir"], "diner.glb")
    try:
        os.makedirs(P["out_dir"], exist_ok=True)
        meshes = [o for o in created if o.type == 'MESH']
        empties = [o for o in created if o.type == 'EMPTY']
        bpy.ops.object.select_all(action='DESELECT')
        for o in meshes + empties:
            o.select_set(True)
        bpy.context.view_layer.objects.active = meshes[0]
        old = tuple(root.location)
        root.location = (0, 0, 0)
        bpy.context.view_layer.update()
        bpy.ops.export_scene.gltf(filepath=fp, export_format='GLB', use_selection=True, export_apply=True)
        root.location = old
        bpy.context.view_layer.update()
    except Exception as e:
        errors.append("glb: %s" % e)
        fp = None
    return fp

glb = export_glb() if P["export_glb"] else None

print("DINER rev2 built: %d objects, ~%d tris, glb=%s, errors=%s" % (len(created), tris, glb, errors))
result = {
    "objects": len(created),
    "tris": tris,
    "glb": glb,
    "errors": errors,
}