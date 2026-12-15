"""Aftergrove — 'Wren' simple representative model builder (N64-chunky, flat colors).

Run inside Blender: live via MCP (exec this file's source) or headless
    blender -b -P build_wren.py
Idempotent: a previous Wren build (collection + Wren_* materials) is removed first.
Builds a ~1.55 m post-apocalyptic scavenger woman from primitives, parents
everything to a Wren_Root empty (head assembly to a tilted Wren_HeadPivot),
flat-shades everything, renders three review shots (3-point light + emission
backdrop plane that does not light the scene) and exports wren.glb centered at
origin. Render settings are saved/restored. Assigns `result` dict for MCP.

Rev 9 (organic toolchain pass, Salt: "use more of blender's tools for a really
high quality low poly model"): stacked primitives give way to real Blender
pipeline volumes. Boolean UNION -> voxel remesh -> quadriflow retopo fuses the
tank torso (chest+waist+busts), the lower body (hips+legs) and each arm
(arm+hand+thumb) into continuous organic meshes with uniform quads,
flat-shaded. A bmesh vertex-falloff pass tapers the jaw and points the chin
(features above z 1.35 untouched). Bevel chamfers on boots, belt, buckle,
pack, flap, pouches, wrench and goggle hardware so hard edges catch light.
Every fuse group falls back to its rev 8.3 primitives on failure. (Rev 9.2
reverted the torso and arm groups; only the lower-body fuse survives.)

Rev 9.1: remesh/bevel modifiers work in LOCAL space — the first rev 9 run
voxelised unit-cube primitives at 4-11x world resolution and shipped 1.26M
tris. Object scales are now baked into mesh data before those modifiers, so
voxel_size and bevel width are true world mm. Bevel clamp attribute is
use_clamp_overlap in 5.3. Quadriflow failures decimate to a per-group tri
cap instead of shipping the raw voxel mesh.

Rev 9.2: torso and arm fusions reverted to rev 8.3 primitives on QA evidence
(fused torso lost the bust/waist hourglass at low face count; fused arm came
out jagged). Kept from the toolchain pass: lower-body fuse (clean at 300
tris via decimate fallback), prop chamfers, bmesh jaw taper.

Rev 9.3 (Salt: "her arms are caught in her body / clipping into her torso"):
probe-confirmed — arm box inner edge 0.131 was buried 3.4 cm inside the hip
block (outer 0.165), hand inner edge 0.1275 deeper still, and the sleeve's
8-deg Y-tilt swung its bottom rim inward toward the torso while the tilted
rim (r 0.058) poked past the smaller cuff (r 0.056) as an orange spike at
the elbow. Fix: whole arm chain moved outboard (sleeve/cuff x +-0.198, arm
+-0.215, hand +-0.222, thumb +-0.260), sleeve made vertical, cuff grown to
r 0.062 / d 0.07 so it fully encloses the sleeve rim. Clearances: arm inner
0.181 vs belt outer 0.175 (6 mm) and hip outer 0.165 (1.6 cm); hand inner
0.1795 vs hip (1.45 cm).

Rev 9.4 (cleanup pass, geometry/code audit): Wren_Root was never appended to
`created`, so the GLB selection export shipped without it — wren.glb had 46
loose scene roots instead of one root node; root is now in `created` (79
objects). Cuff raised z 0.94 -> 0.95: its inner-bottom corner intersected the
belt/pouch outer top over a 5 mm slab (circle-center-to-belt 23 mm < cuff
r 62 mm); at 0.95 it clears belt top (0.91) by 5 mm and still encloses the
sleeve rim (z 0.95). Goggle lens +2 mm above axial seating verified
intentional (symmetric both sides, inside ring silhouette) — no change.

Rev 9.5 (face decal fix, Salt: "the decals on her face are wrong"): the cheek
soot read as stray neutral-grey rectangles, the larger one proud ~5.5 mm
(floating) and clipping the cheek-jaw silhouette. Portrait ref is dark
brown/near-black cel-shaded grime, deliberately asymmetric and flat. Darkened
smudge to soot brown, sank the proud mark ~4 mm and eased its z-swing 18 -> 11
deg so both sit ~1 mm proud, flush. Asymmetry kept (matches the reference).

Rev 9.6 (soot alignment, Salt: "the soot rectangle isn't aligned with her face
direction"): the plates were yawed only 11-18 deg but the head-ellipsoid
surface normal at x=+-0.10 points ~38-41 deg outward — the marks sat like
cards held at the wrong angle to the cheek. _cheek_soot() now tracks each
plate's thin axis to the computed surface normal, keeps the +-12 deg
tangent-plane smudge diagonal, and sinks the centre ~1 mm proud.

Rev 8.3 (numeric probe on rev 8.2): every limb/gear junction verified CONNECTED
by world-space bounding-box overlap (the QA "shoulder gap" was a shadow crease,
not geometry); scarf tails moved right onto the jacket panel edge and forward
so the right bust no longer pokes through the tail slab.

Rev 8.2 (front/3-4 QA on rev 8.1): busts enlarged to r 0.046 with seg-8 ring-6
rounding, scarf tails shifted 1.4 cm right so the right bump is not hidden
behind them, soot flattened to ~1-5 mm proud (1 cm boxes read as tabs from
side angles), jacket hem flare deepened 5 -> 7 degrees.

Rev 8.1 (front/3-4 QA on rev 8): busts moved to tank material and separated
(rust-on-grey read as one stuck-on blob), scarf tails draped off-center right
to clear them, eyes bumped to r 0.029, leg taper deepened (r1 0.048 / r2
0.070), toe caps REMOVED (seg-6 spheres read as pyramid spikes), thigh
pockets shrunk inboard (box corners protruded 4 cm on the round leg), belt
pouches tucked 1 cm up, sleeves/cuffs aligned to x ±0.150 under r 0.064
shoulder pads (rev 8 left a 3 cm sleeve-outside-pad step), jacket front panels
given a 5-degree A-line hem flare so the waist cinch reads under the open
coat.

Rev 8 (beautification pass, Salt: "more curves, more woman looking"): torso
splits into chest + cinched waist (hourglass under the open jacket), subtle
bust spheres in the jacket front, hips flared + belt widened (shoulder-hip
ratio ~1.45:1 heroic -> ~1.2:1), shoulders softened (r 0.068->0.058, pulled
inboard), yoke narrowed, legs become tapered cylinders (thigh proud, ankle
slim), rounded toe caps, slimmer neck, bigger anime eyes with re-seated
glints, smaller softer nose.

Rev 7.4 (full geometry-audit JSON landed after the truncated-log consolidation):
goggle strap matched to the dome cross-section at z=1.55 (M=0.160, m=0.009,
scale y 0.90 -> semi-axes 0.160 x 0.144 vs dome 0.1597 x 0.1445, flush instead
of standing ~7 mm off at front/back); sole bottoms lifted 4 mm off z=0 so they
are not coplanar with the boot bottom faces. Glint finding was stale: rev 7
already moved the glints with the eyes (3 mm proud cap, seated).

Rev 7.3 (front-view QA): thumbs moved from the hand's inner edge (4.5 mm proud,
read as part of the hand) to the outer-front corner, 1.75 cm proud of the
silhouette, so the hand reads as a hand at game distance.

Rev 7.2 (render-harness fix, the wash root cause): pixel probe proved the
palette never reached the render — Blender's default AgX view transform
desaturates/lifts (jacket R/G 1.37 vs albedo 2.27; hair rendered lighter
than its albedo) AND EEVEE Fast GI defaults ON, so the emission backdrop
was acting as a giant soft light (rev 4's "no GI" assumption was wrong).
Review shots now render under the Standard transform with Fast GI off,
real key energies (sun 4.0 / fill 25 / rim 18), and a per-shot key sun
placed camera-upper-left so every angle reads at authored color.

Rev 7.1 (QA follow-ups on the rev 7 renders): arms and hands made vertical
(the rev 7 wrist Y-tilt staircased sleeve->cuff->arm into a visible break in
the front view); hands recentred and thumbs re-seated; corner fillers
enlarged so they merge into the uncut side hair mass (rev 7's read as stray
blocks at the fringe corners); side_fill blocks plug the scalp gap the
geometry audit localised at the lower skull sides near the ears; bedroll
bands became coaxial cylinder rings (square plates read as vertical tabs);
pack lightened so the dark ponytail separates from it in the back view;
print label synced.

Rev 7 (adversarial review consolidation — three read-only critics: design
consistency vs the 2D portraits, form/silhouette, geometry audit): lights
dropped to rev-2 energies (sun 3.0 / fill 12 / rim 10) to stop the palette
wash; hair -> auburn red, eyes -> reddish brown (the two portrait seeds
agree on both); jagged staggered bang tips + widened outer bangs + temple
corner fillers over the boolean hairline corners; eyes pulled 10 mm back
into the sockets (they bulged 15 mm proud); smirk mouth + raised right brow
+ thickened brows; second cheek soot; nose and glints sized to survive
pixelation; ponytail lengthened past the shoulders (gather stays at the
back of the head while the goggles stay); chest straps seated on the
jacket panels (they floated ~16 mm); sleeves lengthened + cuffs dropped
and widened for a continuous arm read; legs spread 4.5 -> 6.5 cm gap with
hips/belt/boots widened to match; scarf torus and tails sized up, mustard
deepened; thumbs added; bedroll fatter with wrapping bands; pack slightly
larger; goggle strap y-scaled to hug the dome; rev label synced.

Rev 6 (goggle strap sized proud of the hair cross-section at strap height —
rev 5's torus was buried inside the dome; rings enlarged and seated; arms
pulled inboard so they touch the jacket silhouette; pockets embedded; rev
6.1 moved the wrench to the small of the back where it stopped reading as
held in the hand).

Rev 5 (targeted: bangs/hairline + goggles): fringe rebuilt as five tilted
segments whose tops embed above the carved hairline and bottoms drape over the
forehead; goggle strap shrunk to hug the dome and plug into tilted rings; side
locks re-rooted; ponytail kinked and shortened clear of the pack; wrench looped
to the belt; mouth enlarged; cooler backdrop and stronger key for contrast.

Rev 4 (baldness + read fixes): hair is a real volume ~3 cm proud of the skull
everywhere except the face opening (rev 3 shell let the head sphere punch
through the crown = male pattern baldness). Ponytail steeper and behind the
pack. Goggles ride higher on the hair dome with a visible strap. Cuffs are
jacket-coloured so sleeve+glove read as continuous limbs. Wrench darker and
vertical against the belt. Soot moved to the jaw. Emission backdrop replaces
the bright world (which was washing out the palette).
"""
import bpy, math, os, bmesh
from mathutils import Vector, Matrix, Quaternion

