"""Everyday link-preview image (og:image): what iMessage, Slack, X etc. show
when someone shares omenlabs.co outside a sale. Same layout as the sale card
(scripts/gen-og-bf.py) without the sale badge and % glyphs.

    python3 scripts/gen-og.py   ->  public/og-image.png (1200x630)

After regenerating, bump the ?v= on og-image.png in index.html AND in
worker/index.js (product pages swap that exact URL for the product photo).
"""
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parent.parent
CUT = ROOT / 'public/products/cutouts'
HN = '/System/Library/Fonts/HelveticaNeue.ttc'
W, H = 1200, 630
NAVY, BLUE, SLATE = (12, 22, 48), (37, 99, 235), (84, 96, 122)


def font(size, idx):
    return ImageFont.truetype(HN, size, index=idx)


def neutral_glass(im):
    # Drop the studio's blue cast from the glass; keep deep-blue powder.
    rgba = np.asarray(im).copy()
    hsv = np.asarray(im.convert('RGB').convert('HSV')).astype(np.float32)
    h, s, v = hsv[..., 0], hsv[..., 1], hsv[..., 2]
    k = np.clip((v - 120) / 60, 0, 1) * ((h > 130) & (h < 205) & (v > 120))
    s *= 1 - 0.92 * k
    rgb = Image.frombytes('HSV', im.size, np.stack([h, s, v], -1).astype(np.uint8).tobytes()).convert('RGB')
    rgba[..., :3] = np.asarray(rgb)
    return Image.frombuffer('RGBA', im.size, rgba.tobytes(), 'raw', 'RGBA', 0, 1)


def vial(slug, height):
    im = neutral_glass(Image.open(CUT / f'{slug}.png').convert('RGBA'))
    im = im.crop(im.getbbox())
    return im.resize((round(im.width * height / im.height), height), Image.LANCZOS)


top, bottom = np.array((247, 249, 253)), np.array((228, 234, 248))
a = np.linspace(0, 1, H)[:, None, None]
grad = (top * (1 - a) + bottom * a).astype(np.uint8).repeat(W, 1)
c = Image.frombuffer('RGB', (W, H), grad.tobytes(), 'raw', 'RGB', 0, 1).convert('RGBA')

halo = Image.new('RGBA', (W, H), (0, 0, 0, 0))
ImageDraw.Draw(halo).ellipse((640, 40, 1200, 600), fill=(214, 226, 252, 255))
c.alpha_composite(halo)

for slug, hgt, x, y in [('bpc-157', 360, 650, 200), ('ghk-cu', 340, 1000, 210), ('glp-rt-10mg', 470, 790, 100)]:
    v = vial(slug, hgt)
    sh = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    ImageDraw.Draw(sh).ellipse((x + 20, y + hgt - 20, x + v.width - 10, y + hgt + 18), fill=(20, 30, 60, 60))
    c.alpha_composite(sh.filter(ImageFilter.GaussianBlur(14)))
    c.alpha_composite(v, (x, y))

d = ImageDraw.Draw(c)
d.text((66, 140), 'OMEN LABS', font=font(92, 1), fill=NAVY)
d.rectangle((72, 262, 142, 268), fill=BLUE)
d.text((70, 292), 'Research-grade', font=font(58, 9), fill=BLUE)
d.text((70, 356), 'peptides', font=font(58, 9), fill=BLUE)
d.text((72, 440), 'HPLC-tested, cold-chain shipped', font=font(32, 10), fill=SLATE)
d.text((72, 520), 'omenlabs.co', font=font(30, 1), fill=NAVY)

out = ROOT / 'public/og-image.png'
c.convert('RGB').save(out, optimize=True)
print(out.name, out.stat().st_size // 1024, 'KB')
