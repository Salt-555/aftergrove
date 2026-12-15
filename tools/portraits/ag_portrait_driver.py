#!/usr/bin/env python3
"""Aftergrove Wren portrait batch — parent-owned (plan Task 0.7).

3-seed sweep on Salt's retro checkpoint (newERANewEstheticRetro_v63) through the
:8188 cardmode gate, then BiRefNet cutouts (shipped-template topology; node
contracts verified against /object_info 2026-12-10). The first POST blocks until
the agent goes silent and the gate flips the card; poll patiently, retry once
on 503. Everything lands on disk: logs + summary are the artifacts.

Outputs:
  assets/portraits/wren_s<seed>.png   (RGBA cutouts)
  tools/portraits/summary.json        (per-seed file map + alpha stats)
  tools/portraits/batch_log.txt       (every step, timestamped)
"""
import json, os, shutil, time, urllib.request, urllib.error
from datetime import datetime

HERE = os.path.dirname(os.path.abspath(__file__))
GAME = "/home/salt/CodingProjects/games/lylla/games/aftergrove"
ASSETS = os.path.join(GAME, "assets", "portraits")
COMFY = "/home/salt/CodingProjects/ComfyUI"
OUT_DIR = os.path.join(COMFY, "output")
IN_DIR = os.path.join(COMFY, "input")
LOG = os.path.join(HERE, "batch_log.txt")
SUMMARY = os.path.join(HERE, "summary.json")
GATE = "http://127.0.0.1:8188"
CKPT = "newERANewEstheticRetro_v63.safetensors"
BIRE = "birefnet.safetensors"
SEEDS = [42, 1337, 1998]
POS = ("masterpiece, best quality, newest, official art, absurdres, highres, "
       "1girl, solo, late 20s, beautiful woman, confident smirk, messy hair, "
       "ponytail, auburn hair, loose bangs, goggles, round eyewear, "
       "post-apocalyptic, scavenger, worn jacket, rust orange jacket, "
       "charcoal tank top, toolbelt, pouch, fingerless gloves, scarf, backpack, "
       "soot on face, upper body, looking at viewer, retro artstyle, cel shading, "
       "film grain, muted colors, dark atmosphere, ruined city, plants, dusk, "
       "embers, depth of field")
NEG = ("worst quality, low quality, blurry, bad anatomy, bad hands, watermark, "
       "text, signature, 3d, render, photorealistic, cgi, extra fingers, "
       "missing fingers, deformed")

def log(msg):
    line = f"[{datetime.now().strftime('%H:%M:%S')}] {msg}"
    print(line, flush=True)
    with open(LOG, "a") as f:
        f.write(line + "\n")

def http(url, payload=None, read_timeout=900):
    data = json.dumps(payload).encode() if payload is not None else None
    headers = {"Content-Type": "application/json"} if data else {}
    req = urllib.request.Request(url, data=data, headers=headers)
    try:
        with urllib.request.urlopen(req, timeout=read_timeout) as r:
            return r.status, json.loads(r.read().decode())
    except urllib.error.HTTPError as e:
        try:
            body = e.read().decode(errors="replace")[:400]
        except Exception:
            body = ""
        return e.code, {"http_error": body}
    except Exception as e:
        return -1, {"error": str(e)}

def post_prompt(graph, label, tries=2):
    for i in range(tries):
        status, obj = http(GATE + "/prompt", {"prompt": graph, "client_id": "hermes-aftergrove"})
        if status == 200 and isinstance(obj, dict) and "prompt_id" in obj:
            log(f"{label}: accepted prompt_id={obj['prompt_id']}")
            return obj["prompt_id"]
        detail = json.dumps(obj)[:300]
        if i + 1 < tries:
            log(f"{label}: POST status={status} body={detail} — retrying in 60s")
            time.sleep(60)
        else:
            log(f"{label}: POST FAILED status={status} body={detail}")
    raise RuntimeError(f"{label}: POST failed after {tries} tries")

