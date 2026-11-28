# Instagram "floating vials" frame, 1080x1350: vials scattered at random tilts
# and depths around a centred logo, on a pale white/blue field. Far vials are
# smaller and blurred, near ones larger and sharp; no ground shadows (they read
# as weightless). Uses the neutral-glass cutouts so no blue tint in the glass.
#   python3 scripts/gen-ig-float.py   ->  marketing/ig-float-frame.png
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter, ImageFont
import numpy as np

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'marketing'
OUT.mkdir(exist_ok=True)
W, H = 1080, 1350
NAVY = (14, 22, 48)

y, x = np.mgrid[0:H, 0:W].astype(np.float32)
r = np.hypot((x - W / 2) / W, (y - H * 0.48) / H)
t = np.clip(r * 1.25, 0, 1)[..., None] ** 1.4
centre = np.array([252, 253, 255], np.float32)
edge = np.array([222, 232, 250], np.float32)
bg = Image.fromarray((centre * (1 - t) + edge * t).astype(np.uint8)).convert('RGBA')

def vial(slug, h, angle, blur):
    im = Image.open(ROOT / f'public/products/cutouts-neutral/{slug}.png').convert('RGBA')
    im = im.crop(im.getbbox())
    im = im.resize((round(im.width * h / im.height), h), Image.LANCZOS)
    im = im.rotate(angle, resample=Image.BICUBIC, expand=True)
    if blur:
        im = im.filter(ImageFilter.GaussianBlur(blur))
    return im

def place(canvas, slug, h, cx, cy, angle, blur=0):
    v = vial(slug, h, angle, blur)
    # Soft contact-free shadow: a blurred, faint copy offset down-right, the way
    # a floating product casts onto a backdrop behind it.
    a = v.getchannel('A').point(lambda p: p * 0.16)
    sh = Image.new('RGBA', v.size, (20, 40, 100, 0)); sh.putalpha(a)
    pad = 40
    shc = Image.new('RGBA', (v.width + pad * 2, v.height + pad * 2), (0, 0, 0, 0))
    shc.alpha_composite(sh, (pad, pad))
    shc = shc.filter(ImageFilter.GaussianBlur(18 + blur))
    off = int(h * 0.06)
    comp(canvas, shc, cx - v.width / 2 - pad + off, cy - v.height / 2 - pad + off * 1.6)
    comp(canvas, v, cx - v.width / 2, cy - v.height / 2)

def comp(canvas, im, x, y):
    # alpha_composite refuses negative offsets; paste onto a layer allows the
    # vial to run off the edge of the frame.
    layer = Image.new('RGBA', canvas.size, (0, 0, 0, 0))
    layer.paste(im, (int(x), int(y)), im)
    canvas.alpha_composite(layer)

# (slug, height, cx, cy, angle, blur) — far layer first, near layer last.
FAR = [
    ('semax', 170, 860, 170, -28, 3),
    ('mots-c', 160, 150, 300, 22, 3),
    ('klow', 150, 980, 640, 35, 4),
    ('nad', 165, 90, 760, -18, 3),
    ('cjc-ipamorelin', 150, 560, 1290, 14, 4),
]
NEAR = [
    ('bpc-157', 360, 255, 1035, -16, 0),
    ('glp-rt-10mg', 330, 840, 1000, 18, 0),
    ('tirzepatide', 300, 330, 120, 24, 0),
    ('ghk-cu', 270, 1010, 330, -32, 0),
    ('tb-500', 240, -10, 520, 30, 0),
    ('bacteriostatic-water', 230, 1060, 1260, -24, 0),
]
far = Image.new('RGBA', (W, H), (0, 0, 0, 0))
for v in FAR:
    place(far, *v)
bg = Image.alpha_composite(bg, far)

# Centre lockup: logo, wordmark, one quiet line.
draw = ImageDraw.Draw(bg)
logo = Image.open(ROOT / 'public/favicon-512.png').convert('RGBA').resize((132, 132), Image.LANCZOS)
ink = Image.new('RGBA', logo.size, NAVY + (255,)); ink.putalpha(logo.getchannel('A'))
bg.alpha_composite(ink, ((W - 132) // 2, 470))
fnt = ImageFont.truetype('/System/Library/Fonts/HelveticaNeue.ttc', 112, index=1)
text, track = 'OMEN LABS', 8
ws = [draw.textlength(c, font=fnt) for c in text]
cx = (W - (sum(ws) + track * (len(text) - 1))) / 2
for c, w in zip(text, ws):
    draw.text((cx, 690), c, font=fnt, fill=NAVY, anchor='lm'); cx += w + track
sub = ImageFont.truetype('/System/Library/Fonts/Menlo.ttc', 24)
draw.text((W / 2, 785), 'RESEARCH PEPTIDES  ·  OMENLABS.CO', font=sub, fill=(96, 110, 146), anchor='mm')

near = Image.new('RGBA', (W, H), (0, 0, 0, 0))
for v in NEAR:
    place(near, *v)
bg = Image.alpha_composite(bg, near)

bg.convert('RGB').save(OUT / 'ig-float-frame.png', optimize=True)
print(OUT / 'ig-float-frame.png')