P = {
    "origin": (0.0, 0.0, 0.0),   # build location; offset when the live scene is occupied
    "render_shots": True,
    "export_glb": True,
    "out_dir": "/home/salt/CodingProjects/games/lylla/games/aftergrove/assets/characters/wren",
}
D = math.radians

# ---------------------------------------------------------------- idempotent clean
_old = bpy.data.collections.get("Wren")
if _old is not None:
    for _o in list(_old.all_objects):
        bpy.data.objects.remove(_o, do_unlink=True)
    bpy.data.collections.remove(_old)
for _m in list(bpy.data.materials):
    if _m.name.startswith("Wren_"):
        bpy.data.materials.remove(_m)
try:
    bpy.data.orphans_purge(do_local_ids=True, do_linked_ids=True, do_recursive=True)
except Exception:
    pass

# name -> (rgba, metallic, roughness)
# rev 7: hair/eyes retuned to the portrait agreement (auburn red, reddish
# brown); jacket and scarf deepened so they survive the (now tamer) lighting.
# rev 7.1: pack lightened so the dark ponytail separates from it (back view).
PAL = {
    "skin":    ((0.92, 0.70, 0.56, 1), 0.00, 0.80),
    "hair":    ((0.45, 0.17, 0.16, 1), 0.00, 0.75),
    "jacket":  ((0.75, 0.33, 0.11, 1), 0.00, 0.80),
    "tank":    ((0.20, 0.20, 0.23, 1), 0.00, 0.85),
    "pants":   ((0.38, 0.39, 0.26, 1), 0.00, 0.85),
    "boots":   ((0.26, 0.17, 0.11, 1), 0.00, 0.80),
    "gloves":  ((0.22, 0.16, 0.12, 1), 0.00, 0.80),
    "scarf":   ((0.80, 0.55, 0.12, 1), 0.00, 0.80),
    "brass":   ((0.75, 0.57, 0.26, 1), 0.75, 0.30),
    "lens":    ((0.16, 0.38, 0.42, 1), 0.35, 0.15),
    "leather": ((0.32, 0.21, 0.13, 1), 0.00, 0.75),
    "pack":    ((0.44, 0.43, 0.30, 1), 0.00, 0.85),
    "bedroll": ((0.30, 0.35, 0.50, 1), 0.00, 0.85),
    "steel":   ((0.45, 0.46, 0.50, 1), 0.80, 0.30),
    "eyes":    ((0.30, 0.14, 0.12, 1), 0.00, 0.35),
    "glint":   ((0.96, 0.96, 0.96, 1), 0.00, 0.25),
    "smudge":  ((0.13, 0.09, 0.07, 1), 0.00, 0.95),
    "strap":   ((0.15, 0.14, 0.13, 1), 0.00, 0.80),
    "mouth":   ((0.58, 0.30, 0.28, 1), 0.00, 0.65),
}

