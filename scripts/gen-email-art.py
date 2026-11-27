"""Compose the vial-group images used in marketing emails.

Email clients can't overlap images with CSS (Outlook/Gmail strip positioning),
so the "2 vials", "3 vials" and "kit of 10" groupings are flattened into PNGs
here, from the background-removed cutouts in public/products/cutouts.

    python3 scripts/gen-email-art.py
Writes public/email/bf/*.png (transparent, 2x for retina).
"""
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parent.parent
CUT = ROOT / 'public/products/cutouts'
OUT = ROOT / 'public/email/bf'
OUT.mkdir(parents=True, exist_ok=True)


def neutral_glass(im):
    """Strip the blue cast the studio backdrop left in the glass and cap.

    Only light blue is touched: deep blue (KLOW / GHK-Cu powder) is the real
    product colour and stays. Done in HSV so labels and white powder keep
    their shading.
    """
    rgba = np.asarray(im).copy()
    hsv = np.asarray(im.convert('RGB').convert('HSV')).astype(np.float32)
    h, sat, v = hsv[..., 0], hsv[..., 1], hsv[..., 2]
    blue = (h > 130) & (h < 205)
    light = v > 120
    # fade out the effect as pixels get darker, so powder edges don't band
    k = np.clip((v - 120) / 60, 0, 1) * (blue & light)
    sat *= 1 - 0.92 * k
    out = Image.frombytes('HSV', im.size, np.stack([h, sat, v], -1).astype(np.uint8).tobytes()).convert('RGB')
    out = np.asarray(out)
    rgba[..., :3] = out
    return Image.fromarray(rgba, 'RGBA')


def vial(slug, h):
    im = neutral_glass(Image.open(CUT / f'{slug}.png').convert('RGBA'))
    bbox = im.getbbox()
    im = im.crop(bbox)
    w = round(im.width * h / im.height)
    return im.resize((w, h), Image.LANCZOS)


