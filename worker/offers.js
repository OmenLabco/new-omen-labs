// Custom offers: a private checkout link with a fixed bundle at a fixed, all-in
// price (free shipping, no other discounts on top). Kept server-side only so the
// list of offers never ships in the public JS bundle; the link's ID is the key.
//
// Link: https://omenlabs.co/checkout?offer=<id>
// The order is priced by processOrder from this table, never from the browser.
// "Used" = an order already placed with the offer that isn't cancelled/failed,
// so a single-use link is reserved as soon as its order is created; cancelling
// that order in Admin frees the link again.
import { ALL_PRODUCTS } from '../src/data/products.js';
import { priceFor } from './prices.js';

export const OFFERS = {
  // 2× GLP-3 RT 30mg + 1× NAD+ 500mg for $130 total, one order, until Dec 7.
  '47nvjsz5t6tj': {
    label: 'Custom bundle',
    items: [
      { product_id: '69f9871d9cc1fe91aec19c8f_30mg', quantity: 2 },
      { product_id: 'nad_500mg', quantity: 1 },
    ],
    total: 130,
    maxUses: 1,
    expires: Date.parse('2026-12-07T08:00:00Z'),
  },
};

const NAME = {};
for (const p of ALL_PRODUCTS) for (const v of p.variants || []) NAME[`${p.id}_${v.dose}`] = { name: `${p.name} ${v.dose}`, image: v.image || p.image };

const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
const tag = (id) => `[offer:${id}]`;
const cleanId = (id) => String(id || '').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 32);

async function usesOf(env, id) {
  if (!env.DB) return 0;
  const row = await env.DB.prepare(
    "SELECT COUNT(*) AS n FROM orders WHERE notes LIKE ? AND COALESCE(status, '') NOT IN ('cancelled', 'canceled', 'failed', 'refunded')"
  ).bind(`%${tag(id)}%`).first();
  return Number(row?.n || 0);
}

// Returns { offer } or { error } with a sentence the buyer can act on.
export async function loadOffer(env, rawId) {
  const id = cleanId(rawId);
  const o = OFFERS[id];
  if (!o) return { error: 'This offer link isn’t valid. Check the link you were sent, or message us.' };
  if (Date.now() > o.expires) return { error: 'This offer link has expired. Message us and we’ll send a new one.' };
  if (o.maxUses && (await usesOf(env, id)) >= o.maxUses) return { error: 'This offer link has already been used. Message us if you need another.' };
  for (const it of o.items) if (!priceFor(it.product_id)) return { error: 'An item in this offer is no longer available. Message us and we’ll sort it out.' };
  return { offer: { id, ...o, items: o.items.map((it) => ({ ...it, product_name: NAME[it.product_id]?.name || it.product_id })) } };
}

export const offerTag = tag;

// GET /api/offer?id=  (public) — what the checkout page shows. No per-item prices.
export async function getOffer(request, env) {
  const r = await loadOffer(env, new URL(request.url).searchParams.get('id'));
  if (r.error) return json({ valid: false, error: r.error }, 410);
  const o = r.offer;
  return json({
    valid: true,
    id: o.id,
    label: o.label,
    total: o.total,
    expires: o.expires,
    items: o.items.map((it) => ({
      id: `offer_${it.product_id}`,
      product_id: it.product_id,
      product_name: NAME[it.product_id]?.name || it.product_id,
      image: NAME[it.product_id]?.image || null,
      quantity: it.quantity,
    })),
  });
}