_mats = {}
def mat(key):
    if key not in _mats:
        c, met, rough = PAL[key]
        m = bpy.data.materials.new("Wren_mat_" + key)
        m.use_nodes = True
        m.diffuse_color = c                      # Workbench + viewport solid read
        bsdf = m.node_tree.nodes.get("Principled BSDF")
        bsdf.inputs["Base Color"].default_value = c
        bsdf.inputs["Metallic"].default_value = met
        bsdf.inputs["Roughness"].default_value = rough
        _mats[key] = m
    return _mats[key]

scene = bpy.context.scene
col = bpy.data.collections.get("Wren")
if col is None:
    col = bpy.data.collections.new("Wren")
    scene.collection.children.link(col)

root = bpy.data.objects.new("Wren_Root", None)
root.empty_display_size = 0.2
col.objects.link(root)
# root stays at (0,0,0) while parts are parented; moved to P["origin"] at the end

created = []
errors = []
# rev 9.4: root must be IN created or the GLB selection export (use_selection)
# skips it — wren.glb shipped 46 loose scene roots instead of one Wren_Root node.
created.append(root)

def _flat(obj):
    if obj.type == 'MESH':
        for pg in obj.data.polygons:
            pg.use_smooth = False

def add(kind, name, mkey, loc, rot=(0, 0, 0), scale=(1, 1, 1), **kw):
    try:
        if kind == "box":
            bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, 0))
        elif kind == "sphere":
            bpy.ops.mesh.primitive_uv_sphere_add(radius=kw.get("r", 0.1), segments=kw.get("seg", 12), ring_count=kw.get("ring", 8), location=(0, 0, 0))
        elif kind == "cyl":
            bpy.ops.mesh.primitive_cylinder_add(radius=kw.get("r", 0.05), depth=kw.get("d", 0.1), vertices=kw.get("v", 8), location=(0, 0, 0))
        elif kind == "cone":
            bpy.ops.mesh.primitive_cone_add(radius1=kw.get("r1", 0.05), radius2=kw.get("r2", 0.02), depth=kw.get("d", 0.2), vertices=kw.get("v", 8), location=(0, 0, 0))
        elif kind == "torus":
            bpy.ops.mesh.primitive_torus_add(major_radius=kw.get("M", 0.1), minor_radius=kw.get("m", 0.03), major_segments=kw.get("ma", 10), minor_segments=kw.get("mi", 6), location=(0, 0, 0))
        else:
            raise ValueError("unknown kind " + kind)
        o = bpy.context.object
        o.name = "Wren_" + name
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
        errors.append(f"{name}: {e}")
        return None

def _face_decal(name, x, z, spin_deg, scale, mkey, sink=0.003):
    # seat a flat face part on the head ellipsoid: the thin axis (local Y)
    # tracks the surface normal at (x, z); spin rolls it in the tangent plane;
    # sink puts the centre behind the surface so ~proud mm shows, no z-fight.
    a, b, c = 0.165, 0.15675, 0.165         # head ellipsoid semi-axes
    yc, zc = 0.005, 1.42                    # head centre
    rem = 1.0 - (x / a) ** 2 - ((z - zc) / c) ** 2
    y = yc - b * math.sqrt(max(rem, 0.0))   # front-surface y at (x, z)
    n = Vector((x / a ** 2, (y - yc) / b ** 2, (z - zc) / c ** 2)).normalized()
    q = n.to_track_quat('Y', 'Z') @ Quaternion((0.0, 1.0, 0.0), D(spin_deg))
    add("box", name, mkey, (x, y + sink, z), rot=q.to_euler('XYZ'), scale=scale)