def shadow(canvas, x, y, w, h):
    """Soft floor shadow under a vial, so groups don't look pasted on."""
    sh = Image.new('RGBA', canvas.size, (0, 0, 0, 0))
    layer = Image.new('RGBA', (w, max(6, h // 14)), (10, 14, 26, 70))
    sh.paste(layer, (x, y))
    sh = sh.filter(ImageFilter.GaussianBlur(h // 28))
    canvas.alpha_composite(sh)


def row(slugs, h, step):
    """Vials left-to-right, each overlapping the previous by (1 - step)."""
    ims = [vial(s, h) for s in slugs]
    w0 = max(i.width for i in ims)
    pad = h // 10
    W = int(w0 * step * (len(ims) - 1) + w0) + pad * 2
    H = h + pad * 2
    c = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    for k, im in enumerate(ims):
        x = pad + int(w0 * step * k)
        shadow(c, x + im.width // 6, pad + h - h // 20, im.width * 2 // 3, h)
        c.alpha_composite(im, (x, pad))
    return c


def stack_rows(rows, gap):
    W = max(r.width for r in rows)
    H = sum(r.height for r in rows) - gap * (len(rows) - 1)
    c = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    y = 0
    for k, r in enumerate(rows):
        # back row slightly offset, like a box of vials seen from the front
        c.alpha_composite(r, ((W - r.width) // 2 + (0 if k == len(rows) - 1 else r.width // 40), y))
        y += r.height - gap
    return c


def save(im, name, width):
    h = round(im.height * width / im.width)
    im = im.resize((width, h), Image.LANCZOS)
    q = im.quantize(colors=256, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.FLOYDSTEINBERG)
    # Octree averages the empty background with faint shadow pixels into an
    # almost-but-not-quite transparent entry, which shows as a grey box on
    # white. Force the background's palette entry to fully transparent.
    pal = bytearray(q.palette.tobytes())
    i = q.getpixel((0, 0))
    if q.palette.mode == 'RGBA':
        pal[i * 4 + 3] = 0
        q.putpalette(pal, 'RGBA')
    q.save(OUT / f'{name}.png', optimize=True)
    print(f'{name}.png  {width}x{h}  {(OUT / f"{name}.png").stat().st_size // 1024} KB')


FEATURED = ['bpc-157', 'glp-rt-10mg', 'tirzepatide', 'ghk-cu', 'klow', 'tb-500']

# Hero: the featured lineup.
save(row(FEATURED, 520, 0.62), 'hero', 1080)

# Offer art.
save(row(['bpc-157', 'bpc-157'], 520, 0.62), 'bogo', 520)
kit = stack_rows([row(['bpc-157'] * 5, 420, 0.5), row(['tb-500'] * 5, 460, 0.5)], 160)
save(kit, 'kit', 560)

# Per-product tiles show the pair the BOGO deal gives you.
for s in FEATURED:
    save(row([s, s], 520, 0.62), f'pair-{s}', 400)


# ---- Header banner -------------------------------------------------------
# The headline lives in an image because Gmail's dark mode recolours HTML
# (it turned the navy top bar pale lavender) but leaves images untouched.
FONT = '/System/Library/Fonts/HelveticaNeue.ttc'
MONOF = '/System/Library/Fonts/Menlo.ttc'
def font(size, idx):
    return ImageFont.truetype(FONT, size, index=idx)

def gradient(W, H, top, bottom):
    a = np.linspace(0, 1, H)[:, None, None]
    g = (np.array(top) * (1 - a) + np.array(bottom) * a).astype(np.uint8)
    return Image.fromarray(np.repeat(g, W, 1), 'RGB').convert('RGBA')

def spaced(draw, xy, text, fnt, fill, tracking):
    x, y = xy
    for ch in text:
        draw.text((x, y), ch, font=fnt, fill=fill)
        x += draw.textlength(ch, font=fnt) + tracking
    return x

def banner():
    W, H = 1200, 1270
    c = gradient(W, H, (10, 14, 26), (20, 30, 62))
    # Glow behind the vials
    glow = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    ImageDraw.Draw(glow).ellipse((100, 760, 1100, 1270), fill=(60, 100, 255, 70))
    c.alpha_composite(glow.filter(ImageFilter.GaussianBlur(120)))
    # Soft colourful % glyphs, as on the site during the sale
    pct = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    pd = ImageDraw.Draw(pct)
    for x, y, sz, col in [(720, 170, 150, (91, 139, 247)), (930, 40, 170, (242, 122, 168)),
                          (1000, 420, 190, (245, 181, 74)), (760, 560, 120, (60, 196, 180)),
                          (580, 20, 100, (139, 123, 247)), (870, 300, 110, (139, 123, 247))]:
        pd.text((x, y), '%', font=font(sz, 9), fill=col + (60,))
    c.alpha_composite(pct)

    d = ImageDraw.Draw(c)
    # Brand line
    logo = Image.open(ROOT / 'public/favicon-512.png').convert('RGBA').resize((46, 46), Image.LANCZOS)
    white = Image.new('RGBA', logo.size, (255, 255, 255, 255)); white.putalpha(logo.getchannel('A'))
    c.alpha_composite(white, (80, 70))
    spaced(d, (142, 76), 'OMEN LABS', ImageFont.truetype(MONOF, 30), (255, 255, 255), 10)
    # Pill
    pill_f = ImageFont.truetype(MONOF, 24)
    d.rounded_rectangle((80, 168, 520, 218), 25, fill=(91, 139, 247, 255))
    spaced(d, (104, 178), 'WEEKEND SALE · NOV 27–29', pill_f, (255, 255, 255), 3)
    # Headline
    d.text((72, 220), 'BLACK', font=font(210, 9), fill=(255, 255, 255))
    d.text((72, 410), 'FRIDAY', font=font(210, 9), fill=(255, 255, 255))
    # Offers
    d.text((80, 640), 'Buy one, get one free', font=font(58, 1), fill=(255, 255, 255))
    d.text((80, 712), '+ 60% off 10-vial kits', font=font(44, 10), fill=(122, 162, 255))
    # Vials
    v = row(FEATURED, 520, 0.62)
    v = v.resize((1080, round(v.height * 1080 / v.width)), Image.LANCZOS)
    c.alpha_composite(v, ((W - v.width) // 2, H - v.height + 10))
    return c

b = banner().convert('RGB')
b = b.resize((1200, round(b.height)), Image.LANCZOS)
b.save(OUT / 'banner.jpg', quality=86, optimize=True, progressive=True)
print(f'banner.jpg  {b.size}  {(OUT / "banner.jpg").stat().st_size // 1024} KB')

# ---- Gmail / BIMI avatar ---------------------------------------------------
# Square, logo centred on brand navy. Upload as the profile photo of the
# Google account for the sending address (see README note in the reply).
def avatar():
    S = 1024
    c = gradient(S, S, (10, 14, 26), (22, 34, 72))
    logo = Image.open(ROOT / 'public/favicon-512.png').convert('RGBA').resize((560, 560), Image.LANCZOS)
    white = Image.new('RGBA', logo.size, (255, 255, 255, 255)); white.putalpha(logo.getchannel('A'))
    c.alpha_composite(white, ((S - 560) // 2, (S - 560) // 2))
    return c.convert('RGB')
BRAND = ROOT / 'brand'; BRAND.mkdir(exist_ok=True)
avatar().save(BRAND / 'omenlabs-avatar.png', optimize=True)
print('brand/omenlabs-avatar.png')
