// Transparent-background vial cutouts, keyed by the regular product render.
// Used where vials are drawn side by side (product "stock up" cards, the kit
// row, marketing email). Anything not listed falls back to the normal render.
// Made with Higgsfield background removal from the renders in /products.
export const CUTOUTS = {
  '/products/bpc-157.jpg': '/products/cutouts/bpc-157.png',
  '/products/glp-rt-10mg.jpg': '/products/cutouts/glp-rt-10mg.png',
  '/products/glp-rt-20mg.jpg': '/products/cutouts/glp-rt-20mg.png',
  '/products/glp-rt-30mg.jpg': '/products/cutouts/glp-rt-30mg.png',
  '/products/tirzepatide.png': '/products/cutouts/tirzepatide.png',
  '/products/ghk-cu.jpg': '/products/cutouts/ghk-cu.png',
  '/products/semax.jpg': '/products/cutouts/semax.png',
  '/products/klow.jpg': '/products/cutouts/klow.png',
  '/products/nad.jpg': '/products/cutouts/nad.png',
  '/products/mots-c.png': '/products/cutouts/mots-c.png',
  '/products/tb-500.jpg': '/products/cutouts/tb-500.png',
  '/products/cjc-ipamorelin.png': '/products/cutouts/cjc-ipamorelin.png',
  '/products/igf1-lr3.png': '/products/cutouts/igf1-lr3.png',
  '/products/bacteriostatic-water.png': '/products/cutouts/bacteriostatic-water.png',
};

export const cutoutFor = (image) => (image && CUTOUTS[image]) || null;

// Same cutouts with the blue studio cast removed (scripts/gen-neutral-cutouts.py).
// Used only by the product page deal cards + kit row.
export const neutralCutoutFor = (image) => {
  const cut = cutoutFor(image);
  return cut ? cut.replace('/cutouts/', '/cutouts-neutral/') : null;
};