# ---------------------------------------------------------------- parts list
# boots + legs (chunkier boots; rev 7: legs spread for a readable gap at
# isometric distance, boots/soles/hips/belt widened to stay under them)
add("box", "boot_l", "boots", (-0.095, -0.03, 0.065), scale=(0.14, 0.22, 0.13))
add("box", "boot_r", "boots", (0.095, -0.03, 0.065), scale=(0.14, 0.22, 0.13))
# rev 7.4: sole bottoms lifted 4 mm off z=0 so they are no longer coplanar with
# the boot bottom faces (z-fighting); tops unchanged at z=0.04, still buried
add("box", "sole_l", "strap", (-0.095, -0.03, 0.022), scale=(0.15, 0.24, 0.036))
add("box", "sole_r", "strap", (0.095, -0.03, 0.022), scale=(0.15, 0.24, 0.036))
# rev 8.1: toe caps removed — seg-6 spheres read as pyramid spikes on the boot
# fronts; the chunky square boot is the right style for a scavenger
# rev 8 (beautification): legs become tapered cylinders — thigh proud, ankle
# slim — so the lower body reads as curves instead of two parallel slabs
add("cone", "leg_l", "pants", (-0.095, 0, 0.44), r1=0.048, r2=0.070, d=0.63, v=8)
add("cone", "leg_r", "pants", (0.095, 0, 0.44), r1=0.048, r2=0.070, d=0.63, v=8)
# rev 8.1: pockets shrunk + pulled inboard — box corners on a round tapered
# leg protruded up to 4 cm and read as stray tabs
add("box", "pocket_l", "pants", (-0.130, 0.01, 0.46), scale=(0.030, 0.060, 0.100))
add("box", "pocket_r", "pants", (0.130, 0.01, 0.46), scale=(0.030, 0.060, 0.100))
# hips + belt + wrench hanging vertical off the belt
# rev 8: hips flared + deepened, belt widened to sit proud over them — the
# shoulder-hip balance shifts from heroic taper toward gentle hourglass
add("box", "hips", "pants", (0, 0, 0.795), scale=(0.33, 0.175, 0.16))
add("box", "belt", "leather", (0, 0, 0.885), scale=(0.35, 0.195, 0.05))
add("box", "buckle", "brass", (0, -0.098, 0.885), scale=(0.05, 0.02, 0.045))
add("box", "pouch_l", "leather", (-0.125, -0.075, 0.865), scale=(0.07, 0.05, 0.09))
add("box", "pouch_r", "leather", (0.125, -0.075, 0.865), scale=(0.07, 0.05, 0.09))
# wrench hung at the small of the back (front view: hidden behind the hip;
# rev 6 had it at the side hip where it read as held in the hand)
add("box", "wrench_loop", "leather", (0.060, 0.098, 0.872), scale=(0.038, 0.038, 0.032))
add("box", "wrench_handle", "steel", (0.060, 0.100, 0.80), rot=(D(3), 0, 0), scale=(0.026, 0.026, 0.16))
add("cyl", "wrench_head", "steel", (0.060, 0.102, 0.712), rot=(D(90), 0, 0), r=0.036, d=0.020, v=8)
# torso + open jacket + shoulder pads
# rev 8 (beautification): torso splits into chest + cinched waist for an
# hourglass read under the open jacket; subtle bust spheres (3 cm proud) sit
# in the jacket's open front; shoulders softened and pulled inboard so the
# shoulder-hip ratio stops reading heroic
add("box", "torso_chest", "tank", (0, 0, 1.13), scale=(0.245, 0.155, 0.19))
add("box", "torso_waist", "tank", (0, 0, 0.965), scale=(0.185, 0.135, 0.15))
add("sphere", "bust_l", "tank", (-0.054, -0.070, 1.108), r=0.046, seg=8, ring=6)
add("sphere", "bust_r", "tank", (0.054, -0.070, 1.108), r=0.046, seg=8, ring=6)
add("box", "jacket_back", "jacket", (0, 0.075, 1.06), scale=(0.29, 0.055, 0.37))
add("box", "jacket_front_l", "jacket", (-0.112, -0.072, 1.055), rot=(0, D(7), D(-4)), scale=(0.085, 0.045, 0.35))
add("box", "jacket_front_r", "jacket", (0.112, -0.072, 1.055), rot=(0, D(-7), D(4)), scale=(0.085, 0.045, 0.35))
add("box", "yoke", "jacket", (0, 0, 1.235), scale=(0.295, 0.175, 0.075))
add("sphere", "shoulder_l", "jacket", (-0.138, -0.002, 1.195), r=0.064, seg=10, ring=6)
add("sphere", "shoulder_r", "jacket", (0.138, -0.002, 1.195), r=0.064, seg=10, ring=6)
# rev 7: sleeves lengthened to reach the cuffs so jacket->cuff->glove-arm is
# one continuous limb instead of floating segments (form-review finding)
add("cyl", "sleeve_l", "jacket", (-0.198, 0, 1.10), rot=(0, 0, D(5)), r=0.058, d=0.30, v=8)
add("cyl", "sleeve_r", "jacket", (0.198, 0, 1.10), rot=(0, 0, D(-5)), r=0.058, d=0.30, v=8)
# rev 9.4: cuff z 0.94 -> 0.95 — the inner-bottom corner intersected the
# belt/pouch outer top over a 5 mm slab (cuff-center-to-belt 23 mm < r 62 mm).
# At 0.95 it clears belt top (0.91) by 5 mm and still encloses the sleeve rim.
add("cyl", "cuff_l", "jacket", (-0.198, -0.004, 0.95), rot=(0, 0, D(5)), r=0.062, d=0.07, v=8)
add("cyl", "cuff_r", "jacket", (0.198, -0.004, 0.95), rot=(0, 0, D(-5)), r=0.062, d=0.07, v=8)
# arms (full-length gloves: forearms and hands one continuous dark limb;
# rev 7.1: vertical — the rev 7 Y-tilt staircased the wrist in front view)
add("box", "arm_l", "gloves", (-0.215, -0.008, 0.86), rot=(D(4), 0, 0), scale=(0.068, 0.068, 0.34))
add("box", "arm_r", "gloves", (0.215, -0.008, 0.86), rot=(D(4), 0, 0), scale=(0.068, 0.068, 0.34))
add("box", "hand_l", "gloves", (-0.222, -0.012, 0.70), rot=(D(4), 0, 0), scale=(0.085, 0.09, 0.115))
add("box", "hand_r", "gloves", (0.222, -0.012, 0.70), rot=(D(4), 0, 0), scale=(0.085, 0.09, 0.115))
# rev 7: thumbs break the paddle-hand read at game distance
# rev 7.3: thumbs moved from the hand's inner edge (4.5 mm proud, read as part
# of the hand) to the outer-front corner, 1.75 cm proud of the silhouette
add("box", "thumb_l", "gloves", (-0.260, -0.050, 0.72), rot=(D(10), 0, D(-12)), scale=(0.030, 0.042, 0.058))
add("box", "thumb_r", "gloves", (0.260, -0.050, 0.72), rot=(D(10), 0, D(12)), scale=(0.030, 0.042, 0.058))
# neck + scarf (torus + two-segment hanging tail; rev 7: sized up so the
# scarf reads at isometric distance, tail_2 thickened so it stops shimmering)
add("cyl", "neck", "skin", (0, 0, 1.275), r=0.040, d=0.07, v=8)  # rev 8: slimmer neck
add("torus", "scarf", "scarf", (0, 0, 1.265), rot=(D(6), 0, 0), M=0.095, m=0.05, ma=10, mi=6)
# rev 8.3: tails hang over the jacket front panel, clear of the bust spheres
# (the rev 8.2 center drape let the right bust poke through the tail slab)
add("box", "scarf_tail_1", "scarf", (0.128, -0.117, 1.185), rot=(D(8), 0, D(-6)), scale=(0.062, 0.026, 0.17))
add("box", "scarf_tail_2", "scarf", (0.125, -0.120, 1.075), rot=(D(-4), 0, D(-10)), scale=(0.052, 0.024, 0.13))
# head + FULL hair volume (rev 4: ~3 cm proud of the skull except the face opening)
add("sphere", "head", "skin", (0, 0.005, 1.42), scale=(1.0, 0.95, 1.0), r=0.165, seg=12, ring=8)
add("sphere", "hair", "hair", (0, 0.045, 1.45), scale=(1.05, 0.95, 0.95), r=0.185, seg=14, ring=10)
# fringe: jagged staggered tips (portrait agreement), tilted along the dome
# curve, tops embedded above the carved hairline; outer bangs widened so the
# fringe overlaps the vertical edges of the boolean face opening (audit F3)
add("box", "bang_1", "hair", (-0.092, -0.106, 1.525), rot=(D(-25), 0, D(-8)), scale=(0.046, 0.028, 0.070))
add("box", "bang_2", "hair", (-0.042, -0.116, 1.505), rot=(D(-25), 0, D(-4)), scale=(0.044, 0.028, 0.100))
add("box", "bang_3", "hair", (0.000, -0.124, 1.518), rot=(D(-25), 0, 0), scale=(0.046, 0.028, 0.085))
add("box", "bang_4", "hair", (0.042, -0.116, 1.500), rot=(D(-25), 0, D(4)), scale=(0.044, 0.028, 0.105))
add("box", "bang_5", "hair", (0.092, -0.106, 1.523), rot=(D(-25), 0, D(8)), scale=(0.046, 0.028, 0.072))
# temple corner fillers bridge the stepped boolean hairline between the outer
# bang edge and the side lock; rev 7.1: enlarged + pulled back so they merge
# into the UNcut side hair mass instead of floating in the opening corner
add("box", "corner_filler_l", "hair", (-0.125, -0.075, 1.49), scale=(0.055, 0.075, 0.075))
add("box", "corner_filler_r", "hair", (0.125, -0.075, 1.49), scale=(0.055, 0.075, 0.075))
# side locks: rooted into the hair sides, hanging past the jaw
add("cone", "side_strand_l", "hair", (-0.148, -0.055, 1.40), rot=(D(178), 0, D(-7)), r1=0.030, r2=0.010, d=0.17, v=8)
add("cone", "side_strand_r", "hair", (0.148, -0.055, 1.40), rot=(D(178), 0, D(7)), r1=0.030, r2=0.010, d=0.17, v=8)
# rev 7.1: side fills plug the scalp gap at the lower skull sides near the
# ears (audit: the hair ellipsoid tapers faster than the head sphere below
# z~1.33, exposing skin where neither hair nor side lock reaches)
add("box", "side_fill_l", "hair", (-0.125, 0.0, 1.315), scale=(0.055, 0.09, 0.075))
add("box", "side_fill_r", "hair", (0.125, 0.0, 1.315), scale=(0.055, 0.09, 0.075))
# ponytail: rev 7 lengthened past the shoulders (both portrait seeds show a
# long tail); the gather stays at the BACK of the head while the goggles stay
# on the head — a crown gather is only valid if C1 flips to glasses-on-face
add("torus", "hair_tie", "scarf", (0, 0.22, 1.44), rot=(D(-168), 0, 0), M=0.055, m=0.014, ma=8, mi=6)
add("cone", "ponytail_1", "hair", (0, 0.2408, 1.3422), rot=(D(-168), 0, 0), r1=0.062, r2=0.052, d=0.20, v=8)
add("cone", "ponytail_2", "hair", (0, 0.2769, 1.1355), rot=(D(-172), 0, 0), r1=0.050, r2=0.016, d=0.22, v=8)
# goggles perched high on the hair dome, strap visible over the hair
# goggles: bigger rings seated on the dome front, strap proud of the hair so it
# reads from every angle (rev 5 strap was buried inside the dome cross-section)
add("cyl", "goggle_ring_l", "brass", (-0.056, -0.098, 1.545), rot=(D(85), 0, 0), r=0.042, d=0.032, v=10)
add("cyl", "goggle_ring_r", "brass", (0.056, -0.098, 1.545), rot=(D(85), 0, 0), r=0.042, d=0.032, v=10)
add("cyl", "lens_l", "lens", (-0.056, -0.110, 1.548), rot=(D(85), 0, 0), r=0.034, d=0.010, v=10)
add("cyl", "lens_r", "lens", (0.056, -0.110, 1.548), rot=(D(85), 0, 0), r=0.034, d=0.010, v=10)
add("box", "goggle_bridge", "brass", (0, -0.106, 1.545), rot=(D(85), 0, 0), scale=(0.046, 0.016, 0.012))
# rev 7: strap y-scale 0.92 hugs the dome cross-section (a planar torus on a
# spheroid floats at front/back; geometry-audit finding)
add("torus", "goggle_strap", "strap", (0, 0.045, 1.55), scale=(1.0, 0.90, 1.0), M=0.160, m=0.009, ma=14, mi=6)
# face (eyes pulled back into the sockets — rev 6 bulged 15 mm proud; glints,
# brows, smirk, nose and soot sized to survive the pixelation filter)
# rev 8: bigger anime eyes (r 0.027, matching the portraits' large reddish-
# brown eyes); glints re-seated on the new eye surface
add("sphere", "eye_l", "eyes", (-0.058, -0.119, 1.42), r=0.029, seg=10, ring=6)
add("sphere", "eye_r", "eyes", (0.058, -0.119, 1.42), r=0.029, seg=10, ring=6)
add("sphere", "glint_l", "glint", (-0.062, -0.145, 1.428), r=0.008, seg=8, ring=6)
add("sphere", "glint_r", "glint", (0.062, -0.145, 1.428), r=0.008, seg=8, ring=6)
# rev 9.7: brows + mouth were flat plates facing dead-ahead, floating 9-11 mm
# off the forehead / lower face and 16-26 deg off the surface normal — the same
# bug class as the soot. _face_decal seats them on the ellipsoid and tracks the
# normal; sink leaves ~2.5 mm (brow) / ~1 mm (mouth) proud. Asymmetry kept.
_face_decal("brow_l", -0.058, 1.458, 0, (0.05, 0.013, 0.018), "hair", 0.004)
_face_decal("brow_r", 0.058, 1.466, 0, (0.05, 0.013, 0.018), "hair", 0.004)
add("box", "nose", "skin", (0, -0.148, 1.398), scale=(0.014, 0.012, 0.013))  # rev 8: smaller, softer nose
_face_decal("mouth", 0.014, 1.356, -6, (0.056, 0.012, 0.013), "mouth", 0.005)
# rev 8.2: soot flattened toward the cheek (1 cm proud boxes read as tabs from
# side angles; a smudge should be a mark, not a block)
# rev 9.5: seated flush + soot-brown. Salt: "the decals on her face are wrong."
# rev 9.6: Salt: "the soot rectangle isn't aligned with her face direction."
# True — at x=+-0.10 the cheek surface normal points ~38-41 deg outward (head
# ellipsoid), but the plates only yawed 11-18 deg, so they sat like cards held
# at the wrong angle to the face: outer edges floating off the cheek, inner
# edges digging in. _face_decal now computes the ellipsoid normal at each
# mark and tracks the plate's thin axis (local Y) to it, keeps the +-12 deg
# tangent-plane smudge diagonal (asymmetry matches the portrait ref), and
# sinks the centre so ~1 mm of plate shows without z-fighting.
_face_decal("soot", -0.10, 1.372, -12, (0.05, 0.008, 0.026), "smudge")            # her right cheek, ~1 mm proud
_face_decal("soot_2", 0.095, 1.388, 12, (0.034, 0.007, 0.020), "smudge", 0.0025)  # her left cheek, ~1 mm proud
# backpack + indigo bedroll with bands + chest straps seated on the jacket
# panels (rev 6 straps floated ~16 mm in the gap between the jacket fronts)
add("box", "pack", "pack", (0, 0.135, 1.075), scale=(0.20, 0.10, 0.24))
add("box", "pack_flap", "pack", (0, 0.165, 1.16), rot=(D(-12), 0, 0), scale=(0.17, 0.03, 0.09))
add("cyl", "bedroll", "bedroll", (0, 0.145, 0.945), rot=(0, D(90), 0), r=0.052, d=0.19, v=8)
# rev 7.1: bands are coaxial rings around the roll — square plates read as
# vertical tabs stuck on the bedroll instead of straps wrapping it
add("cyl", "bedroll_band_l", "strap", (-0.05, 0.145, 0.945), rot=(0, D(90), 0), r=0.058, d=0.026, v=10)
add("cyl", "bedroll_band_r", "strap", (0.05, 0.145, 0.945), rot=(0, D(90), 0), r=0.058, d=0.026, v=10)
add("box", "chest_strap_l", "strap", (-0.095, -0.098, 1.10), scale=(0.024, 0.018, 0.26))
add("box", "chest_strap_r", "strap", (0.095, -0.098, 1.10), scale=(0.024, 0.018, 0.26))

