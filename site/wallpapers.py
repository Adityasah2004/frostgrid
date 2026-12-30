"""Draws the website's wallpapers: soft folded sheets of colour. Needs numpy and Pillow. Usage: wallpapers.py OUT_DIR"""
import sys
from concurrent.futures import ProcessPoolExecutor
import numpy as np
from PIL import Image, ImageFilter

W, H = 2400, 1500
# Each sheet has a colour on its left and one on its right, from the back to the front.
SETS = {
    'dawn': (3, '#16204d', '#4b3f94', [('#27398a', '#7a4fb0'), ('#3a55b8', '#c25f9c'), ('#5a4fae', '#ee7f7a'), ('#a14a94', '#f7a072'), ('#5a2f7e', '#d9587a'), ('#24245c', '#83366f')]),
    'glacier': (12, '#0a2238', '#17506e', [('#0f3a5a', '#2c7f9c'), ('#1c5d80', '#63b1bf'), ('#2a7f9c', '#a5d5d3'), ('#1b6078', '#6fb6b4'), ('#124560', '#2f8291'), ('#0a2a41', '#175064')]),
    'ember': (25, '#260d22', '#6d1f33', [('#571a3a', '#a8323c'), ('#8c2745', '#dc5a3a'), ('#bb3d42', '#f28f45'), ('#d5623e', '#f6b65e'), ('#8a2a43', '#cf4f3f'), ('#3a122c', '#7a2338')]),
    'graphite': (31, '#15181d', '#3a4048', [('#23272e', '#565d67'), ('#373d46', '#7d848e'), ('#4a515b', '#a0a6ae'), ('#3b414a', '#757c86'), ('#2a2f36', '#4f565f'), ('#181b20', '#2e3339')]),
}
rgb = lambda c: np.array([int(c[i:i + 2], 16) for i in (1, 3, 5)], dtype=np.float32) / 255

def draw(job):
    name, (seed, top_left, top_right, sheets), out = job
    rng = np.random.default_rng(seed)
    x = np.linspace(0, 1, W, dtype=np.float32)[None, :]
    y = np.linspace(0, 1, H, dtype=np.float32)[:, None]
    mix = lambda a, b, t: a + (b - a) * t[..., None]
    img = mix(rgb(top_left), rgb(top_right), np.clip(x * 0.8 + (1 - y) * 0.25, 0, 1) * np.ones_like(y))
    count = len(sheets)
    for i, (left, right) in enumerate(sheets):
        base = 0.2 + i * 0.125
        p, q, r = rng.uniform(0, 6.28, 3)
        edge = base + 0.15 * np.sin(x * rng.uniform(2.6, 3.8) + p) + 0.055 * np.sin(x * rng.uniform(5, 7.5) + q) + (0.5 - x) * rng.uniform(-0.25, 0.3)
        depth = y - edge                                   # how far below the sheet's edge
        shade = np.exp(-np.clip(-depth, 0, None) / 0.055) * (depth < 0) * 0.42
        img *= (1 - shade)[..., None]
        fold = 0.5 + 0.5 * np.sin(depth * rng.uniform(5, 8) + x * rng.uniform(3, 5) + r)
        t = np.clip(x * 0.85 + fold * 0.3 - 0.05, 0, 1)
        color = mix(rgb(left), rgb(right), t)
        light = 0.80 + 0.24 * fold + 0.34 * np.exp(-np.clip(depth, 0, None) / 0.035) - 0.42 * np.clip(depth, 0, 0.8)
        color = np.clip(color * light[..., None], 0, 1)
        cover = np.clip(depth * H / 1.6 + 0.5, 0, 1)[..., None]
        img = img * (1 - cover) + color * cover
    img += rng.normal(0, 0.006, img.shape)                  # a little grain hides banding
    picture = Image.fromarray((np.clip(img, 0, 1) * 255).astype(np.uint8))
    picture.save(f'{out}/{name}.webp', quality=86, method=5)
    # What the glass shows: small and very soft, like the extension's own copy.
    picture.resize((480, 300), Image.LANCZOS).filter(ImageFilter.GaussianBlur(17)).save(f'{out}/{name}-soft.webp', quality=92, method=6)
    return name

if __name__ == '__main__':
    with ProcessPoolExecutor(4) as pool:
        print(*pool.map(draw, [(n, s, sys.argv[1]) for n, s in SETS.items()]))
