#!/usr/bin/env python3
"""Convert the official Pixal3D & TRELLIS.2 template (editor format) to a ComfyUI
API graph with the TRELLIS.2 switch (node 316) flipped to True, then structurally
validate against the live server's /object_info.

Validation replicates the essentials of execution.validate_prompt:
  - every required input (after DynamicCombo option expansion) present
  - no extra literal keys outside the finalized spec
  - every link resolves to an existing node + output slot
  - COMBO literals are members of the enum
  - DynamicCombo selected option is one of the offered options
"""
import json, sys, urllib.request

COMFY = "http://127.0.0.1:8189"
TEMPLATE = "/home/salt/CodingProjects/ComfyUI/venv-cuda/lib/python3.12/site-packages/comfyui_workflow_templates_json/templates/3d_pixal3d_trellis2_image_to_model.json"
OUT_API = "/home/salt/CodingProjects/ComfyUI/user/default/workflows/trellis2_image_to_model_api.json"
OUT_EDITOR = "/home/salt/CodingProjects/ComfyUI/user/default/workflows/trellis2_image_to_model.json"

# ---------------------------------------------------------------- live object_info
with urllib.request.urlopen(COMFY + "/object_info", timeout=60) as r:
    OBJECT_INFO = json.load(r)

# ---------------------------------------------------------------- explicit widget table
# name -> literal value, per node id. Derived from the template's widgets_values
# (dumped earlier) mapped onto object_info spec input names. Pseudo-widgets
# (control_after_generate 'fixed', LoadImage upload button) and stale values of
# inputs that are now links are deliberately absent.
WIDGETS = {
    3:   {"seed": 56, "steps": 12, "cfg": 7.5, "sampler_name": "euler", "scheduler": "normal", "denoise": 1},
    12:  {"seed": 43, "steps": 12, "cfg": 1, "sampler_name": "euler", "scheduler": "normal", "denoise": 1},
    18:  {"seed": 42, "steps": 20, "cfg": 7.5, "sampler_name": "euler", "scheduler": "normal", "denoise": 1},
    23:  {"seed": 42, "steps": 12, "cfg": 7.5, "sampler_name": "euler", "scheduler": "simple", "denoise": 1},
    4:   {"algorithm": "basic", "threshold": 0.6},
    15:  {"clip_name": "dino_v3_L_naf_fp32.safetensors"},
    40:  {"unet_name": "trellis_2_int8_convrot.safetensors", "weight_dtype": "default"},
    319: {"unet_name": "pixal3d_int8_convrot.safetensors", "weight_dtype": "default"},
    55:  {"model_name": "moge_2_vitl_normal_fp16.safetensors"},
    56:  {"resolution_level": 9, "fov_x_degrees": 0, "batch_size": 4, "force_projection": True, "apply_mask": True, "refine_steps": 3},
    87:  {"batch_size": 1},
    94:  {"target_resolution": 1536},
    108: {"shift": 5},
    117: {"vae_name": "trellis_2_shape_vae_bf16.safetensors"},
    118: {"vae_name": "trellis_2_texture_vae_bf16.safetensors"},
    119: {"resolution": "32"},
    122: {"image": "viking_wolf_rune_axe.png"},
    125: {"multiplier": 0.7},
    126: {"multiplier": 0.5},
    186: {"target_face_count": 700000, "placement_mode": "midpoint"},
    193: {"bg_removal_name": "birefnet.safetensors"},
    196: {"segmenter": "pec", "padding": 1, "weld_distance": 0.0002},
    199: {"cfg": 1, "start_percent": 0.667, "end_percent": 1},
    279: {"cfg": 1, "start_percent": 0.769, "end_percent": 1},
    224: {"resolution": 2048, "cage_distance": 0.05, "ignore_backfaces": True},
    233: {"resolution": 1024, "samples": 64, "max_distance": 0.71, "strength": 1, "bias": 0.01},
    238: {"crease_angle": 180},
    260: {"crease_angle": 180},
    241: {"resolution": 768, "sign_mode": "solid", "band": 1, "project_back": 0,
          "fix_poles": False, "smooth_iters": 20, "drop_small_components": 0.01,
          "precluster_max_verts": 20000000},
    242: {"axis": "horizontal", "unit": "degrees"},
    246: {"viewport_state": "", "width": 1024, "height": 1024},
    323: {"viewport_state": "", "width": 1024, "height": 1024},
    322: {"filename_prefix": "3d/ComfyUI", "viewport_state": "", "width": 1024, "height": 1024},
    248: {"switch": True},
    316: {"value": True},          # THE FLIP: Pixal3D -> TRELLIS.2
    288: {"value": 4096},
    312: {"width": 1024, "height": 1024, "pad_factor": 1.1, "grow_mask": 0, "background": "#000000"},
    261: {"resolution": 1024},
}
# DynamicCombo sub-widget values for node 241 (sign_mode=solid -> fill, qef)
DYNAMIC_SUB = {241: {"sign_mode.fill": 20.0, "sign_mode.qef": False}}

SKIP_TYPES = {"Note", "MarkdownNote", "Reroute"}

# ---------------------------------------------------------------- load template
tpl = json.load(open(TEMPLATE))
nodes = {str(n["id"]): n for n in tpl["nodes"]}
links = {l[0]: l for l in tpl["links"]}  # link_id -> [id, from_node, from_slot, to_node, to_slot, type]

# sanity: node 316 exists and is the PrimitiveBoolean switch
assert nodes["316"]["type"] == "PrimitiveBoolean", nodes["316"]["type"]