# ---------------------------------------------------------------- rev 9 organic toolchain pass
# Salt: "use more of blender's tools for a really high quality low poly model."
# Per group: boolean UNION -> voxel remesh -> quadriflow retopo replaces the
# stacked-primitive reads with continuous organic volumes (uniform quads,
# flat-shaded, same materials). Any failure falls back to the rev 8.3
# primitives for that group. Modifiers are baked via new_from_object so the
# script also runs headless (-b -P).
def _bake(obj):
    bpy.context.view_layer.update()
    dg = bpy.context.evaluated_depsgraph_get()
    new_mesh = bpy.data.meshes.new_from_object(obj.evaluated_get(dg))
    obj.modifiers.clear()
    old_mesh = obj.data
    obj.data = new_mesh
    bpy.data.meshes.remove(old_mesh)

def _bake_scale(obj):
    # Voxel remesh and bevel modifiers work in LOCAL space: a unit-cube box
    # primitive with object scale 0.245 voxelises at ~4x world resolution
    # (rev 9's first run shipped 1.26M tris because of this). Bake the object
    # scale into the mesh so voxel_size / bevel width are true world mm.
    # World geometry is unchanged: M = T*R*S becomes T*R*(S*v).
    s = obj.scale
    if abs(s.x - 1.0) > 1e-6 or abs(s.y - 1.0) > 1e-6 or abs(s.z - 1.0) > 1e-6:
        obj.data.transform(Matrix.Diagonal((s.x, s.y, s.z, 1.0)))
        obj.scale = (1.0, 1.0, 1.0)
        obj.data.update()

