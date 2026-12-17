#!/usr/bin/env python3
"""Procedural seamless texture generator for Aftergrove buildings.

Isometric-tuned: at 640x360 the 1024px textures are downscaled ~7:1, so any
feature larger than ~40px in the texture becomes a visible blob on screen.
Therefore: fine grain everywhere, low contrast, NO large organic blotches.
Geometric structure (corrugation ribs, plank seams) carries the readable
detail; organic mottling stays subtle and high-frequency.

All outputs are exactly tileable (every noise octave and structure period
divides the image size). 1024x1024 RGB PNG.
"""
import numpy as np
from PIL import Image

SIZE = 1024
RNG = np.random.default_rng(1907)


def periodic_value_noise(period, octaves=5, persistence=0.5, seed_rng=None):
    """Sum of periodic value-noise octaves; result in [0,1], tileable at SIZE."""
    rng = seed_rng or RNG
    out = np.zeros((SIZE, SIZE), dtype=np.float64)
    amp, total = 1.0, 0.0
    freq = period
    for _ in range(octaves):
        lat = rng.random((freq, freq))
        # bilinear upsample with smoothstep, wrapping indices for periodicity
        scale = SIZE / freq
        ys = np.arange(SIZE) / scale
        y0 = np.floor(ys).astype(int) % freq
        y1 = (y0 + 1) % freq
        fy = ys - np.floor(ys)
        fy = fy * fy * (3 - 2 * fy)  # smoothstep
        xs = np.arange(SIZE) / scale
        x0 = np.floor(xs).astype(int) % freq
        x1 = (x0 + 1) % freq
        fx = xs - np.floor(xs)
        fx = fx * fx * (3 - 2 * fx)
        row = lat[y0][:, x0] * (1 - fx)[None, :] + lat[y0][:, x1] * fx[None, :]
        out += amp * (row * (1 - fy)[:, None]
                      + (lat[y1][:, x0] * (1 - fx)[None, :] + lat[y1][:, x1] * fx[None, :]) * fy[:, None])
        total += amp
        amp *= persistence
        freq *= 2
    return out / total


def stucco():
    """Weathered plaster: fine tooth + very subtle warm mottling. No blobs."""
    grain = periodic_value_noise(96, octaves=3, persistence=0.5)
    mottle = periodic_value_noise(16, octaves=2, persistence=0.45)
    lum = 0.70 + 0.05 * (mottle - 0.5) + 0.045 * (grain - 0.5)
    img = np.zeros((SIZE, SIZE, 3))
    img[..., 0] = lum * 1.00
    img[..., 1] = lum * 0.96
    img[..., 2] = lum * 0.88  # warm beige
    return np.clip(img, 0, 1)


def rust_metal():
    """Corrugated metal: strong wide ribs (the readable structure at game
    scale) + rust as a low-contrast discoloration wash, never discrete blobs."""
    base = periodic_value_noise(24, octaves=3, persistence=0.45)   # fine tonal variation
    fine = periodic_value_noise(96, octaves=2, persistence=0.5)    # very fine grain
    # vertical corrugation: 16 wider ribs survive downscaling (24 mushed)
    rib = 0.5 + 0.5 * np.sin(2 * np.pi * 16 * np.arange(SIZE)[None, :] / SIZE)
    # rust: low-freq mask shape (no period-80 speckle), gentle threshold,
    # low coverage; rust DARKENS and tints rather than painting bright orange
    rust_raw = periodic_value_noise(12, octaves=3, persistence=0.5)
    rust_mask = np.clip((rust_raw - 0.62) * 3.5, 0, 1) * 0.45
    rust_detail = periodic_value_noise(32, octaves=2, persistence=0.5)

    gray = np.zeros((SIZE, SIZE, 3))
    metal_lum = 0.44 + 0.07 * (base - 0.5) + 0.05 * (fine - 0.5)
    metal_lum *= (0.78 + 0.22 * rib)  # strong rib shading = readable structure
    gray[..., 0] = metal_lum * 1.00
    gray[..., 1] = metal_lum * 1.01
    gray[..., 2] = metal_lum * 1.05

    # rust tone close to metal luminance: reads as staining, not paint
    rl = metal_lum * (0.85 + 0.30 * rust_detail)
    rust = np.zeros((SIZE, SIZE, 3))
    rust[..., 0] = rl * 1.22
    rust[..., 1] = rl * 0.88
    rust[..., 2] = rl * 0.66
    img = gray * (1 - rust_mask[..., None]) + rust * rust_mask[..., None]
    return np.clip(img, 0, 1)


def wood_planks():
    """Planks: crisp seams + fine grain + subtle per-plank tone. No clouds."""
    yy = np.mgrid[0:SIZE, 0:SIZE][0]
    grain = periodic_value_noise(64, octaves=3, persistence=0.5)   # fine grain
    base = periodic_value_noise(16, octaves=2, persistence=0.45)   # subtle tonal variation
    # 8 planks (period divides SIZE), dark seams between
    plank_h = SIZE // 8
    plank_id = (yy // plank_h).astype(int)
    tone_noise = periodic_value_noise(8, octaves=2, persistence=0.5)
    # per-plank scalar tone (avoid (N,N,N) fancy-index blowup)
    tone_vec = tone_noise.reshape(8, plank_h, SIZE).mean(axis=(1, 2))  # (8,)
    plank_tone = 0.88 + 0.20 * tone_vec[plank_id]  # (SIZE, SIZE)
    seam = np.isin(yy % (SIZE // 8), [0, 1]).astype(float)  # 2px dark seam per plank
    wood = np.zeros((SIZE, SIZE, 3))
    lum = (0.36 + 0.08 * (base - 0.5) + 0.08 * (grain - 0.5)) * plank_tone
    wood[..., 0] = lum * 1.22
    wood[..., 1] = lum * 0.90
    wood[..., 2] = lum * 0.58
    wood *= (1 - seam[..., None] * 0.6)
    return np.clip(wood, 0, 1)


if __name__ == '__main__':
    import sys
    out_dir = sys.argv[1] if len(sys.argv) > 1 else '.'
    for name, fn in [('stucco', stucco), ('rust_metal', rust_metal), ('wood_planks', wood_planks)]:
        arr = (fn() * 255).astype(np.uint8)
        Image.fromarray(arr).save(f'{out_dir}/{name}.png')
        print(f'wrote {name}.png')