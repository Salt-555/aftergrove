import bpy
res = {}
def props(obj):
    try:
        return sorted(p.identifier for p in obj.get_rna_type().properties if p.identifier != 'rna_type')
    except Exception as e:
        return repr(e)
res['object.bake'] = props(bpy.ops.object.bake)
res['uv.smart_project'] = props(bpy.ops.uv.smart_project)
res['object.shade_smooth_by_angle'] = props(bpy.ops.object.shade_smooth_by_angle)
try:
    res['scene.render.bake'] = sorted(p.identifier for p in bpy.context.scene.render.bake.bl_rna.properties
                                      if not p.is_readonly and p.identifier != 'rna_type')
except Exception as e:
    res['scene.render.bake'] = repr(e)
# enum values for bake type
try:
    res['bake.type_enum'] = [i.identifier for i in bpy.ops.object.bake.get_rna_type().properties['type'].enum_items]
except Exception as e:
    res['bake.type_enum'] = repr(e)
print("PROBE_RESULT=" + str(res))