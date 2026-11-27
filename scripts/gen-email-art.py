"""Compose the vial-group images used in marketing emails.

Email clients can't overlap images with CSS (Outlook/Gmail strip positioning),
so the "2 vials", "3 vials" and "kit of 10" groupings are flattened into PNGs
here, from the background-removed cutouts in public/products/cutouts.

    python3 scripts/gen-email-art.py
Writes public/email/bf/*.png (transparent, 2x for retina).
"""
from pathlib import Path
from PIL import Image, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
CUT = ROOT / 'public/products/cutouts'
OUT = ROOT / 'public/email/bf'
OUT.mkdir(parents=True, exist_ok=True)


def vial(slug, h):
    im = Image.open(CUT / f'{slug}.png').convert('RGBA')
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
