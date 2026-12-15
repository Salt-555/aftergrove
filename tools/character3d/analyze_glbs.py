import sys
import numpy as np
import trimesh

for path in sys.argv[1:]:
    sc = trimesh.load(path, process=False)
    geoms = list(sc.geometry.values()) if hasattr(sc, 'geometry') else [sc]
    name = path.split('/')[-1]
    for i, m in enumerate(geoms):
        comps = m.split(only_watertight=False)
        sizes = sorted((len(c.faces) for c in comps), reverse=True)
        uniq, counts = np.unique(m.edges_sorted, axis=0, return_counts=True)
        boundary = int((counts == 1).sum())
        nonmanifold = int((counts > 2).sum())
        degen = int((m.area_faces < 1e-12).sum())
        print(f"== {name} geom{i}: verts {len(m.vertices)} faces {len(m.faces)}")
        print(f"   components: {len(comps)} | largest5 {sizes[:5]} | smallest8 {sizes[-8:]}")
        print(f"   watertight {m.is_watertight} winding {m.is_winding_consistent} euler {m.euler_number}")
        print(f"   boundary_edges {boundary} nonmanifold_edges {nonmanifold} degenerate_faces {degen}")
        for t in (100, 400, 2000):
            small = [s for s in sizes if s < t]
            print(f"   islands <{t} faces: {len(small)} (total {sum(small)} faces)")
