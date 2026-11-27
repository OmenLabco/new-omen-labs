// Black Friday weekend 2026 — shared by the checkout page AND the worker, so the
// total the buyer sees is exactly the total the server charges (card payments
// are refused on any mismatch). All math is in integer cents for that reason.
//
// Deals (peptides only — lab supplies like bacteriostatic water are excluded):
//   KIT   10 vials of one vial, or 5 + 5 of two vials → 60% off those 10.
//   BOGO  two identical vials → the second is free;
//         otherwise each paid vial unlocks one other vial at 50% off.
// Applied automatically, best-first (kits, then identical pairs, then 50% pairs).
// When any of it applies, promo/affiliate codes, bundle deals and quantity
// discounts do not; crypto 10% and reward points still layer on top.
import { ALL_PRODUCTS } from './products.js';

// Fri Nov 27 12:00am PT → Sun Nov 29 11:59:59pm PT (PST = UTC−8).
export const BF_START = Date.parse('2026-11-27T08:00:00Z');
export const BF_END = Date.parse('2026-11-30T08:00:00Z');
export const KIT_SIZE = 10;
export const KIT_PCT = 60;

export const isBlackFriday = (now = Date.now()) => now >= BF_START && now < BF_END;

const ELIGIBLE = new Set(
  ALL_PRODUCTS
    .filter((p) => p.category !== 'Lab Supplies' && p.slug !== 'test-item')
    .flatMap((p) => (p.variants || []).map((v) => `${p.id}_${v.dose}`)),
);
export const isBlackFridayEligible = (sku) => ELIGIBLE.has(sku);

const NONE = { discount: 0, kits: 0, freeVials: 0, halfOffVials: 0 };

// lines: [{ product_id, quantity, price }] where price is the BASE catalog unit
// price (no quantity-tier discount). Returns dollars, rounded to the cent.
export function computeBlackFriday(lines, now = Date.now()) {
  if (!isBlackFriday(now) || !Array.isArray(lines)) return NONE;
  const pool = new Map(); // sku → { qty, cents }
  for (const l of lines) {
    const sku = l && l.product_id;
    const qty = Math.floor(Number(l && l.quantity));
    const cents = Math.round(Number(l && l.price) * 100);
    if (!isBlackFridayEligible(sku) || !(qty > 0) || !(cents > 0)) continue;
    const cur = pool.get(sku);
    pool.set(sku, { qty: (cur ? cur.qty : 0) + qty, cents });
  }

  let off = 0;
  let kits = 0, freeVials = 0, halfOffVials = 0;

  // 1) Kits of 10 identical vials (60% off = 6 of every 10 cents).
  for (const p of pool.values()) {
    while (p.qty >= KIT_SIZE) { off += 6 * p.cents; p.qty -= KIT_SIZE; kits++; }
  }
  // 2) Kits of 5 + 5, pairing the two most expensive vials that have 5 left.
  for (;;) {
    const fives = [...pool.values()].filter((p) => p.qty >= 5).sort((a, b) => b.cents - a.cents);
    if (fives.length < 2) break;
    const [a, b] = fives;
    off += 3 * (a.cents + b.cents); // 60% of 5a + 5b
    a.qty -= 5; b.qty -= 5; kits++;
  }
  // 3) BOGO on identical pairs — the second vial is free.
  for (const p of pool.values()) {
    const pairs = Math.floor(p.qty / 2);
    off += pairs * p.cents; freeVials += pairs; p.qty -= pairs * 2;
  }
  // 4) Leftover single vials: pair them high-to-low; the cheaper of each pair is 50% off.
  const singles = [...pool.values()].filter((p) => p.qty > 0).map((p) => p.cents).sort((a, b) => b - a);
  for (let i = 0; i + 1 < singles.length; i += 2) { off += Math.round(singles[i + 1] / 2); halfOffVials++; }

  return { discount: off / 100, kits, freeVials, halfOffVials };
}
