import trimesh, os, sys
p = "/home/salt/CodingProjects/ComfyUI/output/3d/ComfyUI_00004.glb"
s = trimesh.load(p, force='mesh')
print("file:", p)
print("size_MB:", round(os.path.getsize(p) / 1e6, 1))
print("verts:", len(s.vertices))
print("faces:", len(s.faces))
print("watertight:", s.is_watertight)
print("winding_consistent:", s.is_winding_consistent)
print("extents:", [round(float(x), 3) for x in s.extents])
try:
    print("has_uv:", s.visual.uv is not None)
except Exception as e:
    print("has_uv: n/a", e)