def wait_history(pid, label, timeout_s=1800):
    t0 = time.time()
    while time.time() - t0 < timeout_s:
        status, obj = http(GATE + f"/history/{pid}", read_timeout=30)
        if status == 200 and isinstance(obj, dict) and obj.get(pid):
            entry = obj[pid]
            st = entry.get("status") or {}
            if isinstance(st, dict) and st.get("status_str") == "error":
                raise RuntimeError(f"{label}: comfy error {json.dumps(st)[:300]}")
            for node_out in (entry.get("outputs") or {}).values():
                imgs = node_out.get("images") or []
                if imgs:
                    return imgs[0]
        time.sleep(10)
    raise TimeoutError(f"{label}: history timeout after {timeout_s}s")

def combo_has(node, key, value):
    status, obj = http(GATE + f"/object_info/{node}", read_timeout=30)
    try:
        v = obj[node]["input"]["required"][key]
        opts = v[0] if isinstance(v, list) and v and isinstance(v[0], list) else v
        return value in json.dumps(opts)
    except Exception:
        return False

def node_exists(node):
    status, _ = http(GATE + f"/object_info/{node}", read_timeout=30)
    return status == 200

def portrait_graph(seed, clip_skip=True):
    g = {
        "1": {"class_type": "CheckpointLoaderSimple", "inputs": {"ckpt_name": CKPT}},
        "5": {"class_type": "EmptyLatentImage", "inputs": {"width": 1024, "height": 1280, "batch_size": 1}},
        "6": {"class_type": "KSampler", "inputs": {
            "model": ["1", 0], "positive": ["3", 0], "negative": ["4", 0],
            "latent_image": ["5", 0], "seed": seed, "steps": 28, "cfg": 6.0,
            "sampler_name": "euler", "scheduler": "normal", "denoise": 1.0}},
        "7": {"class_type": "VAEDecode", "inputs": {"samples": ["6", 0], "vae": ["1", 2]}},
        "8": {"class_type": "SaveImage", "inputs": {"images": ["7", 0], "filename_prefix": f"ag_wren_s{seed}"}},
    }
    if clip_skip:
        g["2"] = {"class_type": "CLIPSetLastLayer", "inputs": {"clip": ["1", 1], "stop_at_clip_layer": -2}}
        g["3"] = {"class_type": "CLIPTextEncode", "inputs": {"text": POS, "clip": ["2", 0]}}
        g["4"] = {"class_type": "CLIPTextEncode", "inputs": {"text": NEG, "clip": ["2", 0]}}
    else:
        g["3"] = {"class_type": "CLIPTextEncode", "inputs": {"text": POS, "clip": ["1", 1]}}
        g["4"] = {"class_type": "CLIPTextEncode", "inputs": {"text": NEG, "clip": ["1", 1]}}
    return g

def cutout_graph(in_name, seed):
    return {
        "1": {"class_type": "LoadImage", "inputs": {"image": in_name}},
        "2": {"class_type": "LoadBackgroundRemovalModel", "inputs": {"bg_removal_name": BIRE}},
        "3": {"class_type": "RemoveBackground", "inputs": {"image": ["1", 0], "bg_removal_model": ["2", 0]}},
        "4": {"class_type": "InvertMask", "inputs": {"mask": ["3", 0]}},
        "5": {"class_type": "JoinImageWithAlpha", "inputs": {"image": ["1", 0], "alpha": ["4", 0]}},
        "6": {"class_type": "SaveImage", "inputs": {"images": ["5", 0], "filename_prefix": f"ag_wren_cut_s{seed}"}},
    }

