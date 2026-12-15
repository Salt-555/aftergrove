import json, shutil, struct, urllib.request, os

# 1. GLB structural validation
path = "/home/salt/CodingProjects/ComfyUI/output/3d/ComfyUI_00002.glb"
size = os.path.getsize(path)
with open(path, "rb") as f:
    magic, ver, length = struct.unpack("<4sII", f.read(12))
print(f"GLB: magic={magic} version={ver} declared={length} actual={size} match={length == size}")
try:
    import trimesh
    obj = trimesh.load(path)
    if isinstance(obj, trimesh.Scene):
        geoms = obj.geometry
        tv = sum(len(g.vertices) for g in geoms.values())
        tf = sum(len(g.faces) for g in geoms.values())
        print(f"Scene: {len(geoms)} geometries, {tv:,} verts, {tf:,} faces")
        for name, g in list(geoms.items())[:5]:
            print(f"  {name}: {len(g.vertices):,} verts, {len(g.faces):,} faces, uv={g.visual.uv is not None if hasattr(g.visual,'uv') else '?'}")
    else:
        print(f"Mesh: {len(obj.vertices):,} verts, {len(obj.faces):,} faces")
except ImportError:
    print("trimesh not importable here")

# 2. label the bake previews from live object_info
oi = json.load(urllib.request.urlopen("http://127.0.0.1:8189/object_info", timeout=60))
for cls in ("BakeTextureFromVoxel", "BakeNormalMapFromMesh", "BakeAmbientOcclusion", "RenderUVAtlas"):
    print(cls, "outputs:", oi[cls].get("output_name"))

# 3. copy previews with descriptive names
src = "/home/salt/CodingProjects/ComfyUI/temp"
dst = "/home/salt/.hermes/cache/scratch/trellis2_previews"
os.makedirs(dst, exist_ok=True)
mapping = {
    "ComfyUI_temp_fpcte_00001_.png": "basecolor_4096.png",   # node 164 <- 147 out 0
    "ComfyUI_temp_jecrm_00001_.png": "metallic.png",          # node 207 <- 147 out 1
    "ComfyUI_temp_zrgdk_00001_.png": "roughness.png",         # node 208 <- 147 out 2
    "ComfyUI_temp_xndzp_00001_.png": "normal_2048.png",       # node 226 <- 224
    "ComfyUI_temp_ycpgh_00001_.png": "ao_1024.png",           # node 235 <- 233
    "ComfyUI_temp_cpviq_00001_.png": "uv_atlas_1024.png",     # node 262 <- 261
}
for s, d in mapping.items():
    shutil.copy(os.path.join(src, s), os.path.join(dst, d))
    print("copied", d)