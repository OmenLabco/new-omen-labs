// Affiliate program — signup, login, stats, and code validation.
//
// Environment:
//   DB             - D1 database binding
//   ADMIN_PASSWORD - signs sessions; pepper for legacy (pre-PBKDF2) hashes

import { getPromo, promoUsable } from './promos.js';
import { isNewCustomer } from './firstOrder.js';
import { sendEmail, renderPayoutRequestAlert } from './email.js';

// Where payout-request alerts go: the owner's own inbox.
const OWNER_ALERT_EMAIL = 'JacobBurlachenko@gmail.com';
import { hashPassword, checkPassword, decodeCredentials, issueUserSession, readUserSession, sessionMatches } from './auth.js';

export const NEW_CUSTOMER_DISCOUNT = 0.20;       // 20% off for first-time customers
export const RETURNING_CUSTOMER_DISCOUNT = 0.10; // 10% off for returning customers

// Commission tiers based on the affiliate's number of attributed sales.
// partner = an invited creator (set by the owner in Admin → Affiliates): they
// start at Gold's 10% from their first sale instead of working up from Silver.
export function commissionTier(salesCount = 0, partner = false) {
  if (salesCount >= 30) return { name: 'Platinum', rate: 0.15, min: 30 };
  if (salesCount >= 10 || partner) return { name: 'Gold', rate: 0.10, min: 10 };
  return { name: 'Silver', rate: 0.05, min: 0 };
}

export async function affiliateSalesCount(env, code) {
  if (!env.DB) return 0;
  const row = await env.DB.prepare('SELECT COUNT(*) AS n FROM orders WHERE affiliate_code = ?').bind(code).first();
  return row ? Number(row.n) : 0;
}

export { isNewCustomer };

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });

const normCode = (c = '') => String(c).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 20);

// Supported affiliate payout methods (owner sends the money manually).
export const PAYOUT_METHODS = {
  cashapp: 'CashApp',
  paypal: 'PayPal',
  zelle: 'Zelle',
  crypto: 'Crypto (USDT · Solana)',
};

// Lazy schema: add the newer affiliate columns + the payouts table. Cached per
// isolate so we don't run ALTER on every request.
let affSchemaReady = false;
export async function ensureAffiliateSchema(env) {
  if (affSchemaReady || !env.DB) return;
  for (const col of ['marketing_opt_in INTEGER DEFAULT 0', 'payout_method TEXT', 'payout_handle TEXT', 'partner INTEGER DEFAULT 0']) {
    try { await env.DB.prepare(`ALTER TABLE affiliates ADD COLUMN ${col}`).run(); } catch {}
  }
  await env.DB.prepare(
    'CREATE TABLE IF NOT EXISTS payouts (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT, email TEXT, amount REAL, method TEXT, handle TEXT, status TEXT, created_date TEXT, paid_date TEXT, receipt_no TEXT)'
  ).run();
  try { await env.DB.prepare('ALTER TABLE payouts ADD COLUMN receipt_no TEXT').run(); } catch {}
  affSchemaReady = true;
}

// Commission owed vs already paid/requested, for one affiliate code.
async function payoutSummary(env, code, totalCommission) {
  await ensureAffiliateSchema(env);
  const { results } = await env.DB.prepare(
    'SELECT id, amount, method, handle, status, created_date, paid_date, receipt_no FROM payouts WHERE code = ? ORDER BY id DESC'
  ).bind(code).all();
  const payouts = results || [];
  const paid = payouts.filter((p) => p.status === 'paid').reduce((s, p) => s + Number(p.amount || 0), 0);
  const pending = payouts.filter((p) => p.status === 'requested').reduce((s, p) => s + Number(p.amount || 0), 0);
  const available = Math.max(0, +(totalCommission - paid - pending).toFixed(2));
  return { available, paid: +paid.toFixed(2), pending: +pending.toFixed(2), payouts };
}

export async function getAffiliateByCode(env, code) {
  if (!env.DB || !code) return null;
  return env.DB.prepare('SELECT * FROM affiliates WHERE code = ?').bind(normCode(code)).first();
}

export async function getAffiliateByEmail(env, email) {
  if (!env.DB || !email) return null;
  return env.DB.prepare('SELECT * FROM affiliates WHERE LOWER(email) = ?').bind(email.toLowerCase()).first();
}

