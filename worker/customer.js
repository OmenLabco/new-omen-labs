// Customer accounts + points/rewards + spend-based membership tiers.
//
// Environment: DB (D1), ADMIN_PASSWORD (signs sessions; pepper for legacy hashes)

import { safeEqual } from './security.js';
import { sendEmail, renderVerifyCode } from './email.js';
import {
  hashPassword, checkPassword, pepperedHash, decodeCredentials,
  issueUserSession, readUserSession, sessionMatches,
} from './auth.js';

export const POINTS_PER_DOLLAR = 1;
export const POINTS_REDEEM_VALUE = 0.05; // $ per point → 100 pts = $5
export const REDEEM_STEP = 100;          // redeem in increments of 100 pts

// Paid membership (Omen VIP). Perks apply only to active paid members.
export const VIP_MULTIPLIER = 2; // 2× points for members

export function membershipStatus(customer) {
  const active = !!customer && customer.membership === 'vip' &&
    (!customer.membership_expires || new Date(customer.membership_expires).getTime() > Date.now());
  return {
    active,
    name: active ? 'Omen VIP' : 'Member',
    multiplier: active ? VIP_MULTIPLIER : 1,
    freeShipping: active,
  };
}

import { getAffiliateByEmail, commissionTier, normalizeCode, ensureAffiliateSchema } from './affiliate.js';

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });

// Affiliate enrollment + stats for a given email (links customer ↔ affiliate)
async function affiliateInfoForEmail(env, email) {
  const aff = await getAffiliateByEmail(env, email);
  if (!aff) return { enrolled: false };
  const { results } = await env.DB.prepare(
    'SELECT order_number, subtotal, total, commission, status, created_date FROM orders WHERE affiliate_code = ? ORDER BY id DESC'
  ).bind(aff.code).all();
  const orders = results || [];
  // Sales tracked on the commission base (subtotal) so it reconciles with commission.
  const totalSales = orders.reduce((s, o) => s + Number(o.subtotal != null ? o.subtotal : (o.total || 0)), 0);
  const totalCommission = orders.reduce((s, o) => s + Number(o.commission || 0), 0);
  const tier = commissionTier(orders.length, !!aff.partner);
  const next = tier.name === 'Silver' ? { name: 'Gold', at: 10 } : tier.name === 'Gold' ? { name: 'Platinum', at: 30 } : null;
  return {
    enrolled: true,
    code: aff.code,
    stats: { orders: orders.length, totalSales, totalCommission },
    tier: { name: tier.name, rate: Math.round(tier.rate * 100) },
    nextTier: next ? { name: next.name, salesNeeded: Math.max(0, next.at - orders.length) } : null,
    recent: orders.slice(0, 50),
  };
}

// 6-digit email codes only (short-lived, attempt-capped). Passwords use PBKDF2.
const hashCode = (code, email, env) => pepperedHash(code, email, env);

// ---- Email verification (first-time sign-in security code) ----
let verifyColsReady = false;
async function ensureVerifyCols(env) {
  if (verifyColsReady || !env.DB) return;
  // DEFAULT 1 grandfathers existing accounts as already-verified (they aren't locked out);
  // new signups are inserted with verified = 0 explicitly.
  for (const c of ['verified INTEGER DEFAULT 1', 'verify_code TEXT', 'verify_expires INTEGER', 'verify_attempts INTEGER DEFAULT 0']) {
    try { await env.DB.prepare(`ALTER TABLE customers ADD COLUMN ${c}`).run(); } catch {}
  }
  verifyColsReady = true;
}

function genCode() {
  const n = new Uint32Array(1);
  crypto.getRandomValues(n);
  return String(100000 + (n[0] % 900000)); // 6 digits
}

// Generate + store a fresh (hashed) code, return the plaintext to email.
async function issueCode(env, email) {
  const code = genCode();
  const hash = await hashCode(code, email, env);
  const expires = Date.now() + 15 * 60 * 1000; // 15 min
  await env.DB.prepare('UPDATE customers SET verify_code = ?, verify_expires = ?, verify_attempts = 0 WHERE LOWER(email) = ?')
    .bind(hash, expires, email.toLowerCase()).run();
  return code;
}

async function emailCode(env, email, name, code) {
  if (!env.RESEND_API_KEY) return;
  try {
    await sendEmail(env, { to: email, subject: `Your Omen Labs verification code: ${code}`, html: renderVerifyCode({ name, code }) });
  } catch {}
}

export async function getCustomerByEmail(env, email) {
  if (!env.DB || !email) return null;
  return env.DB.prepare('SELECT * FROM customers WHERE LOWER(email) = ?').bind(email.toLowerCase()).first();
}

