# Inspect a GLB's material: does it carry a bakeable albedo, and where is the color?
# Usage: blender --background --python inspect_mat.py -- <file.glb>
import bpy, sys
argv = sys.argv[sys.argv.index('--') + 1:]
path = argv[0]
def log(m): print("[MAT]", m, flush=True)

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=path)
meshes = [o for o in bpy.data.objects if o.type == 'MESH']
log(f"file={path.split('/')[-1]}  mesh_objects={len(meshes)}")

for o in meshes:
    me = o.data
    log(f"-- object '{o.name}'  verts={len(me.vertices)} polys={len(me.polygons)}")
    # color attributes (vertex colors)
    try:
        for attr in me.color_attributes:
            log(f"   color_attribute '{attr.name}' domain={attr.domain} type={attr.data_type} n={len(attr.data)}")
    except Exception as e:
        log(f"   color_attributes err {e}")
    # materials
    if not me.materials:
        log("   NO MATERIALS assigned")
    for mat in me.materials:
        if mat is None:
            log("   (empty material slot)"); continue
        log(f"   material '{mat.name}' use_nodes={mat.use_nodes}")
        if not mat.use_nodes or not mat.node_tree:
            log(f"      base_color={tuple(round(v,3) for v in mat.diffuse_color)}")
            continue
        nt = mat.node_tree
        types = {}
        for n in nt.nodes:
            types[n.type] = types.get(n.type, 0) + 1
        log(f"      nodes({len(nt.nodes)}): {types}")
        # image texture nodes and their images
        for n in nt.nodes:
            if n.type == 'TEX_IMAGE':
                img = n.image
                if img:
                    has = img.has_data
                    log(f"      TEX_IMAGE '{n.name}' -> image '{img.name}' size={img.size[0]}x{img.size[1]} has_data={has} filepath='{img.filepath_raw}'")
                else:
                    log(f"      TEX_IMAGE '{n.name}' -> image=None")
        # what feeds Base Color
        bsdf = next((n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'), None)
        if bsdf:
            bc = bsdf.inputs['Base Color']
            log(f"      Base Color default={tuple(round(v,3) for v in bc.default_value) if not bc.is_linked else 'LINKED'}")
            for l in nt.links:
                if l.to_node == bsdf and l.to_socket.name == 'Base Color':
                    log(f"         <- linked from {l.from_node.type} ('{l.from_node.name}') socket {l.from_socket.name}")
        # vertex color node?
        vc = [n for n in nt.nodes if n.type == 'VERTEX_COLOR']
        if vc: log(f"      has VERTEX_COLOR node(s): {[n.name for n in vc]}")
log("MAT_DONE")