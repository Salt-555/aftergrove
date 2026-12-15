import sys, trimesh
m = trimesh.load(sys.argv[1], force='mesh')
uv = getattr(m.visual, 'uv', None)
print('VERTS', len(m.vertices), 'FACES', len(m.faces))
print('EXTENTS', [round(float(x), 3) for x in m.extents])
print('WATERTIGHT', m.is_watertight, 'WINDING', m.is_winding_consistent, 'UV', uv is not None)