// Accepts a signed session token (normal case) or, for sign-in and for browsers
// still holding the old format, base64(email:password). A legacy credential that
// checks out has its hash upgraded to PBKDF2 and is flagged `_legacy` so the
// caller can hand back a real session token.
export async function customerFromToken(env, token) {
  if (!token) return null;
  const session = await readUserSession(env, token);
  if (session) {
    const cust = await getCustomerByEmail(env, session.email);
    return cust && sessionMatches(session, cust.password_hash) ? cust : null;
  }
  const creds = decodeCredentials(token);
  if (!creds) return null;
  const cust = await getCustomerByEmail(env, creds.email);
  if (!cust) return null;
  const { ok, upgrade } = await checkPassword(creds.password, creds.email, cust.password_hash, env);
  if (!ok) return null;
  if (upgrade) {
    const fresh = await hashPassword(creds.password);
    await env.DB.prepare('UPDATE customers SET password_hash = ? WHERE id = ?').bind(fresh, cust.id).run();
    cust.password_hash = fresh;
  }
  cust._legacy = true;
  return cust;
}

export const customerSession = (env, cust) => issueUserSession(env, cust.email, cust.password_hash);

async function authedCustomer(request, env) {
  const header = request.headers.get('Authorization') || '';
  return customerFromToken(env, header.replace(/^Bearer\s+/i, ''));
}

function publicStats(cust) {
  const m = membershipStatus(cust);
  return {
    name: cust.name,
    email: cust.email,
    points: cust.points || 0,
    pointsValue: +(((cust.points || 0) * POINTS_REDEEM_VALUE)).toFixed(2),
    lifetimeSpend: +(cust.lifetime_spend || 0).toFixed(2),
    membership: { active: m.active, name: m.name, multiplier: m.multiplier, freeShipping: m.freeShipping },
  };
}

export async function signupCustomer(request, env) {
  if (!env.DB) return json({ error: 'Service unavailable.' }, 500);
  let b; try { b = await request.json(); } catch { return json({ error: 'Invalid request.' }, 400); }
  const name = (b.name || '').trim();
  const email = (b.email || '').trim().toLowerCase();
  const password = b.password || '';
  const research_field = (b.research_field || '').trim();
  if (!name || !email || !password) return json({ error: 'All fields are required.' }, 400);
  if (!research_field) return json({ error: 'Please select your research field.' }, 400);
  if (password.length < 6) return json({ error: 'Password must be at least 6 characters.' }, 400);

  const exists = await getCustomerByEmail(env, email);
  if (exists) return json({ error: 'An account with that email already exists.' }, 409);

  // Ensure the research_field column exists (lazy migration for existing DBs)
  try { await env.DB.prepare('ALTER TABLE customers ADD COLUMN research_field TEXT').run(); } catch {}
  await ensureVerifyCols(env);

  const password_hash = await hashPassword(password);
  // Credit lifetime spend + points from any prior guest orders with this email
  let priorSpend = 0;
  const agg = await env.DB.prepare('SELECT COALESCE(SUM(total),0) AS s FROM orders WHERE LOWER(customer_email) = ?').bind(email).first();
  if (agg) priorSpend = Number(agg.s) || 0;
  const startPoints = Math.floor(priorSpend * POINTS_PER_DOLLAR);

  // New accounts start UNVERIFIED — a code is emailed and required for first sign-in.
  await env.DB.prepare(
    'INSERT INTO customers (email, name, password_hash, points, lifetime_spend, created_date, research_field, verified) VALUES (?,?,?,?,?,?,?,0)'
  ).bind(email, name, password_hash, startPoints, priorSpend, new Date().toISOString(), research_field).run();

  const code = await issueCode(env, email);
  await emailCode(env, email, name, code);
  return json({ ok: true, verify: true, email });
}

export async function loginCustomer(request, env) {
  if (!env.DB) return json({ error: 'Service unavailable.' }, 500);
  const cust = await authedCustomer(request, env);
  if (!cust) return json({ error: 'Incorrect email or password.' }, 401);
  await ensureVerifyCols(env);
  // Block sign-in until the emailed code has been entered (legacy accounts are grandfathered as verified = 1).
  if (cust.verified === 0) {
    const code = await issueCode(env, cust.email);
    await emailCode(env, cust.email, cust.name, code);
    return json({ error: 'Please verify your email — we just sent you a 6-digit code.', unverified: true, email: cust.email }, 403);
  }
  return json({ ok: true, ...publicStats(cust), token: await customerSession(env, cust) });
}