def _fuse(group, base_name, other_names, voxel, qf_faces, new_name, tri_cap, symmetry=False):
    base = bpy.data.objects.get(base_name)
    if base is None:
        errors.append(f'{group}: {base_name} missing')
        return None
    try:
        _bake_scale(base)
        for on in other_names:
            ob = bpy.data.objects.get(on)
            if ob is None:
                errors.append(f'{group}: {on} missing')
                continue
            _bake_scale(ob)
            m = base.modifiers.new('fuse', 'BOOLEAN')
            m.operation = 'UNION'
            m.object = ob
            try:
                m.solver = 'EXACT'
            except Exception:
                pass
        m = base.modifiers.new('vox', 'REMESH')
        m.mode = 'VOXEL'
        m.voxel_size = voxel
        _bake(base)
        try:
            for o in bpy.context.selected_objects:
                o.select_set(False)
            base.select_set(True)
            bpy.context.view_layer.objects.active = base
            bpy.ops.object.quadriflow_remesh(target_faces=qf_faces,
                                             use_mesh_symmetry=symmetry,
                                             symmetry_axis='POSITIVE_X')
        except TypeError:
            try:
                bpy.ops.object.quadriflow_remesh(target_faces=qf_faces)
            except Exception as e:
                errors.append(f'{group}: quadriflow failed ({e}), decimate fallback')
        except Exception as e:
            errors.append(f'{group}: quadriflow failed ({e}), decimate fallback')
        # safety net: the group must never ship above its tri cap, whatever
        # path the retopo took
        base.data.calc_loop_triangles()
        t = len(base.data.loop_triangles)
        if t > tri_cap:
            m = base.modifiers.new('dec', 'DECIMATE')
            m.decimate_type = 'COLLAPSE'
            m.ratio = tri_cap / float(t)
            _bake(base)
            errors.append(f'{group}: {t} tris over cap, decimated to ~{tri_cap}')
        base.name = new_name
        base.data.name = new_name
        _flat(base)
        # filter BEFORE deleting: .name on a removed RNA struct raises
        # ReferenceError and would leave dangling refs in `created`
        gone = set(other_names)
        created[:] = [o for o in created if o.name not in gone]
        for on in gone:
            ob = bpy.data.objects.get(on)
            if ob is not None:
                bpy.data.objects.remove(ob, do_unlink=True)
        return base
    except Exception as e:
        try:
            base.modifiers.clear()
        except Exception:
            pass
        errors.append(f'{group} fuse failed: {e}, kept primitives')
        return None

