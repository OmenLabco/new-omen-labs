"""Neutral-glass copies of the vial cutouts, for the product page's deal cards
and kit row only (owner wanted the blue studio cast gone there, but kept
elsewhere). Same treatment as the email art.

    python3 scripts/gen-neutral-cutouts.py  ->  public/products/cutouts-neutral/*.png
"""
from pathlib import Path
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / 'public/products/cutouts'
OUT = ROOT / 'public/products/cutouts-neutral'
OUT.mkdir(exist_ok=True)

for f in sorted(SRC.glob('*.png')):
    im = Image.open(f).convert('RGBA')
    rgba = np.asarray(im).copy()
    hsv = np.asarray(im.convert('RGB').convert('HSV')).astype(np.float32)
    h, s, v = hsv[..., 0], hsv[..., 1], hsv[..., 2]
    # Only light blue (glass/cap reflections); deep-blue powder is product colour.
    k = np.clip((v - 120) / 60, 0, 1) * ((h > 130) & (h < 205) & (v > 120))
    s *= 1 - 0.92 * k
    rgb = Image.frombytes('HSV', im.size, np.stack([h, s, v], -1).astype(np.uint8).tobytes()).convert('RGB')
    rgba[..., :3] = np.asarray(rgb)
    out = Image.frombuffer('RGBA', im.size, rgba.tobytes(), 'raw', 'RGBA', 0, 1)
    out.save(OUT / f.name, optimize=True)
    print(f.name, (OUT / f.name).stat().st_size // 1024, 'KB')