def alpha_stats(path):
    from PIL import Image
    im = Image.open(path)
    if im.mode != "RGBA":
        im = im.convert("RGBA")
    a = im.getchannel("A")
    hist = a.histogram()
    total = im.width * im.height
    transparent = sum(hist[:16]) / total
    opaque = sum(hist[240:]) / total
    return {"size": [im.width, im.height], "transparent_frac": round(transparent, 3), "opaque_frac": round(opaque, 3)}

def main():
    os.makedirs(ASSETS, exist_ok=True)
    summary = {"started": datetime.now().isoformat(), "ckpt": CKPT, "seeds": {}}
    status, _ = http(GATE + "/system_stats", read_timeout=15)
    log(f"health: /system_stats status={status}")
    if status != 200:
        log("FAIL: comfy gate unreachable")
        summary["fail"] = "gate unreachable"
        json.dump(summary, open(SUMMARY, "w"), indent=1)
        return 1
    if not combo_has("CheckpointLoaderSimple", "ckpt_name", CKPT):
        log(f"FAIL: {CKPT} not in CheckpointLoaderSimple choices")
        summary["fail"] = "checkpoint missing"
        json.dump(summary, open(SUMMARY, "w"), indent=1)
        return 1
    if not combo_has("LoadBackgroundRemovalModel", "bg_removal_name", BIRE):
        log(f"FAIL: {BIRE} not in LoadBackgroundRemovalModel choices")
        summary["fail"] = "birefnet missing"
        json.dump(summary, open(SUMMARY, "w"), indent=1)
        return 1
    clip_skip = node_exists("CLIPSetLastLayer")
    log(f"clip-skip node available: {clip_skip}")

    # stage 1: portrait seed sweep
    for seed in SEEDS:
        t0 = time.time()
        label = f"portrait s{seed}"
        pid = post_prompt(portrait_graph(seed, clip_skip), label)
        img = wait_history(pid, label)
        src = os.path.join(OUT_DIR, img.get("subfolder", ""), img["filename"])
        if not os.path.exists(src):
            log(f"{label}: FAIL output missing at {src}")
            summary["seeds"][str(seed)] = {"fail": f"output missing {src}"}
            continue
        in_name = f"ag_wren_in_s{seed}.png"
        shutil.copy(src, os.path.join(IN_DIR, in_name))
        if not combo_has("LoadImage", "image", in_name):
            log(f"{label}: FAIL {in_name} not in LoadImage combo after copy")
            summary["seeds"][str(seed)] = {"fail": "LoadImage combo missing", "portrait": src}
            continue
        summary["seeds"][str(seed)] = {"portrait": src, "in_name": in_name, "secs": round(time.time() - t0, 1)}
        log(f"{label}: done in {summary['seeds'][str(seed)]['secs']}s -> {src}")

    # stage 2: birefnet cutouts
    for seed in SEEDS:
        s = summary["seeds"].get(str(seed), {})
        if "in_name" not in s:
            continue
        t0 = time.time()
        label = f"cutout s{seed}"
        pid = post_prompt(cutout_graph(s["in_name"], seed), label)
        img = wait_history(pid, label)
        src = os.path.join(OUT_DIR, img.get("subfolder", ""), img["filename"])
        dst = os.path.join(ASSETS, f"wren_s{seed}.png")
        if not os.path.exists(src):
            log(f"{label}: FAIL output missing at {src}")
            s["fail"] = f"cutout output missing {src}"
            continue
        shutil.copy(src, dst)
        s["cutout"] = dst
        s["alpha"] = alpha_stats(dst)
        s["cutout_secs"] = round(time.time() - t0, 1)
        log(f"{label}: done -> {dst} alpha={s['alpha']}")

    summary["finished"] = datetime.now().isoformat()
    json.dump(summary, open(SUMMARY, "w"), indent=1)
    ok = all(("cutout" in summary["seeds"].get(str(s), {})) for s in SEEDS)
    log("DONE" if ok else "DONE WITH FAILURES (see summary.json)")
    return 0 if ok else 2

if __name__ == "__main__":
    raise SystemExit(main())