# rev 9.2: torso and arm fusions REVERTED to rev 8.3 primitives. QA evidence:
# the fused torso lost the hourglass (bust smoothed away at 140 faces,
# banding seams at the chest/waist step) and the fused arm came out jagged
# (spike at the elbow, floating-glove read) — both read worse than the rev
# 8.3 stacked primitives. The lower-body fuse STAYED: the decimated voxel
# mesh reads clean front and back. Chamfers + jaw taper also stayed.
_fuse('lower', 'Wren_hips', ['Wren_leg_l', 'Wren_leg_r'],
      0.009, 90, 'Wren_lower', 300, symmetry=True)

def _jaw_taper():
    # scripted sculpt: quadratic-falloff jaw narrowing + chin point. The taper
    # zone starts below z 1.35 world so mouth (1.356), nose, brows and soot
    # are untouched; head object sits at z 1.42 with scale z 1.0.
    head = bpy.data.objects.get('Wren_head')
    if head is None:
        return
    try:
        bm = bmesh.new()
        bm.from_mesh(head.data)
        for v in bm.verts:
            wz = 1.42 + v.co.z
            if wz < 1.35:
                t = min(1.0, (1.35 - wz) / 0.10)
                v.co.x *= 1.0 - 0.20 * t * t
                if v.co.y < -0.02:
                    v.co.y -= 0.004 * t
        bm.to_mesh(head.data)
        bm.free()
        head.data.update()
    except Exception as e:
        errors.append(f'jaw_taper: {e}')

_jaw_taper()

def _bevel(name, width=0.004):
    o = bpy.data.objects.get(name)
    if o is None:
        return
    try:
        _bake_scale(o)  # bevel width is local-space too
        m = o.modifiers.new('bev', 'BEVEL')
        m.width = width
        m.segments = 1
        m.limit_method = 'ANGLE'
        m.angle_limit = D(40)  # chamfer 90-deg edges; skip v=10 cylinder side facets (36 deg)
        try:
            m.use_clamp_overlap = True  # 5.3 attribute name
        except AttributeError:
            pass
        _bake(o)
        _flat(o)
    except Exception as e:
        errors.append(f'bevel {name}: {e}')

for _bn in ('Wren_boot_l', 'Wren_boot_r', 'Wren_belt', 'Wren_buckle',
            'Wren_pack', 'Wren_pack_flap', 'Wren_pouch_l', 'Wren_pouch_r',
            'Wren_wrench_handle', 'Wren_wrench_head',
            'Wren_goggle_ring_l', 'Wren_goggle_ring_r', 'Wren_goggle_bridge'):
    _bevel(_bn)

# face opening: carve the hair shell so the face reads as a face, not a helmet.
# Bangs drape over the top edge; side strands frame the sides. Rev 3's thin
# shell let the skull show through = the "male pattern baldness" read.
try:
    hair_o = bpy.data.objects.get("Wren_hair")
    if hair_o is not None:
        bpy.ops.mesh.primitive_cube_add(size=1, location=(0, -0.18, 1.41))
        cutter = bpy.context.object
        cutter.name = "Wren_face_cutter"
        cutter.scale = (0.23, 0.24, 0.22)
        bpy.context.view_layer.update()
        mod = hair_o.modifiers.new("face_cut", 'BOOLEAN')
        mod.operation = 'DIFFERENCE'
        mod.object = cutter
        try:
            mod.solver = 'EXACT'
        except Exception:
            pass
        dg = bpy.context.evaluated_depsgraph_get()
        new_mesh = bpy.data.meshes.new_from_object(hair_o.evaluated_get(dg))
        hair_o.modifiers.remove(mod)
        old_mesh = hair_o.data
        hair_o.data = new_mesh
        bpy.data.meshes.remove(old_mesh)
        _flat(hair_o)
        bpy.data.objects.remove(cutter, do_unlink=True)
except Exception as e:
    errors.append(f"hair_face_cut: {e}")

root.location = P["origin"]
bpy.context.view_layer.update()

# ---------------------------------------------------------------- head tilt pivot
HEAD_PARTS = ["head", "hair", "bang_1", "bang_2", "bang_3", "bang_4", "bang_5",
              "corner_filler_l", "corner_filler_r", "side_strand_l", "side_strand_r",
              "side_fill_l", "side_fill_r",
              "hair_tie", "ponytail_1", "ponytail_2",
              "goggle_ring_l", "goggle_ring_r", "lens_l", "lens_r", "goggle_bridge", "goggle_strap",
              "eye_l", "eye_r", "glint_l", "glint_r", "brow_l", "brow_r", "nose", "mouth", "soot", "soot_2"]
try:
    pivot = bpy.data.objects.new("Wren_HeadPivot", None)
    pivot.empty_display_size = 0.1
    col.objects.link(pivot)
    pivot.parent = root
    pivot.location = (0, 0.01, 1.36)
    bpy.context.view_layer.update()
    by_name = {o.name: o for o in created}
    for nm in HEAD_PARTS:
        o = by_name.get("Wren_" + nm)
        if o is None:
            continue
        mw = o.matrix_world.copy()
        o.parent = pivot
        o.matrix_world = mw
    pivot.rotation_euler = (D(1.5), D(-2.5), D(4))   # subtle asymmetric charm
    created.append(pivot)
    bpy.context.view_layer.update()
except Exception as e:
    errors.append(f"head_pivot: {e}")

tris = 0
for o in created:
    if o.type == 'MESH':
        try:
            o.data.calc_loop_triangles()
            tris += len(o.data.loop_triangles)
        except Exception:
            tris += len(o.data.polygons)