# ---------------------------------------------------------------- build API graph
api = {}
errors = []
for nid, n in nodes.items():
    if n["type"] in SKIP_TYPES:
        continue
    if n.get("mode") == 4:  # bypassed in editor; template ships all active, but be safe
        errors.append(f"node {nid} ({n['type']}) is in bypass mode, skipping would change semantics")
        continue
    inputs = {}
    # linked inputs
    for slot in n.get("inputs", []):
        if slot.get("link") is None:
            continue
        name = slot["name"]
        lk = links.get(slot["link"])
        if lk is None:
            errors.append(f"node {nid} ({n['type']}): link {slot['link']} not found in links table")
            continue
        # link tuple: [id, from_node, from_slot, to_node, to_slot, type]
        inputs[name] = [str(lk[1]), lk[2]]
    # literal widgets
    for k, v in WIDGETS.get(int(nid), {}).items():
        inputs[k] = v
    for k, v in DYNAMIC_SUB.get(int(nid), {}).items():
        inputs[k] = v
    api[nid] = {"class_type": n["type"], "inputs": inputs}

# ---------------------------------------------------------------- structural validation
def expand_dynamic(class_type, inputs):
    """Return (required_names, optional_names, enum_checks, dyn_checks) after
    DynamicCombo option expansion, mirroring _io.get_finalized_class_inputs."""
    oi = OBJECT_INFO.get(class_type)
    if oi is None:
        return None, None, None, [f"{class_type}: NOT IN OBJECT_INFO"]
    spec = oi.get("input", {}).get("required", {}), oi.get("input", {}).get("optional", {})
    required, optional = dict(spec[0]), dict(spec[1])
    hidden = set(oi.get("input", {}).get("hidden", []))
    req_names, opt_names = [], []
    dyn_checks = []
    for section, names in (("required", required), ("optional", optional)):
        for name, t in names.items():
            if name in hidden:
                continue
            (req_names if section == "required" else opt_names).append(name)
            # DynamicCombo expansion
            if isinstance(t, list) and len(t) == 3 and t[0] == "COMFY_DYNAMICCOMBO_V3":
                options = t[1].get("options", {})
                sel = inputs.get(name)
                if sel is None:
                    dyn_checks.append(f"{class_type}.{name}: DynamicCombo has no submitted value")
                elif sel not in options:
                    dyn_checks.append(f"{class_type}.{name}: '{sel}' not in options {list(options)}")
                else:
                    sub = options[sel].get("inputs", {})
                    for subname, subt in sub.items():
                        full = f"{name}.{subname}"
                        req_names.append(full)
                        # sub-input enum check
                        if isinstance(subt, list) and len(subt) == 2 and isinstance(subt[0], list):
                            if full in inputs and inputs[full] not in subt[0]:
                                dyn_checks.append(f"{class_type}.{full}: '{inputs[full]}' not in enum {subt[0]}")
            # plain enum check for literals
            elif isinstance(t, list) and len(t) >= 2 and isinstance(t[0], list) and t[0] and name in inputs:
                v = inputs[name]
                if isinstance(v, str) and v not in t[0]:
                    dyn_checks.append(f"{class_type}.{name}: '{v}' not in enum {t[0][:8]}...")
    return req_names, opt_names, None, dyn_checks

for nid, node in api.items():
    ct = node["class_type"]
    req_names, opt_names, _, dyn_checks = expand_dynamic(ct, node["inputs"])
    if req_names is None:
        errors.extend(dyn_checks)
        continue
    errors.extend(dyn_checks)
    # required presence
    for name in req_names:
        if name not in node["inputs"]:
            # lazy optional inputs of ComfySwitchNode are optional, not required;
            # flag anything else
            errors.append(f"node {nid} ({ct}): missing required input '{name}'")
    # extra keys
    valid = set(req_names) | set(opt_names)
    for k in node["inputs"]:
        base = k.split(".")[0]
        if k not in valid and base not in valid:
            # dotted sub-keys are validated via expansion; still flag truly unknown
            if not any(k.startswith(v + ".") for v in valid):
                errors.append(f"node {nid} ({ct}): unexpected input key '{k}'")
    # link resolution + slot bounds
    for name, v in node["inputs"].items():
        if isinstance(v, list) and len(v) == 2 and isinstance(v[0], str) and v[0].isdigit():
            src = api.get(v[0])
            if src is None:
                errors.append(f"node {nid} ({ct}).{name}: link source {v[0]} not in graph")
                continue
            ret = OBJECT_INFO.get(src["class_type"], {}).get("output_name", [])
            if isinstance(v[1], int) and v[1] >= len(ret):
                errors.append(f"node {nid} ({ct}).{name}: slot {v[1]} out of range for {src['class_type']} {ret}")

print(f"nodes in API graph: {len(api)} (template nodes: {len(nodes)}, skipped: {len(nodes)-len(api)})")
if errors:
    print(f"\n*** {len(errors)} VALIDATION ERROR(S) ***")
    for e in errors:
        print(" -", e)
    sys.exit(1)
print("structural validation: PASS (0 errors)")

# ---------------------------------------------------------------- write outputs
json.dump(api, open(OUT_API, "w"), indent=1)
print("wrote", OUT_API)

# editor copy: official template with node 316 flipped to True
tpl2 = json.load(open(TEMPLATE))
for n in tpl2["nodes"]:
    if n["id"] == 316:
        n["widgets_values"] = [True]
json.dump(tpl2, open(OUT_EDITOR, "w"), indent=2)
print("wrote", OUT_EDITOR)

# summary of what the switch selected
print("\nTRELLIS.2 branch check:")
print("  node 316 PrimitiveBoolean.value =", api["316"]["inputs"]["value"])
print("  UNet (node 40):", api["40"]["inputs"]["unet_name"])
print("  conditioning switches 314/315/318 switch input <- node 316")