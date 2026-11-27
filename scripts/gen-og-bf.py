"""Black Friday link-preview image (og:image) — what iMessage, Slack, X etc.
show when someone shares omenlabs.co during the sale. Mirrors the hero: light
background, soft colourful % glyphs behind the vials.

    python3 scripts/gen-og-bf.py   ->  public/og-image-bf.png (1200x630)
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
    # Same treatment as the email art: drop the studio's blue cast from the
    # glass, keep deep-blue powder (real product colour).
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


def glyph(c, x, y, size, a, b, alpha, rot):
    """A gradient-filled % like the hero's, rotated, at partial opacity."""
    f = font(size, 9)
    box = f.getbbox('%')
    gw, gh = box[2] + 20, box[3] + 20
    mask = Image.new('L', (gw, gh), 0)
    ImageDraw.Draw(mask).text((10, 10), '%', font=f, fill=255)
    t = np.linspace(0, 1, gw)[None, :, None]
    grad = (np.array(a) * (1 - t) + np.array(b) * t).repeat(gh, 0).astype(np.uint8)
    g = Image.frombuffer('RGB', (gw, gh), grad.tobytes(), 'raw', 'RGB', 0, 1).convert('RGBA')
    g.putalpha(mask.point(lambda p: p * alpha // 255))
    g = g.rotate(rot, resample=Image.BICUBIC, expand=True)
    c.alpha_composite(g, (x, y))


c = Image.new('RGBA', (W, H))
top, bottom = np.array((247, 249, 253)), np.array((228, 234, 248))
a = np.linspace(0, 1, H)[:, None, None]
grad = (top * (1 - a) + bottom * a).astype(np.uint8).repeat(W, 1)
c = Image.frombuffer('RGB', (W, H), grad.tobytes(), 'raw', 'RGB', 0, 1).convert('RGBA')

halo = Image.new('RGBA', (W, H), (0, 0, 0, 0))
ImageDraw.Draw(halo).ellipse((640, 40, 1200, 600), fill=(214, 226, 252, 255))
c.alpha_composite(halo)

# % field, hero palette (blue / violet / rose / teal / amber)
HUES = {'blue': ((91, 139, 247), (122, 162, 255)), 'violet': ((139, 123, 247), (177, 155, 255)),
        'rose': ((242, 122, 168), (255, 163, 194)), 'teal': ((60, 196, 180), (127, 224, 212)),
        'amber': ((245, 181, 74), (255, 210, 122))}
for x, y, size, hue, rot, alpha in [
    (600, 10, 120, 'violet', 12, 120), (1060, 0, 130, 'rose', -14, 130), (1080, 420, 150, 'amber', 16, 130),
    (610, 430, 110, 'teal', -10, 120), (860, 520, 90, 'blue', 8, 110), (520, 250, 70, 'rose', -18, 100),
    (1110, 230, 80, 'blue', 10, 110),
]:
    glyph(c, x, y, size, *HUES[hue], alpha, rot)

# Vials, as in the regular preview: two behind, GLP in front
for slug, hgt, x, y in [('bpc-157', 360, 650, 200), ('ghk-cu', 340, 1000, 210), ('glp-rt-10mg', 470, 790, 100)]:
    v = vial(slug, hgt)
    sh = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    ImageDraw.Draw(sh).ellipse((x + 20, y + hgt - 20, x + v.width - 10, y + hgt + 18), fill=(20, 30, 60, 60))
    c.alpha_composite(sh.filter(ImageFilter.GaussianBlur(14)))
    c.alpha_composite(v, (x, y))

d = ImageDraw.Draw(c)
# Sale tag
d.rounded_rectangle((70, 70, 446, 122), 26, fill=NAVY)
d.text((96, 82), 'BLACK FRIDAY · NOV 27–29', font=font(24, 1), fill=(255, 255, 255))
d.text((66, 140), 'OMEN LABS', font=font(92, 1), fill=NAVY)
d.rectangle((72, 262, 142, 268), fill=BLUE)
d.text((70, 292), 'Buy one,', font=font(58, 9), fill=BLUE)
d.text((70, 356), 'get one free', font=font(58, 9), fill=BLUE)
d.text((72, 440), '+ 60% off 10-vial kits', font=font(34, 10), fill=SLATE)
d.text((72, 520), 'omenlabs.co', font=font(30, 1), fill=NAVY)

out = ROOT / 'public/og-image-bf.png'
c.convert('RGB').save(out, optimize=True)
print(out.name, out.stat().st_size // 1024, 'KB')