// POST /api/customer/verify — { email, code } → verifies the account (first-time sign-in).
export async function verifyCustomer(request, env) {
  if (!env.DB) return json({ error: 'Service unavailable.' }, 500);
  let b; try { b = await request.json(); } catch { return json({ error: 'Invalid request.' }, 400); }
  const email = (b.email || '').trim().toLowerCase();
  const code = String(b.code || '').trim();
  if (!email || !code) return json({ error: 'Email and code are required.' }, 400);
  await ensureVerifyCols(env);
  const cust = await getCustomerByEmail(env, email);
  if (!cust) return json({ error: 'No account found for that email.' }, 404);
  if (cust.verified !== 0) return json({ ok: true, already: true, ...publicStats(cust) });
  if (!cust.verify_code || !cust.verify_expires || Date.now() > Number(cust.verify_expires)) {
    return json({ error: 'That code has expired — request a new one.', expired: true }, 400);
  }
  if (Number(cust.verify_attempts || 0) >= 5) {
    return json({ error: 'Too many attempts — request a new code.', locked: true }, 429);
  }
  const ok = await safeEqual(await hashCode(code, email, env), cust.verify_code || '');
  if (!ok) {
    await env.DB.prepare('UPDATE customers SET verify_attempts = verify_attempts + 1 WHERE LOWER(email) = ?').bind(email).run();
    return json({ error: 'Incorrect code. Please try again.' }, 400);
  }
  await env.DB.prepare('UPDATE customers SET verified = 1, verify_code = NULL, verify_expires = NULL, verify_attempts = 0 WHERE LOWER(email) = ?').bind(email).run();
  const fresh = await getCustomerByEmail(env, email);
  // The correct emailed code proves ownership of the address — sign them in.
  return json({ ok: true, ...publicStats(fresh), token: await customerSession(env, fresh) });
}

// POST /api/customer/resend — { email } → re-sends the code (no account-existence leak).
export async function resendVerification(request, env) {
  if (!env.DB) return json({ ok: true });
  let b; try { b = await request.json(); } catch { return json({ ok: true }); }
  const email = (b.email || '').trim().toLowerCase();
  if (!email) return json({ ok: true });
  await ensureVerifyCols(env);
  const cust = await getCustomerByEmail(env, email);
  if (cust && cust.verified === 0) {
    const code = await issueCode(env, email);
    await emailCode(env, email, cust.name, code);
  }
  return json({ ok: true });
}

export async function customerMe(request, env) {
  if (!env.DB) return json({ error: 'Service unavailable.' }, 500);
  const cust = await authedCustomer(request, env);
  if (!cust) return json({ error: 'Unauthorized' }, 401);

  const { results } = await env.DB.prepare(
    'SELECT order_number, total, points_earned, points_redeemed, status, created_date FROM orders WHERE LOWER(customer_email) = ? ORDER BY id DESC'
  ).bind(cust.email.toLowerCase()).all();

  const affiliate = await affiliateInfoForEmail(env, cust.email);
  // A browser still holding the old email:password credential gets a real
  // session token back and swaps it in, so the password leaves its storage.
  const token = cust._legacy ? await customerSession(env, cust) : undefined;
  return json({ ...publicStats(cust), recent: (results || []).slice(0, 50), affiliate, ...(token ? { token } : {}) });
}

// POST /api/customer/affiliate-enroll — enroll the logged-in customer as an affiliate
// using their existing credentials (same email + password hash), so one login does both.
export async function enrollAffiliate(request, env) {
  if (!env.DB) return json({ error: 'Service unavailable.' }, 500);
  const cust = await authedCustomer(request, env);
  if (!cust) return json({ error: 'Unauthorized' }, 401);
  let b; try { b = await request.json(); } catch { return json({ error: 'Invalid request.' }, 400); }
  const code = normalizeCode(b.code || '');
  if (code.length < 3) return json({ error: 'Code must be at least 3 characters (letters/numbers).' }, 400);

  const existingForEmail = await getAffiliateByEmail(env, cust.email);
  if (existingForEmail) return json({ error: 'You already have an affiliate account.', code: existingForEmail.code }, 409);
  const taken = await env.DB.prepare('SELECT 1 FROM affiliates WHERE code = ?').bind(code).first();
  if (taken) return json({ error: 'That code is already taken — pick another.' }, 409);

  await ensureAffiliateSchema(env);
  const marketing = b.marketing ? 1 : 0;
  // Copy the customer's password_hash + identity so the affiliate account IS the
  // website account (same login, email locked to the signed-in customer).
  await env.DB.prepare(
    'INSERT INTO affiliates (code, name, email, password_hash, created_date, marketing_opt_in) VALUES (?,?,?,?,?,?)'
  ).bind(code, cust.name, cust.email.toLowerCase(), cust.password_hash, new Date().toISOString(), marketing).run();

  return json({ ok: true, code, marketing: !!marketing });
}