# ---------------------------------------------------------------- render shots
def render_shots():
    shots_out = []
    saved = (scene.render.engine, scene.render.resolution_x, scene.render.resolution_y,
             scene.render.filepath, scene.render.film_transparent, scene.camera,
             scene.display.shading.light, scene.display.shading.color_type,
             scene.view_settings.view_transform, scene.view_settings.look,
             getattr(scene.eevee, "use_fast_gi", None))
    temp_objs = []
    try:
        engine = None
        for eng in ('BLENDER_EEVEE', 'BLENDER_EEVEE_NEXT'):
            try:
                scene.render.engine = eng
                engine = eng
                break
            except TypeError:
                continue
        if engine is None:
            scene.render.engine = 'BLENDER_WORKBENCH'
            scene.display.shading.light = 'STUDIO'
            scene.display.shading.color_type = 'MATERIAL'
        scene.render.resolution_x, scene.render.resolution_y = 760, 1000
        scene.render.film_transparent = False
        scene.render.image_settings.file_format = 'PNG'
        scene.render.image_settings.color_mode = 'RGB'
        # rev 7.2 harness fix — the wash root cause, proven by pixel probe:
        # AgX (Blender's default view transform) desaturates and lifts
        # (jacket rendered R/G 1.37 vs albedo 2.27; hair rendered LIGHTER
        # than its albedo), and EEVEE Fast GI defaults ON, so the emission
        # backdrop below was acting as a giant soft light (rev 4's "no GI"
        # assumption was wrong). Review shots must show the authored colors.
        scene.view_settings.view_transform = 'Standard'
        scene.view_settings.look = 'None'
        try:
            scene.eevee.use_fast_gi = False
        except Exception:
            pass
        # emission backdrop: bright, and now it CANNOT light the scene
        bm = bpy.data.materials.new("Wren_backdrop")
        bm.use_nodes = True
        nt = bm.node_tree
        for n in list(nt.nodes):
            nt.nodes.remove(n)
        out_n = nt.nodes.new("ShaderNodeOutputMaterial")
        em = nt.nodes.new("ShaderNodeEmission")
        em.inputs["Color"].default_value = (0.78, 0.82, 0.88, 1.0)
        em.inputs["Strength"].default_value = 1.0
        nt.links.new(em.outputs["Emission"], out_n.inputs["Surface"])
        # rev 7.2: under the Standard transform these are real key energies
        # again (AgX was lifting the old washed values); the sun becomes a
        # per-shot key placed camera-upper-left in the shot loop
        sun_d = bpy.data.lights.new("Wren_sun", 'SUN'); sun_d.energy = 4.0
        sun = bpy.data.objects.new("Wren_sun", sun_d); col.objects.link(sun)
        fill_d = bpy.data.lights.new("Wren_fill", 'AREA'); fill_d.energy = 25.0; fill_d.size = 3.0
        fill = bpy.data.objects.new("Wren_fill", fill_d); col.objects.link(fill)
        rim_d = bpy.data.lights.new("Wren_rim", 'AREA'); rim_d.energy = 18.0; rim_d.size = 2.0
        rim = bpy.data.objects.new("Wren_rim", rim_d); col.objects.link(rim)
        cam_d = bpy.data.cameras.new("Wren_cam"); cam_d.lens = 50
        cam = bpy.data.objects.new("Wren_cam", cam_d); col.objects.link(cam)
        scene.camera = cam
        temp_objs += [sun, fill, rim, cam]
        ox, oy, oz = P["origin"]
        shots = [
            ("front", (0.0, -2.55, 0.90), (0, 0, 0.82)),
            ("three_quarter", (1.90, -1.75, 1.40), (0, 0, 0.90)),
            ("back", (0.60, 2.55, 1.30), (0, 0, 0.90)),
        ]
        rdir = os.path.join(P["out_dir"], "renders")
        os.makedirs(rdir, exist_ok=True)
        bd = None
        for name, cloc, target in shots:
            tvec = Vector((ox + target[0], oy + target[1], oz + target[2]))
            cam.location = (ox + cloc[0], oy + cloc[1], oz + cloc[2])
            dvec = tvec - cam.location
            cam.rotation_euler = dvec.to_track_quat('-Z', 'Y').to_euler()
            # rev 7.2: key sun rides camera-upper-left per shot so every angle
            # gets ~albedo-bright illumination under the Standard transform
            cam_xy = Vector((cam.location.x - tvec.x, cam.location.y - tvec.y, 0.0))
            if cam_xy.length > 1e-6:
                cam_xy = cam_xy.normalized()
            ca, sa = math.cos(D(-30)), math.sin(D(-30))
            kx = cam_xy.x * ca - cam_xy.y * sa
            ky = cam_xy.x * sa + cam_xy.y * ca
            sun.location = tvec + Vector((kx * 3.0, ky * 3.0, 2.2))
            sun.rotation_euler = (tvec - sun.location).to_track_quat('-Z', 'Y').to_euler()
            fill.location = (ox - 1.8, oy - 2.0, oz + 1.9)
            fill.rotation_euler = (tvec + Vector((0, 0, 0.18)) - fill.location).to_track_quat('-Z', 'Y').to_euler()
            rim.location = (ox + 1.4, oy + 2.4, oz + 2.2)
            rim.rotation_euler = (tvec + Vector((0, 0, 0.28)) - rim.location).to_track_quat('-Z', 'Y').to_euler()
            # backdrop plane behind the subject, facing the camera
            if bd is None:
                bpy.ops.mesh.primitive_plane_add(size=9, location=(0, 0, 0))
                bd = bpy.context.object
                bd.name = "Wren_backdrop_plane"
                for c in list(bd.users_collection):
                    c.objects.unlink(bd)
                col.objects.link(bd)
                bd.data.materials.append(bm)
                temp_objs.append(bd)
            v = dvec.normalized()
            bd.location = tvec + v * 2.5
            bd.rotation_euler = cam.rotation_euler
            fp = os.path.join(rdir, f"wren_{name}.png")
            scene.render.filepath = fp
            bpy.ops.render.render(write_still=True)
            shots_out.append(fp)
    except Exception as e:
        errors.append(f"render: {e}")
    finally:
        (scene.render.engine, scene.render.resolution_x, scene.render.resolution_y,
         scene.render.filepath, scene.render.film_transparent, scene.camera,
         scene.display.shading.light, scene.display.shading.color_type,
         scene.view_settings.view_transform, scene.view_settings.look,
         _fgi) = saved
        if _fgi is not None:
            try:
                scene.eevee.use_fast_gi = _fgi
            except Exception:
                pass
        for o in temp_objs:
            try:
                bpy.data.objects.remove(o, do_unlink=True)
            except Exception:
                pass
        for md in list(bpy.data.materials):
            if md.name.startswith("Wren_backdrop"):
                try:
                    bpy.data.materials.remove(md)
                except Exception:
                    pass
    return shots_out

# ---------------------------------------------------------------- GLB export
def export_glb():
    fp = os.path.join(P["out_dir"], "wren.glb")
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
        errors.append(f"glb: {e}")
        fp = None
    return fp

shots = render_shots() if P["render_shots"] else []
glb = export_glb() if P["export_glb"] else None

print(f"WREN rev9.7 built: {len(created)} objects, ~{tris} tris, engine={scene.render.engine}, shots={len(shots)}, glb={glb}, errors={errors}")
result = {
    "objects": len(created),
    "tris": tris,
    "shots": shots,
    "glb": glb,
    "errors": errors,
}