export const normalizeCode = normCode;

// Resolves the bearer to { aff, hash } — `hash` is the stored hash that vouched
// for the caller (the affiliate row's own, or the linked customer account's,
// since one website login works for both).
async function resolveAffiliate(request, env) {
  const token = (request.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
  if (!token) return null;
  const cust = (email) => env.DB.prepare('SELECT password_hash FROM customers WHERE LOWER(email) = ?').bind(email).first();

  const session = await readUserSession(env, token);
  if (session) {
    const aff = await getAffiliateByEmail(env, session.email);
    if (!aff) return null;
    if (sessionMatches(session, aff.password_hash)) return { aff, hash: aff.password_hash };
    const c = await cust(session.email);
    return c && sessionMatches(session, c.password_hash) ? { aff, hash: c.password_hash } : null;
  }

  const creds = decodeCredentials(token);
  if (!creds) return null;
  const aff = await getAffiliateByEmail(env, creds.email);
  if (!aff) return null;
  for (const [table, row] of [['affiliates', aff], ['customers', await cust(creds.email)]]) {
    if (!row) continue;
    const { ok, upgrade } = await checkPassword(creds.password, creds.email, row.password_hash, env);
    if (!ok) continue;
    let hash = row.password_hash;
    if (upgrade) {
      hash = await hashPassword(creds.password);
      // `table` is one of two literals above, never user input.
      await env.DB.prepare(`UPDATE ${table} SET password_hash = ? WHERE LOWER(email) = ?`).bind(hash, creds.email).run();
    }
    return { aff, hash, legacy: true };
  }
  return null;
}

async function authedAffiliate(request, env) {
  return (await resolveAffiliate(request, env))?.aff || null;
}

// POST /api/affiliate/login
export async function loginAffiliate(request, env) {
  if (!env.DB) return json({ error: 'Service unavailable.' }, 500);
  const r = await resolveAffiliate(request, env);
  if (!r) return json({ error: 'Incorrect email or password.' }, 401);
  return json({ ok: true, name: r.aff.name, code: r.aff.code, token: await issueUserSession(env, r.aff.email, r.hash) });
}

// GET /api/affiliate/stats  (auth required)
export async function affiliateStats(request, env) {
  if (!env.DB) return json({ error: 'Service unavailable.' }, 500);
  const aff = await authedAffiliate(request, env);
  if (!aff) return json({ error: 'Unauthorized' }, 401);

  const { results } = await env.DB.prepare(
    'SELECT order_number, subtotal, total, commission, status, created_date FROM orders WHERE affiliate_code = ? ORDER BY id DESC'
  ).bind(aff.code).all();

  const orders = results || [];
  // Commission is earned on each order's subtotal (the sale value before the
  // customer's code discount), so "total sales" tracks that same base — then
  // total sales × tier rate == commission, exactly.
  const totalSales = orders.reduce((s, o) => s + Number(o.subtotal != null ? o.subtotal : (o.total || 0)), 0);
  const totalCommission = orders.reduce((s, o) => s + Number(o.commission || 0), 0);

  const tier = commissionTier(orders.length, !!aff.partner);
  const nextTier = tier.name === 'Silver' ? { name: 'Gold', at: 10 } : tier.name === 'Gold' ? { name: 'Platinum', at: 30 } : null;

  const ps = await payoutSummary(env, aff.code, totalCommission);

  return json({
    affiliate: { name: aff.name, code: aff.code, email: aff.email },
    stats: { orders: orders.length, totalSales, totalCommission },
    tier: { name: tier.name, rate: Math.round(tier.rate * 100) },
    nextTier: nextTier ? { name: nextTier.name, salesNeeded: Math.max(0, nextTier.at - orders.length) } : null,
    recent: orders.slice(0, 50),
    payout: {
      available: ps.available,
      paid: ps.paid,
      pending: ps.pending,
      method: aff.payout_method || null,
      handle: aff.payout_handle || null,
      methods: PAYOUT_METHODS,
      history: ps.payouts.slice(0, 20),
    },
    marketingOptIn: !!aff.marketing_opt_in,
  });
}

// POST /api/affiliate/payout — affiliate requests a payout of available commission.
// The owner pays manually and marks it paid in admin; we only track the request.
export async function requestPayout(request, env) {
  if (!env.DB) return json({ error: 'Service unavailable.' }, 500);
  const aff = await authedAffiliate(request, env);
  if (!aff) return json({ error: 'Unauthorized' }, 401);
  let b; try { b = await request.json(); } catch { return json({ error: 'Invalid request.' }, 400); }

  const method = String(b.method || '').toLowerCase();
  const handle = String(b.handle || '').trim().slice(0, 120);
  if (!PAYOUT_METHODS[method]) return json({ error: 'Choose a valid payout method.' }, 400);
  if (!handle) return json({ error: 'Enter your payout details (handle, email, or address).' }, 400);

  const totalCommission = await env.DB.prepare('SELECT COALESCE(SUM(commission),0) AS c FROM orders WHERE affiliate_code = ?').bind(aff.code).first();
  const ps = await payoutSummary(env, aff.code, Number(totalCommission?.c || 0));
  if (ps.available <= 0) return json({ error: 'No commission available to pay out yet.' }, 400);

  let amount = b.amount != null ? Number(b.amount) : ps.available;
  if (!Number.isFinite(amount) || amount <= 0) return json({ error: 'Enter a valid amount.' }, 400);
  amount = +amount.toFixed(2);
  // Never allow requesting more than what's actually available to withdraw.
  if (amount > ps.available + 0.001) return json({ error: `You can withdraw at most $${ps.available.toFixed(2)}.` }, 400);

  const now = new Date().toISOString();
  await env.DB.prepare(
    'INSERT INTO payouts (code, email, amount, method, handle, status, created_date) VALUES (?,?,?,?,?,?,?)'
  ).bind(aff.code, aff.email.toLowerCase(), amount, method, handle, 'requested', now).run();
  // Remember these details as the affiliate's default for next time.
  await env.DB.prepare('UPDATE affiliates SET payout_method = ?, payout_handle = ? WHERE code = ?').bind(method, handle, aff.code).run();

  // Tell the owner. The request is already saved and shows in Admin, so a
  // failed email must not fail the affiliate's request.
  try {
    await sendEmail(env, {
      to: OWNER_ALERT_EMAIL,
      subject: `Payout request: $${amount.toFixed(2)} to ${aff.code} via ${PAYOUT_METHODS[method]}`,
      html: renderPayoutRequestAlert({ name: aff.name, email: aff.email, code: aff.code, amount, methodLabel: PAYOUT_METHODS[method], handle, available: ps.available }),
      replyTo: aff.email,
    });
  } catch {}

  return json({ ok: true, amount, method, handle });
}

// POST /api/affiliate/validate {code, email, phone, address, zip}  (public — checkout)
// GET ?code=&email= still works for old cached pages. Contact details go in the
// body, not the URL, so they don't land in logs.
export async function validateCode(request, env) {
  let p = {};
  if (request.method === 'POST') { try { p = await request.json(); } catch {} }
  else { const u = new URL(request.url); p = { code: u.searchParams.get('code'), email: u.searchParams.get('email') }; }
  const code = normCode(p.code || '');
  const email = String(p.email || '').trim();
  const who = { email, phone: p.phone, address: p.address, zip: p.zip };
  const known = !!(email || p.phone || (p.address && p.zip));
  const aff = await getAffiliateByCode(env, code);
  if (!aff) {
    // Not an affiliate code — check flat promo codes (WELCOME10, admin-created…).
    const promo = await getPromo(env, code);
    if (promo && promoUsable(promo)) {
      const isNew = known ? await isNewCustomer(env, who) : true;
      if (promo.firstOrderOnly && !isNew) return json({ valid: false, reason: 'first_order_only' });
      return json({ valid: true, code: promo.code, discountPct: promo.pct, promo: true });
    }
    return json({ valid: false });
  }
  // With contact details, return the exact rate; otherwise assume new (20%).
  // Checkout re-asks as the details are filled in, and the order is priced by
  // the same check server-side regardless.
  const isNew = known ? await isNewCustomer(env, who) : true;
  const rate = isNew ? NEW_CUSTOMER_DISCOUNT : RETURNING_CUSTOMER_DISCOUNT;
  return json({ valid: true, code: aff.code, newCustomer: isNew, discountPct: Math.round(rate * 100) });
}
