// Paint a simple, already-laid-out DOM node (our vial labels) onto a canvas,
// using the positions the browser itself computed. Exists because html2canvas
// re-lays text out with its own baseline math and drew label text several px
// low (the dose sat below its box). Here every glyph is drawn at the exact box
// the browser gave it, so the PNG/PDF matches what's on screen.
//
// Supports what the labels use: background colours, borders with radius,
// inline SVG (the logo), and text (any font, letter-spacing, uppercase,
// wrapping). Not a general HTML renderer.
const transparent = (c) => !c || c === 'transparent' || /rgba\([^)]*,\s*0\)$/.test(c);

function roundRect(ctx, x, y, w, h, r) {
  const rr = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function svgToImage(svg, color) {
  const clone = svg.cloneNode(true);
  const r = svg.getBoundingClientRect();
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  clone.setAttribute('width', r.width);
  clone.setAttribute('height', r.height);
  clone.setAttribute('color', color); // resolves currentColor
  const src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(clone))}`;
  return new Promise((res, rej) => { const img = new Image(); img.onload = () => res(img); img.onerror = rej; img.src = src; });
}

// scale: draw at N× the on-screen size (sharp PNGs of small mm-sized labels).
// background: null keeps the canvas transparent (rounded corners stay clear).
export async function domToCanvas(root, width, height, { background = '#ffffff', scale = 1 } = {}) {
  await document.fonts?.ready;
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  const ctx = canvas.getContext('2d');
  if (background) { ctx.fillStyle = background; ctx.fillRect(0, 0, canvas.width, canvas.height); }
  ctx.scale(scale, scale);
  const R = root.getBoundingClientRect();
  const rel = (r) => ({ x: r.left - R.left, y: r.top - R.top, w: r.width, h: r.height });

  // Boxes and logos, in document order (parents under children).
  for (const el of [root, ...root.querySelectorAll('*')]) {
    const tag = el.tagName.toLowerCase();
    if (tag !== 'svg' && el.closest('svg')) continue;
    const cs = getComputedStyle(el);
    const b = rel(el.getBoundingClientRect());
    if (tag === 'svg') {
      try { ctx.drawImage(await svgToImage(el, cs.color), b.x, b.y, b.w, b.h); } catch {}
      continue;
    }
    const radius = parseFloat(cs.borderTopLeftRadius) || 0;
    if (!transparent(cs.backgroundColor)) {
      ctx.fillStyle = cs.backgroundColor;
      roundRect(ctx, b.x, b.y, b.w, b.h, radius);
      ctx.fill();
    }
    const bw = parseFloat(cs.borderTopWidth) || 0;
    if (bw > 0 && cs.borderTopStyle !== 'none' && !transparent(cs.borderTopColor)) {
      ctx.strokeStyle = cs.borderTopColor;
      ctx.lineWidth = bw;
      roundRect(ctx, b.x + bw / 2, b.y + bw / 2, b.w - bw, b.h - bw, Math.max(0, radius - bw / 2));
      ctx.stroke();
    }
  }

  // Text: each character at the box the browser laid it out in.
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const parent = node.parentElement;
    if (!parent || parent.closest('svg') || !node.data.trim()) continue;
    const cs = getComputedStyle(parent);
    ctx.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    ctx.fillStyle = cs.color;
    ctx.textBaseline = 'alphabetic';
    const upper = cs.textTransform === 'uppercase';
    for (let i = 0; i < node.data.length; i++) {
      const ch = upper ? node.data[i].toUpperCase() : node.data[i];
      if (!ch.trim()) continue;
      range.setStart(node, i);
      range.setEnd(node, i + 1);
      const rect = range.getClientRects()[0];
      if (!rect || !rect.width) continue;
      const m = ctx.measureText(ch);
      // A text range's box is the font's ascent + descent, so the baseline sits
      // one ascent below its top.
      const asc = m.fontBoundingBoxAscent ?? m.actualBoundingBoxAscent;
      const desc = m.fontBoundingBoxDescent ?? m.actualBoundingBoxDescent;
      const top = rect.top - R.top + (rect.height - (asc + desc)) / 2;
      ctx.fillText(ch, rect.left - R.left, top + asc);
    }
  }
  return canvas;
}
