import json

BASE = "/home/salt/CodingProjects/ComfyUI/venv-cuda/lib/python3.12/site-packages/comfyui_workflow_templates_json/templates/"
KEY = ***
    "UNETLoader", "CLIPLoader", "VAELoader", "ResolutionSelector", "EmptyLatentImage",
    "TextEncodeQwenImage21", "KSampler", "SamplerCustomAdvanced", "ManualSigmas", "CFGGuider",
    "KSamplerSelect", "RandomNoise", "SaveImageAdvanced", "ComfySwitchNode",
    "PrimitiveStringMultiline", "QwenImage21Cache", "TextGenerate", "PreviewAny", "VAEDecode",
]


def dump(fn):
    tpl = json.load(open(BASE + fn))
    nodes = {n["id"]: n for n in tpl["nodes"]}
    links = {l[0]: l for l in tpl.get("links", [])}
    print("")
    print("########## " + fn + " ##########")
    for n in tpl["nodes"]:
        if n["type"] not in KEY:
            continue
        ins = []
        for s in n.get("inputs", []):
            lk = s.get("link")
            if lk is not None and lk in links:
                L = links[lk]
                src = nodes.get(L[1], {})
                ins.append(s["name"] + "<-[" + str(L[1]) + ":" + str(src.get("type", "?")) + "]")
            else:
                ins.append(s["name"] + "(lit)")
        wv = n.get("widgets_values")
        print("  [" + str(n["id"]) + "] " + n["type"] + " title=" + repr(n.get("title", "")))
        if wv is not None:
            print("       widgets=" + json.dumps(wv)[:220])
        if ins:
            print("       inputs=" + str(ins))


dump("image_qwen_image_2_1_t2i.json")
dump("image_qwen_image_2_1_turbo_t2i.json")